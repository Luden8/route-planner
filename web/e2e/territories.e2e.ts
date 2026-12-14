// UC-52: territories.
import type { APIRequestContext, Page } from '@playwright/test'
import type { Contact, Order, Territory } from '../src/entities/route/model/types'
import { confirm, dialog, expect, getRoute, inDays, newTag, openList, test, visit } from './fixtures'

// Each test has a place of its own, far from where other tests put orders and contacts, so
// that what a territory holds can be counted.
let places = 0
const place = () => ({ lat: 12 + 3 * ++places, lng: -100.5 })
const at = (base: { lat: number; lng: number }, dLat: number, dLng: number) => ({ lat: base.lat + dLat, lng: base.lng + dLng })
const around = (centre: { lat: number; lng: number }, half = 0.1) => ({
  type: 'rectangle' as const,
  points: [{ lat: centre.lat - half, lng: centre.lng - half }, { lat: centre.lat + half, lng: centre.lng + half }],
})

const list = (page: Page) => page.getByRole('complementary', { name: 'Territories' })
const item = (page: Page, name: string) => list(page).getByRole('listitem').filter({ has: page.getByRole('checkbox', { name: `Select ${name}`, exact: true }) })
const map = (page: Page) => page.getByRole('region', { name: 'Territories map' })

/** No territory, and, where counts are looked at, no order or contact but those of the test. */
async function clearAll(request: APIRequestContext, data = false) {
  const gone = async (what: string) => {
    const all = (await (await request.get(`/api/v1/${what}`)).json()) as { id: number }[]
    if (all.length) await request.post(`/api/v1/${what}/remove`, { data: { ids: all.map((x) => x.id) } })
  }
  await gone('territories')
  if (data) await Promise.all([gone('orders'), gone('contacts')])
}

async function territory(request: APIRequestContext, name: string, shape: object, color = '#2563eb'): Promise<Territory> {
  const response = await request.post('/api/v1/territories', { data: { territories: [{ name, color, shape }] } })
  expect(response.ok(), await response.text()).toBe(true)
  return (await response.json())[0]
}

async function order(request: APIRequestContext, tag: string, alias: string, at: { lat: number; lng: number }, day = inDays(101)): Promise<Order> {
  const data = { orders: [{ contact: { alias: `${tag}${alias}`, address: `${alias} Far Rd`, ...at }, scheduledFor: day }] }
  const response = await request.post('/api/v1/orders', { data })
  expect(response.ok(), await response.text()).toBe(true)
  return (await response.json())[0]
}

async function contact(request: APIRequestContext, tag: string, alias: string, at: { lat: number; lng: number }): Promise<Contact> {
  const response = await request.post('/api/v1/contacts', { data: { contacts: [{ alias: `${tag}${alias}`, address: `${alias} Far Rd`, ...at }] } })
  expect(response.ok(), await response.text()).toBe(true)
  return (await response.json())[0]
}

const territories = async (request: APIRequestContext) => (await (await request.get('/api/v1/territories')).json()) as Territory[]

/** A click on the map, this far in pixels from its centre. */
async function click(page: Page, dx: number, dy: number) {
  const box = (await map(page).boundingBox())!
  await page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy)
}

async function open(page: Page) {
  await visit(page, '/#/territories')
  await expect(page.getByRole('heading', { level: 1, name: 'Territories' })).toBeVisible()
}

test.afterAll(async ({ request }) => clearAll(request))

test('UC-52.1 a polygon is drawn corner by corner and saved with a name and a colour', async ({ page, request }) => {
  await clearAll(request, true)
  const tag = newTag()
  await openList(page)
  await page.getByRole('link', { name: 'Territories', exact: true }).click()
  await expect(page.getByText('There are no territories.')).toBeVisible()
  await page.getByRole('button', { name: 'Polygon' }).click()
  await expect(page.getByRole('status')).toHaveText('Click the corners, then Finish.')
  const finish = page.getByRole('button', { name: 'Finish' })
  await click(page, -100, -80)
  await click(page, 100, -80)
  await expect(finish).toBeDisabled()
  await click(page, 0, 100)
  await expect(finish).toBeEnabled()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(finish).toBeDisabled()
  await click(page, 0, 100)
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(finish).toHaveCount(0)
  expect(await territories(request)).toEqual([])

  await page.getByRole('button', { name: 'Polygon' }).click()
  for (const [dx, dy] of [[-100, -80], [100, -80], [0, 100]]) await click(page, dx, dy)
  await finish.click()
  const form = dialog(page, 'New Territory')
  await form.getByLabel('Territory Name').fill(`${tag}North`)
  await form.getByRole('radio', { name: '#16a34a' }).click()
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(item(page, `${tag}North`)).toContainText('0 orders')
  await expect(page.locator('[data-map]')).toHaveAttribute('data-areas', '1')
  const [saved] = await territories(request)
  expect(saved).toMatchObject({ name: `${tag}North`, color: '#16a34a', shape: { type: 'polygon' } })
  expect(saved.shape.points).toHaveLength(3)
  for (const p of saved.shape.points) {
    expect(Math.abs(p.lat - 29.7648)).toBeLessThan(0.15)
    expect(Math.abs(p.lng + 95.3604)).toBeLessThan(0.15)
  }
})

test('UC-52.2 a rectangle is drawn by two corners and a circle by its centre and an edge', async ({ page, request }) => {
  await clearAll(request)
  const tag = newTag()
  await open(page)
  await page.getByRole('button', { name: 'Rectangle' }).click()
  await click(page, -120, -90)
  await click(page, 120, 90)
  await dialog(page, 'New Territory').getByLabel('Territory Name').fill(`${tag}Block`)
  await dialog(page, 'New Territory').getByRole('button', { name: 'Save' }).click()
  await expect(item(page, `${tag}Block`)).toBeVisible()

  await page.getByRole('button', { name: 'Circle' }).click()
  await expect(page.getByRole('status')).toHaveText('Click the centre, then a point of the edge.')
  await click(page, 0, 0)
  await click(page, 0, 100)
  await dialog(page, 'New Territory').getByLabel('Territory Name').fill(`${tag}Round`)
  await dialog(page, 'New Territory').getByRole('button', { name: 'Save' }).click()
  await expect(item(page, `${tag}Round`)).toBeVisible()
  await expect(page.locator('[data-map]')).toHaveAttribute('data-areas', '2')
  const [block, round] = await territories(request)
  expect(block.shape).toMatchObject({ type: 'rectangle', points: [{}, {}] })
  expect(round.shape).toMatchObject({ type: 'circle', points: [{}] })
  // 100 px, a few hundred metres to some kilometres by how far the map was zoomed.
  expect(round.shape.radius).toBeGreaterThan(500)
  expect(round.shape.radius).toBeLessThan(20000)
})

test('UC-52.3 a territory counts the orders to plan and the contacts in it, for the day chosen', async ({ page, request }) => {
  const FAR = place()
  const near = (dLat: number, dLng: number) => at(FAR, dLat, dLng)
  await clearAll(request, true)
  const tag = newTag()
  const t = await territory(request, `${tag}Far`, around(FAR))
  await order(request, tag, 'In1', near(0, 0), inDays(101))
  await order(request, tag, 'In2', near(0.05, 0.05), inDays(102))
  await order(request, tag, 'Out', near(1, 1), inDays(101))
  const closed = await order(request, tag, 'Unscheduled', near(0.01, 0.01), '')
  await contact(request, tag, 'Client', near(-0.05, 0))
  await open(page)
  await expect(item(page, t.name)).toContainText('2 orders · 1 contacts')
  await page.getByLabel('Scheduled For Date').fill(inDays(102))
  await expect(item(page, t.name)).toContainText('1 orders · 1 contacts')
  await page.getByRole('button', { name: 'Any day' }).click()
  await expect(item(page, t.name)).toContainText('2 orders')
  expect(closed.status).toBe('new')
})

test('UC-52.4 a territory is renamed and recoloured, Cancel keeps it, and a taken name is refused', async ({ page, request, errors }) => {
  const FAR = place()
  const near = (dLat: number, dLng: number) => at(FAR, dLat, dLng)
  await clearAll(request)
  const tag = newTag()
  await territory(request, `${tag}One`, around(FAR))
  await territory(request, `${tag}Two`, around(near(2, 2)), '#dc2626')
  await open(page)
  await item(page, `${tag}One`).getByRole('button', { name: `Edit ${tag}One` }).click()
  const form = dialog(page, 'Edit Territory')
  await form.getByLabel('Territory Name').fill('Changed')
  await form.getByRole('button', { name: 'Cancel' }).click()
  await expect(item(page, `${tag}One`)).toBeVisible()

  await item(page, `${tag}One`).getByRole('button', { name: `Edit ${tag}One` }).click()
  await form.getByLabel('Territory Name').fill(`${tag}TWO`)
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toContainText('already a territory with that name')
  expect(errors).toEqual([expect.stringContaining('409')])
  errors.length = 0
  await expect(form).toBeVisible()
  await form.getByLabel('Territory Name').fill(`${tag}Renamed`)
  await form.getByRole('radio', { name: '#9333ea' }).click()
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(item(page, `${tag}Renamed`)).toBeVisible()
  expect((await territories(request)).find((t) => t.name === `${tag}Renamed`)).toMatchObject({ color: '#9333ea', shape: { type: 'rectangle' } })
})

test('UC-52.5 territories are removed after a confirmation, and what was in them stays', async ({ page, request }) => {
  const FAR = place()
  const near = (dLat: number, dLng: number) => at(FAR, dLat, dLng)
  await clearAll(request)
  const tag = newTag()
  await territory(request, `${tag}A`, around(FAR))
  await territory(request, `${tag}B`, around(near(2, 2)))
  const parcel = await order(request, tag, 'Parcel', near(0, 0))
  await open(page)
  await item(page, `${tag}A`).getByRole('button', { name: `Remove ${tag}A` }).click()
  await dialog(page, 'Remove Territories').getByRole('button', { name: 'Cancel' }).click()
  await expect(item(page, `${tag}A`)).toBeVisible()
  await item(page, `${tag}A`).getByRole('button', { name: `Remove ${tag}A` }).click()
  await confirm(page, 'Remove Territories', 'Remove')
  await expect(item(page, `${tag}A`)).toHaveCount(0)
  await item(page, `${tag}B`).getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Remove Selected (1)' }).click()
  await confirm(page, 'Remove Territories', 'Remove')
  await expect.poll(() => territories(request)).toEqual([])
  const stays = (await (await request.get('/api/v1/orders')).json()) as Order[]
  expect(stays.some((o) => o.id === parcel.id)).toBe(true)
})

test('UC-52.6 a route is planned from the orders of a territory', async ({ page, request }) => {
  const FAR = place()
  const near = (dLat: number, dLng: number) => at(FAR, dLat, dLng)
  await clearAll(request, true)
  const tag = newTag()
  const day = inDays(103)
  const t = await territory(request, `${tag}Zone`, around(FAR))
  const inside = await order(request, tag, 'Inside', near(0, 0), day)
  await order(request, tag, 'Outside', near(1, 1), day)
  await open(page)
  await expect(item(page, t.name)).toContainText('1 orders')
  await item(page, t.name).getByRole('button', { name: `Plan Route from Orders in ${t.name}` }).click()
  const form = dialog(page, 'Plan Route')
  await expect(form.getByLabel('Start Date')).toHaveValue(day)
  await expect(form.getByLabel('Route Name')).toHaveValue(t.name)
  await form.getByRole('button', { name: 'Create Route' }).click()
  await expect(page).toHaveURL(/#\/routes\/r\d+$/)
  const route = await getRoute(request, page.url().split('/').at(-1)!)
  expect(route.date).toBe(day)
  expect(route.destinations.slice(1).map((d) => d.orderId)).toEqual([inside.id])
})

test('UC-52.7 a route is planned from the contacts of a territory', async ({ page, request }) => {
  const FAR = place()
  const near = (dLat: number, dLng: number) => at(FAR, dLat, dLng)
  await clearAll(request, true)
  const tag = newTag()
  const t = await territory(request, `${tag}Zone`, around(FAR))
  const inside = await contact(request, tag, 'Inside', near(0, 0))
  await contact(request, tag, 'Outside', near(1, 1))
  await open(page)
  await expect(item(page, t.name)).toContainText('1 contacts')
  await item(page, t.name).getByRole('button', { name: `Plan Route from Address Book in ${t.name}` }).click()
  await dialog(page, 'Plan Route').getByLabel('Start Date').fill(inDays(104))
  await dialog(page, 'Plan Route').getByRole('button', { name: 'Create Route' }).click()
  await expect(page).toHaveURL(/#\/routes\/r\d+$/)
  const route = await getRoute(request, page.url().split('/').at(-1)!)
  expect(route.destinations.slice(1).map((d) => d.contactId)).toEqual([inside.id])
})

test('UC-52.8 one route is planned from several territories, a shared order once', async ({ page, request }) => {
  const FAR = place()
  const near = (dLat: number, dLng: number) => at(FAR, dLat, dLng)
  await clearAll(request, true)
  const tag = newTag()
  const day = inDays(105)
  const one = await territory(request, `${tag}One`, around(FAR, 0.2))
  const two = await territory(request, `${tag}Two`, around(near(0.3, 0), 0.2))
  const a = await order(request, tag, 'A', near(-0.15, 0), day)
  const shared = await order(request, tag, 'Shared', near(0.15, 0), day)
  const b = await order(request, tag, 'B', near(0.45, 0), day)
  await open(page)
  await item(page, one.name).getByRole('checkbox').check()
  await item(page, two.name).getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Plan Combined Route (2)' }).click()
  await dialog(page, 'Plan Route').getByRole('button', { name: 'Create Route' }).click()
  await expect(page).toHaveURL(/#\/routes\/r\d+$/)
  const route = await getRoute(request, page.url().split('/').at(-1)!)
  expect(route.destinations.slice(1).map((d) => d.orderId).sort()).toEqual([a.id, shared.id, b.id].sort())
})

test('UC-52.9 a route is planned for each territory, a shared order going with the first', async ({ page, request }) => {
  const FAR = place()
  const near = (dLat: number, dLng: number) => at(FAR, dLat, dLng)
  await clearAll(request, true)
  const tag = newTag()
  const day = inDays(106)
  const one = await territory(request, `${tag}One`, around(FAR, 0.2))
  const two = await territory(request, `${tag}Two`, around(near(0.3, 0), 0.2))
  const a = await order(request, tag, 'A', near(-0.15, 0), day)
  const shared = await order(request, tag, 'Shared', near(0.15, 0), day)
  const b = await order(request, tag, 'B', near(0.45, 0), day)
  await open(page)
  await item(page, one.name).getByRole('checkbox').check()
  await item(page, two.name).getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Plan Separate Routes (2)' }).click()
  const form = dialog(page, 'Plan Separate Routes')
  await expect(form).toContainText(`${one.name}: 2 destinations`)
  await expect(form).toContainText(`${two.name}: 1 destinations`)
  await form.getByRole('button', { name: 'Create Routes' }).click()
  await expect(page).toHaveURL(/#\/routes$/)
  const made = (await (await request.get('/api/v1/routes')).json()) as { id: string; name: string }[]
  const routeOf = async (name: string) => getRoute(request, made.find((r) => r.name === name)!.id)
  expect((await routeOf(one.name)).destinations.slice(1).map((d) => d.orderId).sort()).toEqual([a.id, shared.id].sort())
  expect((await routeOf(two.name)).destinations.slice(1).map((d) => d.orderId)).toEqual([b.id])
})

test('UC-52.10 territories are created from the polygons of a KML text', async ({ page, request }) => {
  await clearAll(request)
  const tag = newTag()
  await open(page)
  await page.getByRole('button', { name: 'Create from KML' }).click()
  const form = dialog(page, 'Create Territories from KML')
  await expect(form.getByRole('button', { name: 'Add' })).toBeDisabled()
  const kml = `<kml><Document>
    <Placemark><name>${tag}Tri</name><Polygon><outerBoundaryIs><LinearRing><coordinates>-100.6,40.4,0 -100.4,40.4,0 -100.5,40.6,0 -100.6,40.4,0</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
    <Placemark><name>${tag}Line</name><LineString><coordinates>-100.6,40.4 -100.4,40.6</coordinates></LineString></Placemark>
    <Placemark><name>${tag}Quad</name><Polygon><outerBoundaryIs><LinearRing><coordinates>-99.6,40.4 -99.4,40.4 -99.4,40.6 -99.6,40.6 -99.6,40.4</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
  </Document></kml>`
  await form.getByLabel('KML').fill(kml)
  await expect(form.getByRole('status')).toHaveText('2 polygons found, 1 placemarks left out (not polygons).')
  await form.getByRole('button', { name: 'Add 2 territories' }).click()
  await expect(item(page, `${tag}Tri`)).toBeVisible()
  await expect(item(page, `${tag}Quad`)).toBeVisible()
  const saved = await territories(request)
  expect(saved.map((t) => t.shape.points.length).sort()).toEqual([3, 4])
  expect(saved[0].color).not.toBe(saved[1].color)
})

test('UC-52.11 the orders list is narrowed to a territory', async ({ page, request }) => {
  const FAR = place()
  const near = (dLat: number, dLng: number) => at(FAR, dLat, dLng)
  await clearAll(request)
  const tag = newTag()
  const t = await territory(request, `${tag}Zone`, around(FAR))
  await order(request, tag, 'Inside', near(0, 0))
  await order(request, tag, 'Outside', near(1, 1))
  await visit(page, '/#/orders')
  await page.getByRole('textbox', { name: 'Search orders' }).fill(tag)
  const row = (alias: string) => page.getByRole('table', { name: 'Orders' }).getByRole('row').filter({ has: page.getByRole('checkbox', { name: `Select ${tag}${alias}`, exact: true }) })
  await expect(row('Outside')).toBeVisible()
  await page.getByLabel('Territory').selectOption({ label: t.name })
  await expect(row('Inside')).toBeVisible()
  await expect(row('Outside')).toHaveCount(0)
  await page.getByLabel('Territory').selectOption({ label: 'Any territory' })
  await expect(row('Outside')).toBeVisible()
})

test('UC-52.12 the address book is narrowed to a territory', async ({ page, request }) => {
  const FAR = place()
  const near = (dLat: number, dLng: number) => at(FAR, dLat, dLng)
  await clearAll(request)
  const tag = newTag()
  const t = await territory(request, `${tag}Zone`, around(FAR))
  await contact(request, tag, 'Inside', near(0, 0))
  await contact(request, tag, 'Outside', near(1, 1))
  await visit(page, '/#/contacts')
  await page.getByRole('textbox', { name: 'Search contacts' }).fill(tag)
  const row = (alias: string) => page.getByRole('table', { name: 'Contacts' }).getByRole('row').filter({ has: page.getByRole('checkbox', { name: `Select ${tag}${alias}`, exact: true }) })
  await expect(row('Outside')).toBeVisible()
  await page.getByLabel('Territory').selectOption({ label: t.name })
  await expect(row('Inside')).toBeVisible()
  await expect(row('Outside')).toHaveCount(0)
})
