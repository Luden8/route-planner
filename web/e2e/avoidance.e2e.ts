// UC-53: avoidance zones.
import type { APIRequestContext, Page } from '@playwright/test'
import type { Route, Territory } from '../src/entities/route/model/types'
import { allRoutes, choose, confirm, dialog, expect, getRoute, listed, makeRoute, newTag, openEditor, openList, stopsOf, test, visit } from './fixtures'

const list = (page: Page) => page.getByRole('complementary', { name: 'Avoidance zones' })
const item = (page: Page, name: string) => list(page).getByRole('listitem').filter({ has: page.getByRole('checkbox', { name: `Select ${name}`, exact: true }) })
const map = (page: Page) => page.getByRole('region', { name: 'Avoidance zones map' })
const settings = (page: Page) => dialog(page, 'Route Settings')

const everything = async (request: APIRequestContext) => (await (await request.get('/api/v1/territories')).json()) as Territory[]
async function clearAll(request: APIRequestContext) {
  const all = await everything(request)
  if (all.length) await request.post('/api/v1/territories/remove', { data: { ids: all.map((t) => t.id) } })
}
async function zone(request: APIRequestContext, name: string, shape: object, avoid = true): Promise<Territory> {
  const response = await request.post('/api/v1/territories', { data: { territories: [{ name, color: '#dc2626', shape, avoid }] } })
  expect(response.ok(), await response.text()).toBe(true)
  return (await response.json())[0]
}
/** A square of about a kilometre round the stop of a route. */
const around = (route: Route, alias: string) => {
  const stop = route.destinations.find((d) => d.alias === alias)!
  return { type: 'rectangle', points: [{ lat: stop.lat - 0.005, lng: stop.lng - 0.005 }, { lat: stop.lat + 0.005, lng: stop.lng + 0.005 }] }
}
const avoiding = (request: APIRequestContext, route: Route, ...zones: Territory[]) =>
  request.patch(`/api/v1/routes/${route.id}`, { data: { settings: { ...route.settings, avoidZones: zones.map((z) => z.id) } } })

/** Re-Optimize from the editor; what the server answered. */
async function reoptimize(page: Page): Promise<Route[]> {
  const answer = page.waitForResponse((r) => r.url().endsWith('/optimize') && r.request().method() === 'POST')
  await choose(page, 'Route', 'Re-Optimize')
  return (await answer).json()
}

async function openZones(page: Page) {
  await visit(page, '/#/avoidance-zones')
  await expect(page.getByRole('heading', { level: 1, name: 'Avoidance Zones' })).toBeVisible()
}
async function click(page: Page, dx: number, dy: number) {
  const box = (await map(page).boundingBox())!
  await page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy)
}

test.afterAll(async ({ request }) => clearAll(request))

test('UC-53.1 an avoidance zone is drawn on the map and saved with a name and a colour', async ({ page, request }) => {
  await clearAll(request)
  const tag = newTag()
  await openList(page)
  await page.getByRole('link', { name: 'Avoidance Zones', exact: true }).click()
  await expect(page.getByText(/There are no avoidance zones/)).toBeVisible()
  await page.getByRole('button', { name: 'Polygon' }).click()
  for (const [dx, dy] of [[-100, -80], [100, -80], [0, 100]]) await click(page, dx, dy)
  await page.getByRole('button', { name: 'Finish' }).click()
  const form = dialog(page, 'New Avoidance Zone')
  await form.getByLabel('Avoidance Zone Name').fill(`${tag}Flood`)
  await form.getByRole('radio', { name: '#16a34a' }).click()
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(item(page, `${tag}Flood`)).toBeVisible()
  await expect(page.locator('[data-map]')).toHaveAttribute('data-areas', '1')
  expect(await everything(request)).toMatchObject([{ name: `${tag}Flood`, color: '#16a34a', avoid: true, shape: { type: 'polygon' } }])
})

test('UC-53.2 zones and territories are kept apart', async ({ page, request }) => {
  await clearAll(request)
  const tag = newTag()
  const shape = { type: 'circle', points: [{ lat: 20, lng: -100 }], radius: 500 }
  await zone(request, `${tag}Zone`, shape)
  await zone(request, `${tag}Territory`, shape, false)
  await openZones(page)
  await expect(item(page, `${tag}Zone`)).toBeVisible()
  await expect(list(page).getByRole('listitem')).toHaveCount(1)
  await visit(page, '/#/territories')
  await expect(page.getByRole('complementary', { name: 'Territories' }).getByRole('listitem')).toHaveCount(1)
  await expect(page.getByRole('checkbox', { name: `Select ${tag}Territory`, exact: true })).toBeVisible()
})

test('UC-53.3 a zone is renamed and recoloured, and removed after a confirmation', async ({ page, request }) => {
  await clearAll(request)
  const tag = newTag()
  const shape = { type: 'circle', points: [{ lat: 20, lng: -100 }], radius: 500 }
  await zone(request, `${tag}One`, shape)
  await zone(request, `${tag}Two`, shape)
  await openZones(page)
  await page.getByRole('button', { name: `Edit ${tag}One` }).click()
  const form = dialog(page, 'Edit Avoidance Zone')
  await form.getByLabel('Avoidance Zone Name').fill(`${tag}Renamed`)
  await form.getByRole('radio', { name: '#9333ea' }).click()
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(item(page, `${tag}Renamed`)).toBeVisible()
  expect((await everything(request)).find((z) => z.name === `${tag}Renamed`)).toMatchObject({ color: '#9333ea', avoid: true })

  await page.getByRole('button', { name: `Remove ${tag}Two` }).click()
  await expect(dialog(page, 'Remove Avoidance Zones')).toContainText('The routes that avoided it no longer do.')
  await confirm(page, 'Remove Avoidance Zones', 'Remove')
  await expect(item(page, `${tag}Two`)).toHaveCount(0)
  expect((await everything(request)).map((z) => z.name)).toEqual([`${tag}Renamed`])
})

test('UC-53.4 zones are created from the polygons of a KML text', async ({ page, request }) => {
  await clearAll(request)
  const tag = newTag()
  await openZones(page)
  await page.getByRole('button', { name: 'Create from KML' }).click()
  const kml = `<kml><Document><Placemark><name>${tag}Mud</name><Polygon><outerBoundaryIs><LinearRing><coordinates>-95.40,29.70,0 -95.30,29.70,0 -95.30,29.80,0 -95.40,29.70,0</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Document></kml>`
  await dialog(page, 'Create Avoidance Zones from KML').getByLabel('KML').fill(kml)
  await confirm(page, 'Create Avoidance Zones from KML', 'Add 1 avoidance zones')
  await expect(item(page, `${tag}Mud`)).toBeVisible()
  expect(await everything(request)).toMatchObject([{ name: `${tag}Mud`, avoid: true, shape: { type: 'polygon' } }])
})

test('UC-53.5 a route chooses the zones it avoids in its settings', async ({ page, request }) => {
  await clearAll(request)
  const tag = newTag()
  const route = await makeRoute(request, { stops: 2 })
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Route settings' }).click()
  await expect(settings(page)).toContainText('There are no avoidance zones.')
  await settings(page).getByRole('button', { name: 'Cancel' }).click()

  const flood = await zone(request, `${tag}Flood`, around(route, 'Stop A'))
  await zone(request, `${tag}Mud`, around(route, 'Stop B'))
  await page.getByRole('button', { name: 'Route settings' }).click()
  await settings(page).getByRole('checkbox', { name: `${tag}Flood` }).check()
  await settings(page).getByRole('button', { name: 'Save' }).click()
  await expect(settings(page)).toHaveCount(0)
  await expect.poll(async () => (await getRoute(request, route.id)).settings.avoidZones).toEqual([flood.id])
  await page.getByRole('button', { name: 'Route settings' }).click()
  await expect(settings(page).getByRole('checkbox', { name: `${tag}Flood` })).toBeChecked()
  await expect(settings(page).getByRole('checkbox', { name: `${tag}Mud` })).not.toBeChecked()
})

test('UC-53.6 Re-Optimize leaves the stops in an avoided zone out, in a route of their own', async ({ page, request }) => {
  await clearAll(request)
  const tag = newTag()
  const route = await makeRoute(request, { stops: 4 })
  await avoiding(request, route, await zone(request, `${tag}Flood`, around(route, 'Stop B')))
  await openEditor(page, route)
  const answer = await reoptimize(page)
  expect(answer.map((r) => r.name)).toEqual([route.name, `${route.name} Unrouted`])
  await expect.poll(() => stopsOf(request, route.id)).toHaveLength(3)
  expect(await stopsOf(request, route.id)).not.toContain('Stop B')
  expect(await listed(page)).not.toContain('Stop B')

  const left = (await allRoutes(request)).find((r) => r.name === `${route.name} Unrouted`)!
  expect(left).toBeDefined()
  expect(left.date).toBe(route.date)
  expect(left.destinations.slice(1).map((d) => d.alias)).toEqual(['Stop B'])
  await openList(page, route.name)
  await expect(page.getByRole('link', { name: `${route.name} Unrouted` })).toBeVisible()
})

test('UC-53.7 a route that does not avoid the zone is optimized as before', async ({ page, request }) => {
  await clearAll(request)
  const tag = newTag()
  const route = await makeRoute(request, { stops: 4 })
  await zone(request, `${tag}Flood`, around(route, 'Stop B'))
  await openEditor(page, route)
  expect(await reoptimize(page)).toHaveLength(1)
  expect(await stopsOf(request, route.id)).toHaveLength(4)
  expect((await allRoutes(request)).some((r) => r.name === `${route.name} Unrouted`)).toBe(false)
})

test('UC-53.8 a stop that has been reported stays in the route', async ({ page, request }) => {
  await clearAll(request)
  const tag = newTag()
  const route = await makeRoute(request, { stops: 3 })
  const stop = route.destinations.find((d) => d.alias === 'Stop B')!
  await request.put(`/api/v1/routes/${route.id}/stops/${stop.id}/visit`, { data: { status: 'done' } })
  await avoiding(request, (await getRoute(request, route.id)), await zone(request, `${tag}Flood`, around(route, 'Stop B')))
  await openEditor(page, route)
  expect(await reoptimize(page)).toHaveLength(1)
  expect(await stopsOf(request, route.id)).toContain('Stop B')
  expect((await allRoutes(request)).some((r) => r.name === `${route.name} Unrouted`)).toBe(false)
})

test('UC-53.9 bulk Re-Optimize Routes leaves them out as well', async ({ page, request }) => {
  await clearAll(request)
  const tag = newTag()
  const route = await makeRoute(request, { stops: 3, name: `${tag}bulk` })
  await avoiding(request, route, await zone(request, `${tag}Flood`, around(route, 'Stop C')))
  await openList(page, tag)
  await page.getByRole('checkbox', { name: `Select ${route.name}`, exact: true }).check()
  await page.getByRole('button', { name: 'Bulk Actions' }).click()
  await page.getByRole('button', { name: 'Re-Optimize Routes', exact: true }).first().click()
  await confirm(page, 'Re-Optimize Routes', 'Re-Optimize')
  await expect.poll(() => stopsOf(request, route.id)).toHaveLength(2)
  await expect(page.getByRole('link', { name: `${route.name} Unrouted` })).toBeVisible()
  expect((await allRoutes(request)).find((r) => r.name === `${route.name} Unrouted`)!.destinations.slice(1).map((d) => d.alias)).toEqual(['Stop C'])
})

test('UC-53.10 a zone that was removed no longer keeps stops out', async ({ page, request }) => {
  await clearAll(request)
  const tag = newTag()
  const route = await makeRoute(request, { stops: 3 })
  const flood = await zone(request, `${tag}Flood`, around(route, 'Stop B'))
  await avoiding(request, route, flood)
  await request.post('/api/v1/territories/remove', { data: { ids: [flood.id] } })
  await openEditor(page, route)
  expect(await reoptimize(page)).toHaveLength(1)
  expect(await stopsOf(request, route.id)).toHaveLength(3)
})

test('UC-53.11 the zones a route avoids are drawn on its map', async ({ page, request }) => {
  await clearAll(request)
  const tag = newTag()
  const route = await makeRoute(request, { stops: 2 })
  await avoiding(request, route, await zone(request, `${tag}Flood`, around(route, 'Stop A')))
  await openEditor(page, route)
  await expect(page.locator('[data-map]')).toHaveAttribute('data-areas', '1')
  const plain = await makeRoute(request, { stops: 2 })
  await openEditor(page, plain)
  await expect(page.locator('[data-map]')).toHaveAttribute('data-areas', '0')
})
