// UC-32: distances and lines by road. The router is e2e/router.mjs.
import type { APIRequestContext, Page } from '@playwright/test'
import { backdoor, choose, dialog, expect, found, getRoute, getSchedule, listed, makeRoute, openEditor, openList, row, stopRow, stopsOf, test, type Route } from './fixtures'

/** A one-stop-per-point route east of the depot, where the router knows the roads. */
async function roadRoute(request: APIRequestContext, points: Record<string, [number, number]>): Promise<Route> {
  const route = await makeRoute(request, { stops: 0 })
  for (const [alias, [lat, lng]] of Object.entries(points)) {
    const response = await request.post(`/api/v1/routes/${route.id}/stops`, { data: { alias, address: 'East Rd', lat, lng } })
    expect(response.ok()).toBe(true)
  }
  return getRoute(request, route.id)
}

// From the depot to East: (0.0352 + 0.5604) degrees of road = 59.56 km, as many minutes.
const EAST: Record<string, [number, number]> = { East: [29.8, -94.8] }
// North of the river is a little nearer than South, but needs the ferry.
const RIVER: Record<string, [number, number]> = { North: [30.01, -94.8], South: [29.5, -94.8] }

const distance = (request: APIRequestContext, id: string) => async () => (await getSchedule(request, id)).distanceKm
const travelMode = async (page: Page, mode: string) => {
  await page.getByRole('button', { name: 'Route settings' }).click()
  const form = dialog(page, 'Route Settings')
  await form.getByLabel('Travel Mode').selectOption(mode)
  await form.getByRole('button', { name: 'Save' }).click()
}

test('UC-32.1 distance and time are counted along the roads', async ({ page, request }) => {
  const route = await roadRoute(request, EAST)
  await openEditor(page, route)
  await expect(stopRow(page, 'East')).toContainText('10:00 AM')
  await openList(page, route.name)
  await found(page, 1)
  await page.getByRole('button', { name: 'Columns' }).click()
  await page.getByRole('button', { name: 'Planned Distance', exact: true }).first().click()
  await page.keyboard.press('Escape')
  await expect(row(page, route.name)).toContainText('119.1 km')
})

test('UC-32.2 the line on the map follows the road', async ({ page, request }) => {
  const route = await roadRoute(request, EAST)
  const [start, east] = route.destinations
  // The same page with a straight line in place of the road, to see that the picture depends on it.
  await page.route('**/geometry', (r) => r.fulfill({ json: { points: [start, east].map(({ lat, lng }) => ({ lat, lng })) } }))
  const picture = async () => {
    await openEditor(page, route)
    await expect(page.locator('.maplibregl-marker').getByRole('button', { name: 'East', exact: true })).toBeVisible()
    await page.waitForTimeout(500)
    return page.locator('canvas').screenshot()
  }
  const straight = await picture()
  await page.unroute('**/geometry')
  const answer = page.waitForResponse('**/geometry')
  const road = await picture()
  // There and back, each with its corner.
  expect((await (await answer).json()).points).toHaveLength(5)
  expect(road.equals(straight)).toBe(false)
})

test('UC-32.3 a new order is counted along its own roads', async ({ page, request }) => {
  const route = await roadRoute(request, { Near: [29.7648, -94.8], Far: [29.7648, -94.6] })
  await backdoor(request, route).order('Near', 'Far')
  await backdoor(request, route).settings({ roundTrip: false })
  const before = await distance(request, route.id)()
  await openEditor(page, route)
  await stopRow(page, 'Far').hover()
  await page.getByRole('button', { name: 'Move Far up' }).click()
  // 76.04 km to Far, then 20 back to Near.
  await expect.poll(distance(request, route.id)).toBeCloseTo(96.04, 1)
  expect(before).toBeCloseTo(76.04, 1)
  await expect.poll(async () => (await getRoute(request, route.id)).roads?.length).toBe(2)
})

test('UC-32.4 optimization takes the quickest roads, not the nearest point', async ({ page, request }) => {
  const route = await roadRoute(request, RIVER)
  await backdoor(request, route).settings({ roundTrip: false })
  await backdoor(request, route).order('North', 'South')
  await openEditor(page, route)
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(async () => (await listed(page)).slice(1)).toEqual(['South', 'North'])
})

test('UC-32.5 with directions set to distance, optimization takes the shortest roads', async ({ page, request }) => {
  const route = await roadRoute(request, RIVER)
  await backdoor(request, route).settings({ roundTrip: false, directionsBias: 'distance' })
  await backdoor(request, route).order('South', 'North')
  await openEditor(page, route)
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(() => stopsOf(request, route.id)).toEqual(['North', 'South'])
})

test('UC-32.6 walking uses the road distance at walking speed', async ({ page, request }) => {
  const route = await roadRoute(request, EAST)
  await openEditor(page, route)
  await travelMode(page, 'walking')
  // 59.56 km at 5 km/h from 9:00.
  await expect(stopRow(page, 'East')).toContainText('08:55 PM')
})

test('UC-32.7 off the road map the distance is estimated and the line is straight', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  expect(route.roads).toEqual([])
  let asked = false
  page.on('request', (r) => (asked ||= r.url().endsWith('/geometry')))
  await openEditor(page, route)
  await expect(page.locator('.maplibregl-marker').getByRole('button', { name: 'Stop A', exact: true })).toBeVisible()
  expect(await distance(request, route.id)()).toBeGreaterThan(0)
  expect(asked).toBe(false)
})
