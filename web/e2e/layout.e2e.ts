// What the list shows and how it is arranged: UC-01, 03, 04, 21, 23.
import type { Page } from '@playwright/test'
import { backdoor, choose, expect, inDays, makeRoute, newTag, openList, test, today } from './fixtures'

const header = (page: Page, name: string) => page.getByRole('columnheader', { name, exact: true })
const headers = (page: Page) => page.getByRole('table', { name: 'Routes' }).getByRole('columnheader').allTextContents()
const before = async (page: Page, first: string, second: string) => {
  const list = await headers(page)
  return list.indexOf(first) < list.indexOf(second)
}
const width = async (page: Page, name: string) => (await header(page, name).boundingBox())!.width
const mapOf = (page: Page) => page.getByRole('region', { name: 'Routes map' })
const canvas = (page: Page) => mapOf(page).locator('[data-map]')
const toggle = (page: Page, what: 'map' | 'timeline' | 'metrics panel') => page.getByRole('button', { name: `Toggle ${what}`, exact: true }).click()
const settings = async (page: Page) => page.getByRole('button', { name: 'Map settings' }).click()

async function one(page: Page, request: Parameters<typeof makeRoute>[0], stops = 2) {
  const route = await makeRoute(request, { name: `${newTag()}route`, stops })
  return { route, open: () => openList(page, route.name) }
}

test('UC-01.6 orders delivered and where the planned and actual time goes', async ({ page, request }) => {
  const { route, open } = await one(page, request)
  const api = backdoor(request, route)
  await api.stop('Stop A', { orderNo: 'A-1' })
  await api.stop('Stop B', { orderNo: 'B-1' })
  await api.patch({ breaks: [{ type: 'stop', after: 1, minutes: 60, repeats: 1 }] })
  await api.visit('Stop A', 'done', { arrivedAt: 600, departedAt: 660 })
  await open()
  const main = page.getByRole('main')
  await expect(main.getByText('1 of 2')).toBeVisible()
  await expect(main.getByText('Breaks')).toHaveCount(2)
  await expect(main.getByText(/% of planned$/)).toBeVisible()
})

test('UC-03.12 a range is picked in the calendar', async ({ page, request }) => {
  const tag = newTag()
  for (const [i, date] of [today(), inDays(1), inDays(5)].entries()) await makeRoute(request, { name: `${tag}${i}`, date, stops: 0 })
  await openList(page, tag)
  await page.getByRole('button', { name: /^Start Date:/ }).click()
  const calendar = page.getByRole('group', { name: 'Calendar' })
  const day = async (date: string) => {
    // The month of the range is open; a date past its grid needs the next one.
    if ((await calendar.getByRole('button', { name: date, exact: true }).count()) === 0) await calendar.getByRole('button', { name: 'Next month' }).click()
    await calendar.getByRole('button', { name: date, exact: true }).click()
  }
  // The second click may come before the first: the range is put in order.
  await day(inDays(1))
  await day(today())
  await page.getByRole('button', { name: 'Apply', exact: true }).click()
  await expect(page.getByText('2 records found')).toBeVisible()
})

test('UC-04.10 columns are moved by dragging, remembered, and reset', async ({ page, request }) => {
  const { open } = await one(page, request, 0)
  await open()
  expect(await before(page, 'Assigned User', 'Assigned Vehicle')).toBe(true)
  await header(page, 'Assigned Vehicle').dragTo(header(page, 'Assigned User'))
  await expect.poll(() => before(page, 'Assigned Vehicle', 'Assigned User')).toBe(true)
  await open()
  expect(await before(page, 'Assigned Vehicle', 'Assigned User')).toBe(true)
  await choose(page, 'Columns', 'Reset order and widths')
  await expect.poll(() => before(page, 'Assigned User', 'Assigned Vehicle')).toBe(true)
})

test('UC-04.11 a column is resized by its edge and the width is remembered', async ({ page, request }) => {
  const { open } = await one(page, request, 0)
  await open()
  const was = await width(page, 'Status')
  const edge = (await page.getByRole('separator', { name: 'Resize Status' }).boundingBox())!
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2)
  await page.mouse.down()
  await page.mouse.move(edge.x + 90, edge.y + edge.height / 2, { steps: 5 })
  await page.mouse.up()
  await expect.poll(() => width(page, 'Status')).toBeGreaterThan(was + 60)
  const now = await width(page, 'Status')
  await open()
  expect(await width(page, 'Status')).toBeCloseTo(now, 0)
  await page.getByRole('separator', { name: 'Resize Status' }).press('ArrowLeft')
  await expect.poll(() => width(page, 'Status')).toBeCloseTo(now - 10, 0)
})

test('UC-23.5 metric rows are rearranged and hidden in Arrange Columns', async ({ page, request }) => {
  const { open } = await one(page, request)
  await open()
  await toggle(page, 'metrics panel')
  const panel = page.getByRole('complementary', { name: 'Route Metrics' })
  const labels = () => panel.getByRole('rowheader').allTextContents()
  const edit = () => panel.getByRole('button', { name: 'Choose columns' }).click()
  const drawer = page.getByRole('dialog', { name: 'Display Columns' })
  const arrange = drawer.getByRole('region', { name: 'Arrange Columns' })
  await edit()
  await arrange.getByRole('listitem').filter({ hasText: 'Wait' }).dragTo(arrange.getByRole('listitem').filter({ hasText: 'Travel' }))
  await arrange.getByRole('button', { name: 'Move section Density' }).press('ArrowUp')
  await arrange.getByRole('button', { name: 'Hide Cube' }).click()
  await drawer.getByRole('button', { name: 'Apply' }).click()
  const list = await labels()
  expect(list.indexOf('Wait')).toBeLessThan(list.indexOf('Travel'))
  expect(list.indexOf('Destinations / Hour')).toBeLessThan(list.indexOf('Pieces'))
  expect(list).not.toContain('Cube')
  await open()
  await toggle(page, 'metrics panel')
  expect(await labels()).toEqual(list)
})

test('UC-21.11 the map is switched to aerial photos and back', async ({ page, request }) => {
  const { open } = await one(page, request)
  await open()
  await toggle(page, 'map')
  await expect(canvas(page)).toHaveAttribute('data-basemap', 'streets')
  await settings(page)
  const photo = page.waitForRequest(/basemap\.nationalmap\.gov/)
  await page.getByRole('radio', { name: 'Satellite' }).check()
  await expect(canvas(page)).toHaveAttribute('data-basemap', 'satellite')
  await photo
  await page.getByRole('radio', { name: 'Streets' }).check()
  await expect(canvas(page)).toHaveAttribute('data-basemap', 'streets')
})

test('UC-21.12 the lines can be straight instead of following directions', async ({ page, request }) => {
  // East of longitude −94.9 the test road server knows the roads, which turn corners.
  const { route, open } = await one(page, request, 0)
  for (const [alias, lat] of [['East A', 29.8], ['East B', 29.82]] as const) {
    const added = await request.post(`/api/v1/routes/${route.id}/stops`, { data: { alias, address: alias, lat, lng: -94.8 - (lat - 29.8) } })
    expect(added.ok()).toBe(true)
  }
  await open()
  await toggle(page, 'map')
  await expect.poll(async () => Number(await canvas(page).getAttribute('data-points'))).toBeGreaterThan(4)
  await settings(page)
  await page.getByRole('radio', { name: 'Straight-lines path' }).check()
  await expect(canvas(page)).toHaveAttribute('data-points', '4')
})

test('UC-21.13 geofences, notes and route metrics are drawn on request', async ({ page, request }) => {
  const { route, open } = await one(page, request)
  await backdoor(request, route).note('Stop A', 'ring twice')
  await open()
  await toggle(page, 'map')
  await expect(canvas(page)).toHaveAttribute('data-areas', '0')
  await settings(page)
  await page.getByRole('checkbox', { name: 'Geofences' }).check()
  await expect(canvas(page)).toHaveAttribute('data-areas', '2')
  await page.getByRole('checkbox', { name: 'Route notes' }).check()
  await expect(canvas(page).locator('[data-badge]')).toHaveCount(1)
  await page.getByRole('checkbox', { name: 'Route metrics' }).check()
  await expect(mapOf(page).getByRole('list', { name: 'Route metrics on map' })).toContainText(/km · \d+h \d\dm/)
  await page.keyboard.press('Escape')
  await mapOf(page).getByRole('button', { name: `${route.name}: Stop A`, exact: true }).click()
  await expect(mapOf(page)).toContainText('ring twice')
})

test('UC-21.14 the Vehicles layer shows where each driver last was', async ({ page, request }) => {
  const { route, open } = await one(page, request)
  await backdoor(request, route).track([{ second: 36000, lat: 29.78, lng: -95.36, speedKmh: 20 }])
  await open()
  await toggle(page, 'map')
  const vehicle = mapOf(page).getByRole('button', { name: `${route.name}: vehicle` })
  await expect(vehicle).toHaveCount(0)
  await settings(page)
  await page.getByRole('checkbox', { name: 'Vehicles' }).check()
  await expect(vehicle).toBeVisible()
})

test('UC-48.5 on the Vehicles layer a driver on the road moves by themselves', async ({ page, request }) => {
  const { route, open } = await one(page, request)
  const driver = backdoor(request, route)
  await driver.status('started')
  await driver.track([{ second: 36000, lat: 29.78, lng: -95.36, speedKmh: 20 }])
  await open()
  await toggle(page, 'map')
  await settings(page)
  await page.getByRole('checkbox', { name: 'Vehicles' }).check()
  const vehicle = mapOf(page).getByRole('button', { name: `${route.name}: vehicle` })
  await expect(vehicle).toBeVisible()
  const before = await vehicle.boundingBox()
  await driver.track([{ second: 36060, lat: 29.8, lng: -95.39, speedKmh: 20 }])
  await expect.poll(async () => (await vehicle.boundingBox())?.x).not.toBe(before!.x)
})

const timeline = (page: Page) => page.getByRole('region', { name: 'Timeline' })

test('UC-21.15 a break is shown on the timeline where it is taken', async ({ page, request }) => {
  const { route, open } = await one(page, request)
  await backdoor(request, route).patch({ breaks: [{ type: 'stop', after: 1, minutes: 30, repeats: 1 }] })
  await open()
  await toggle(page, 'timeline')
  await expect(timeline(page).getByRole('img', { name: 'Break, 30 min' })).toBeVisible()
})

test('UC-21.16 a destination visited out of turn is hatched on the timeline', async ({ page, request }) => {
  const { route, open } = await one(page, request)
  await backdoor(request, route).visit('Stop B', 'done')
  await open()
  await toggle(page, 'timeline')
  await expect(timeline(page).getByRole('button', { name: /^Stop B, .*out of sequence$/ })).toHaveClass(/repeating-linear-gradient/)
  await expect(timeline(page).getByRole('button', { name: /^Stop A.*out of sequence$/ })).toHaveCount(0)
  await backdoor(request, route).visit('Stop A', 'done')
  await open()
  await toggle(page, 'timeline')
  await expect(timeline(page).getByRole('button', { name: /out of sequence/ })).toHaveCount(0)
})
