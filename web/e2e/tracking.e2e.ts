// UC-37, UC-43: reported positions and history, and dragging a destination on the map.
import type { Page } from '@playwright/test'
import { backdoor, choose, expect, frame, getRoute, makeRoute, openEditor, stopsOf, test, type Route } from './fixtures'

const marker = (page: Page, label: string) => page.locator('[data-map]').getByRole('button', { name: label, exact: true })
const map = (page: Page) => page.locator('[data-map]')
const info = (page: Page) => page.getByRole('region', { name: 'Route Info' })
const tracking = async (page: Page, ...options: string[]) => {
  await page.getByRole('button', { name: 'Tracking' }).click()
  for (const name of options) await page.getByRole('checkbox', { name, exact: true }).check()
  await page.keyboard.press('Escape')
}

/** Ten positions a minute apart from 10:00, heading north. */
const POINTS = Array.from({ length: 10 }, (_, i) => ({ second: 36000 + i * 60, lat: 29.765 + i * 0.002, lng: -95.36, speedKmh: 30 + i }))

async function tracked(page: Page, request: Parameters<typeof makeRoute>[0]) {
  const route = await makeRoute(request, { stops: 3, driver: 'Driver 0003' })
  await backdoor(request, route).track(POINTS)
  await openEditor(page, route)
  return route
}

test('UC-37.1 the tracking path ends at the driver, whose details open on a click', async ({ page, request }) => {
  await tracked(page, request)
  await expect(marker(page, 'Driver position')).toHaveCount(0)
  await tracking(page, 'Tracking Path')
  await expect(map(page)).toHaveAttribute('data-lines', '2')
  await marker(page, 'Driver position').click()
  const card = page.getByRole('region', { name: 'Driver' })
  for (const text of ['Driver 0003', 'Speed: 39 km/h', 'Time: 10:09 AM', 'Lat: 29.78300', 'Lng: -95.36000']) await expect(card).toContainText(text)
})

test('UC-37.2 breadcrumbs mark the reports and playback moves the vehicle', async ({ page, request }) => {
  await tracked(page, request)
  await tracking(page, 'Breadcrumbs')
  await expect(map(page)).toHaveAttribute('data-dots', '4')
  await tracking(page, 'Playback')
  const playback = page.getByRole('group', { name: 'Playback' })
  await expect(playback).toContainText('10:00 AM')
  await playback.getByRole('slider').fill('4')
  await expect(playback).toContainText('10:04 AM')
  await playback.getByRole('button', { name: 'Play' }).click()
  await expect(playback).toContainText('10:09 AM')
  await expect(playback.getByRole('button', { name: 'Play' })).toBeVisible()
})

test('UC-37.3 a route without reports says so', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await tracking(page, 'Tracking Path')
  await expect(page.getByText('No positions have been reported for this route')).toBeVisible()
  await expect(marker(page, 'Driver position')).toHaveCount(0)
})

const activity = async (page: Page) => {
  await page.getByRole('button', { name: 'Toggle route info' }).click()
  await info(page).getByRole('tab', { name: 'Activity tab' }).click()
}
const events = (page: Page) => info(page).getByRole('listitem').locator('p:first-child')

test('UC-37.4 the activity feed lists what happened, newest first, and follows changes', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await activity(page)
  await expect(events(page).first()).toHaveText('Destination added: Stop A')
  await expect(events(page).last()).toHaveText('Route created')
  await choose(page, 'Edit', 'Lock Route')
  await expect(events(page).first()).toHaveText('Route locked')
})

test('UC-37.5 the feed is filtered by kind', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await backdoor(request, route).note('Stop A', 'call first')
  await openEditor(page, route)
  await activity(page)
  await info(page).getByLabel('Filter events').selectOption('notes')
  await expect(events(page)).toHaveText(['Note added to “Stop A”'])
  await info(page).getByLabel('Filter events').selectOption('visits')
  await expect(info(page)).toContainText('Nothing has happened yet.')
})

test('UC-37.6 a reported arrival after the time window is an event of its own', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  const api = backdoor(request, route)
  await api.windows('Stop A', [540, 600])
  await api.visit('Stop A', 'done', { arrivedAt: 700 })
  await openEditor(page, route)
  await activity(page)
  await info(page).getByLabel('Filter events').selectOption('visits')
  await expect(events(page)).toHaveText(['Late arrival at “Stop A”', '“Stop A” marked Done'])
})

/** Drags a pin by its middle; `to` is another pin or an offset in pixels. */
async function drag(page: Page, alias: string, to: string | { x: number; y: number }, keys: { shift?: boolean; escape?: boolean } = {}) {
  // The view has to be still, or the pins move under the pointer.
  await page.waitForTimeout(700)
  const middle = async (name: string) => {
    const box = (await marker(page, name).boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const from = await middle(alias)
  const end = typeof to === 'string' ? await middle(to) : { x: from.x + to.x, y: from.y + to.y }
  await page.mouse.move(from.x, from.y)
  if (keys.shift) await page.keyboard.down('Shift')
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 8 })
  await frame(page)
  if (keys.escape) await page.keyboard.press('Escape')
  await page.mouse.up()
  if (keys.shift) await page.keyboard.up('Shift')
}
const place = async (request: Parameters<typeof getRoute>[0], route: Route) => {
  const d = (await getRoute(request, route.id)).destinations.find((s) => s.alias === 'Stop B')!
  return { lat: d.lat, lng: d.lng }
}

test('UC-43.1 dragging a pin moves the destination, and the move can be undone', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 3 })
  const before = await place(request, route)
  await openEditor(page, route)
  await drag(page, 'Stop B', { x: 120, y: 0 })
  await expect.poll(async () => (await place(request, route)).lng).toBeGreaterThan(before.lng + 0.001)
  expect(await stopsOf(request, route.id)).toEqual(['Stop A', 'Stop B', 'Stop C'])
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect.poll(() => place(request, route)).toEqual(before)
})

test('UC-43.2 with Shift a dragged pin takes the place of another in the sequence', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 3 })
  const before = await place(request, route)
  await openEditor(page, route)
  await drag(page, 'Stop C', 'Stop A', { shift: true })
  await expect.poll(() => stopsOf(request, route.id)).toEqual(['Stop C', 'Stop A', 'Stop B'])
  expect(await place(request, route)).toEqual(before)
})

test('UC-43.3 Escape cancels a drag', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  const before = await place(request, route)
  await openEditor(page, route)
  await drag(page, 'Stop B', { x: 120, y: 0 }, { escape: true })
  await frame(page)
  expect(await place(request, route)).toEqual(before)
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0)
})

test('UC-43.4 pins of a locked route and of reported destinations stay put', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  const api = backdoor(request, route)
  await api.visit('Stop A', 'done')
  await openEditor(page, route)
  const before = await place(request, route)
  const reported = async () => (await getRoute(request, route.id)).destinations[1]
  const was = await reported()
  await drag(page, 'Stop A', { x: 120, y: 0 })
  await api.lock()
  await openEditor(page, route)
  await drag(page, 'Stop B', { x: 120, y: 0 })
  await frame(page)
  expect(await reported()).toMatchObject({ lat: was.lat, lng: was.lng })
  expect(await place(request, route)).toEqual(before)
})
