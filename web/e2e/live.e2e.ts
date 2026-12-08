// UC-48: everyone on the road at once.
import type { Page } from '@playwright/test'
import { backdoor, expect, makeRoute, openList, test, visit } from './fixtures'

const entry = (page: Page, driver: string, name: string) => page.getByRole('list', { name: 'Drivers on the road' }).getByRole('listitem', { name: `${driver}: ${name}` })
const onMap = (page: Page) => page.getByRole('region', { name: 'Live map' })
const vehicle = (page: Page, driver: string, name: string) => onMap(page).getByRole('button', { name: `${driver}: ${name}` })

test('UC-48.1 Live lists the routes being driven with their progress', async ({ page, request }) => {
  const driven = await makeRoute(request, { stops: 3, driver: 'Driver 0001' })
  const waiting = await makeRoute(request, { stops: 1, driver: 'Driver 0002' })
  const way = backdoor(request, driven)
  await way.status('started')
  await way.visit('Stop A', 'done')
  await way.visit('Stop B', 'failed')
  await way.track([{ second: 36000, lat: 29.78, lng: -95.36, speedKmh: 24 }])

  await openList(page)
  await page.getByRole('link', { name: 'Live' }).click()
  const item = entry(page, 'Driver 0001', driven.name)
  await expect(item).toContainText('2 of 3 reported · 1 failed')
  await expect(item).toContainText('Started')
  await expect(item).toContainText('Seen just now · 24 km/h')
  await expect(vehicle(page, 'Driver 0001', driven.name)).toHaveCount(1)
  await expect(vehicle(page, 'Driver 0001', driven.name)).toContainText('Driver 0001')
  await expect(entry(page, 'Driver 0002', waiting.name)).toHaveCount(0)
})

test('UC-48.2 drivers appear, move and report by themselves', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2, driver: 'Driver 0003' })
  const driver = backdoor(request, route)
  await visit(page, '/#/live')
  await expect(page.getByRole('heading', { name: 'Live' })).toBeVisible()
  const item = entry(page, 'Driver 0003', route.name)
  await expect(item).toHaveCount(0)
  await driver.status('started')
  await expect(item).toContainText('0 of 2 reported')
  await driver.track([{ second: 36000, lat: 29.95, lng: -95.8, speedKmh: 10 }])
  await expect(item).toContainText('10 km/h')
  await driver.visit('Stop A', 'done')
  await expect(item).toContainText('1 of 2 reported')
  await driver.track([{ second: 36060, lat: 29.96, lng: -95.79, speedKmh: 55 }])
  await expect(item).toContainText('55 km/h')
  await driver.visit('Stop B', 'done')
  await driver.status('completed')
  await expect(item).toHaveCount(0)
})

test('UC-48.3 choosing a driver shows the route, All drivers shows everyone again', async ({ page, request }) => {
  const mine = await makeRoute(request, { stops: 2, driver: 'Driver 0004' })
  const other = await makeRoute(request, { stops: 1, driver: 'Driver 0005' })
  for (const [route, lat] of [[mine, 29.5], [other, 30.1]] as const) {
    await backdoor(request, route).status('started')
    await backdoor(request, route).track([{ second: 36000, lat, lng: -95.36, speedKmh: 5 }])
  }
  await visit(page, '/#/live')
  const stop = onMap(page).getByRole('button', { name: 'Stop A', exact: true })
  await entry(page, 'Driver 0004', mine.name).getByRole('button').click()
  await expect(stop).toHaveCount(1)
  await expect(onMap(page).getByRole('button', { name: 'Stop B', exact: true })).toHaveCount(1)
  await expect(vehicle(page, 'Driver 0005', other.name)).toHaveCount(0)

  await page.getByRole('button', { name: 'All drivers' }).click()
  await expect(stop).toHaveCount(0)
  await expect(vehicle(page, 'Driver 0005', other.name)).toHaveCount(1)
  // The same from the map.
  await vehicle(page, 'Driver 0004', mine.name).dispatchEvent('click')
  await expect(stop).toHaveCount(1)
  await expect(entry(page, 'Driver 0004', mine.name).getByRole('button')).toHaveAttribute('aria-pressed', 'true')
  await entry(page, 'Driver 0004', mine.name).getByRole('link', { name: 'Open route' }).click()
  await expect(page.getByRole('heading', { level: 1, name: mine.name })).toBeVisible()
})

test('UC-48.4 a driver not heard from is told apart', async ({ page, request }) => {
  const silent = await makeRoute(request, { stops: 1, driver: 'Driver 0006' })
  await backdoor(request, silent).status('started')
  await visit(page, '/#/live')
  await expect(entry(page, 'Driver 0006', silent.name)).toContainText('No position yet')
  await expect(vehicle(page, 'Driver 0006', silent.name)).toHaveCount(0)

  // Waiting two minutes is not for a test: the answer says it was long ago.
  const stale = { routeId: 'r1', name: 'Gone quiet', status: 'started', driver: 'Driver 0007', destinations: 4, reported: 1, failed: 0, position: { lat: 29.76, lng: -95.36, speedKmh: 40, ageSeconds: 400 } }
  await page.route('**/api/v1/live', (route) => route.fulfill({ json: [stale] }))
  await expect(entry(page, 'Driver 0007', 'Gone quiet')).toContainText('Seen 6 min ago')
  await expect(entry(page, 'Driver 0007', 'Gone quiet')).not.toContainText('km/h')
  await expect(vehicle(page, 'Driver 0007', 'Gone quiet')).toHaveCSS('background-color', 'rgb(148, 163, 184)')
})

test('UC-48.6 who drives out of sight is followed, unless the map was moved by hand', async ({ page }) => {
  const at = (lat: number, lng: number) => [{ routeId: 'r1', name: 'Far away', status: 'started', driver: 'Driver 0008', destinations: 1, reported: 0, failed: 0, position: { lat, lng, speedKmh: 90, ageSeconds: 1 } }]
  let answer = at(29.76, -95.36)
  await page.route('**/api/v1/live', (route) => route.fulfill({ json: answer }))
  await visit(page, '/#/live')
  const car = vehicle(page, 'Driver 0008', 'Far away')
  await expect(car).toBeInViewport()
  answer = at(31.5, -97.5)
  await expect(entry(page, 'Driver 0008', 'Far away')).toBeVisible()
  // Further than the view reached, and yet in it after the next answer.
  await page.waitForResponse('**/api/v1/live')
  await expect(car).toBeInViewport()

  const box = (await onMap(page).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 100, box.y + box.height / 2 + 60, { steps: 5 })
  await page.mouse.up()
  answer = at(25.8, -80.2)
  await expect(car).not.toBeInViewport()
  await page.waitForResponse('**/api/v1/live')
  await expect(car).not.toBeInViewport()
  await page.getByRole('button', { name: 'Fit to view' }).click()
  await expect(car).toBeInViewport()
})
