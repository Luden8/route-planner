// UC-64: geofences. The positions of a driver tell when they came to a stop and left it.
import type { APIRequestContext, Page } from '@playwright/test'
import type { Contact, Geofence, GeofenceSettings } from '../src/entities/route/model/types'
import { backdoor, dialog, expect, getRoute, makeRoute, newTag, openEditor, test, visit, type Route } from './fixtures'

const OFF = { enabled: false, radius: 150, minVisitSeconds: 0 }
const setGeofences = async (request: APIRequestContext, settings: GeofenceSettings) =>
  expect((await request.put('/api/v1/directory/geofences', { data: settings })).status()).toBe(200)
// What the team chose is shared by everyone: each test leaves the default.
test.afterEach(({ request }) => setGeofences(request, OFF))

type Fix = { second: number; lat: number; lng: number; speedKmh: number }
const fix = (second: number, at: { lat: number; lng: number }): Fix => ({ second, ...at, speedKmh: 0 })
const AWAY = { lat: 30.5, lng: -95.9 }
const at = (route: Route, alias: string) => {
  const d = route.destinations.find((x) => x.alias === alias)!
  return { lat: d.lat, lng: d.lng }
}
const times = async (request: APIRequestContext, route: Route, alias: string) => {
  const d = (await getRoute(request, route.id)).destinations.find((x) => x.alias === alias)!
  return { arrivedAt: d.arrivedAt ?? null, departedAt: d.departedAt ?? null, visitStatus: d.visitStatus }
}
const events = async (request: APIRequestContext, route: Route) =>
  ((await (await request.get(`/api/v1/routes/${route.id}/events`)).json()) as { kind: string; text: string }[]).filter((e) => e.kind === 'geofence').map((e) => e.text)

async function contact(request: APIRequestContext, tag: string, geofence?: Geofence): Promise<Contact> {
  const data = { contacts: [{ alias: `${tag}Client`, address: '5 Gate St', lat: 29.8, lng: -95.4, ...(geofence && { geofence }) }] }
  const response = await request.post('/api/v1/contacts', { data })
  expect(response.ok(), await response.text()).toBe(true)
  return (await response.json())[0]
}
const stored = async (request: APIRequestContext, tag: string) =>
  ((await (await request.get('/api/v1/contacts')).json()) as Contact[]).find((c) => c.alias === `${tag}Client`)!

const AREA: Geofence = {
  name: 'Back gate',
  minVisitSeconds: 30,
  shape: { type: 'rectangle', points: [{ lat: 29.802, lng: -95.401 }, { lat: 29.804, lng: -95.399 }] },
}

async function editClient(page: Page, tag: string) {
  await visit(page, '/#/contacts')
  await page.getByRole('textbox', { name: 'Search contacts' }).fill(tag)
  await page.getByRole('button', { name: `Edit ${tag}Client` }).click()
  return dialog(page, 'Edit Address')
}

test('UC-64.1 the team chooses on the Team page whether visits are found from positions, the radius and the minimum', async ({ page, request }) => {
  await visit(page, '/#/team')
  const section = page.getByRole('region', { name: 'Geofences' })
  const radius = section.getByRole('spinbutton', { name: 'Default Geofence Radius, m' })
  const minimum = section.getByRole('spinbutton', { name: 'Minimum Visit Duration, s' })
  await expect(section.getByRole('checkbox', { name: 'Detect visits from positions' })).not.toBeChecked()
  await expect(radius).toHaveValue('150')
  await section.getByRole('checkbox', { name: 'Detect visits from positions' }).click()
  await expect(section.getByRole('checkbox', { name: 'Detect visits from positions' })).toBeChecked()
  await radius.fill('250')
  await radius.blur()
  await minimum.fill('45')
  await minimum.blur()
  await expect
    .poll(async () => ((await (await request.get('/api/v1/directory')).json()) as { geofences: GeofenceSettings }).geofences)
    .toEqual({ enabled: true, radius: 250, minVisitSeconds: 45 })
  await page.reload()
  await expect(section.getByRole('checkbox', { name: 'Detect visits from positions' })).toBeChecked()
  await expect(radius).toHaveValue('250')
  await expect(minimum).toHaveValue('45')
  for (const bad of [{ radius: 9, minVisitSeconds: 0 }, { radius: 5001, minVisitSeconds: 0 }, { radius: 100, minVisitSeconds: 3601 }, { radius: 100, minVisitSeconds: -1 }]) {
    expect((await request.put('/api/v1/directory/geofences', { data: { enabled: true, ...bad } })).status()).toBe(400)
  }
})

test('UC-64.2 a geofence of a client is drawn on the map, needs a name and a shape, and is kept with the client', async ({ page, request }) => {
  const tag = newTag()
  await contact(request, tag)
  const form = await editClient(page, tag)
  await expect(form.getByText('No geofence of its own')).toBeVisible()
  await form.getByRole('button', { name: 'Set Custom Geofence' }).click()
  const fence = dialog(page, 'Custom Geofence')
  await expect(fence.getByRole('button', { name: 'Save' })).toBeDisabled()
  await fence.getByRole('group', { name: 'Draw a geofence' }).getByRole('button', { name: 'Circle' }).click()
  const map = fence.getByRole('region', { name: 'Geofence map' })
  await map.scrollIntoViewIfNeeded()
  const box = (await map.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.click(box.x + box.width / 2 + 40, box.y + box.height / 2)
  await expect(fence.getByRole('button', { name: 'Save' })).toBeDisabled() // no name yet
  await fence.getByLabel('Geofence Name').fill('Loading dock')
  await fence.getByLabel('Minimum Visit Duration, s').fill('90')
  await expect(fence.getByRole('button', { name: 'Save' })).toBeEnabled()
  await fence.getByRole('button', { name: 'Save' }).click()
  await expect(form.getByText('Loading dock')).toBeVisible()
  await expect(form.getByText('minimum visit 90 s')).toBeVisible()

  // Cancel of the card keeps what was there.
  await form.getByRole('button', { name: 'Cancel' }).click()
  expect((await stored(request, tag)).geofence).toBeUndefined()

  const again = await editClient(page, tag)
  await again.getByRole('button', { name: 'Set Custom Geofence' }).click()
  const second = dialog(page, 'Custom Geofence')
  await second.getByRole('group', { name: 'Draw a geofence' }).getByRole('button', { name: 'Rectangle' }).click()
  await map.scrollIntoViewIfNeeded()
  const where = (await second.getByRole('region', { name: 'Geofence map' }).boundingBox())!
  await page.mouse.click(where.x + where.width / 2 - 30, where.y + where.height / 2 - 30)
  await page.mouse.click(where.x + where.width / 2 + 30, where.y + where.height / 2 + 30)
  await second.getByLabel('Geofence Name').fill('Yard')
  await second.getByRole('button', { name: 'Save' }).click()
  await again.getByRole('button', { name: 'Save' }).click()
  await expect.poll(async () => (await stored(request, tag)).geofence).toMatchObject({ name: 'Yard', minVisitSeconds: 60, shape: { type: 'rectangle' } })
  expect((await stored(request, tag)).geofence!.shape.points).toHaveLength(2)
})

test('UC-64.3 the geofence of a client is shown, changed and deleted; then the circle of the team is used again', async ({ page, request }) => {
  const tag = newTag()
  await contact(request, tag, AREA)
  const form = await editClient(page, tag)
  await expect(form.getByText('Back gate')).toBeVisible()
  await expect(form.getByText('Rectangle')).toBeVisible()
  await expect(form.getByText('minimum visit 30 s')).toBeVisible()
  await form.getByRole('button', { name: 'Edit Custom Geofence' }).click()
  const fence = dialog(page, 'Custom Geofence')
  await expect(fence.getByLabel('Geofence Name')).toHaveValue('Back gate')
  await fence.getByLabel('Geofence Name').fill('Side gate')
  await fence.getByLabel('Minimum Visit Duration, s').fill('0')
  await fence.getByRole('button', { name: 'Save' }).click()
  await form.getByRole('button', { name: 'Save' }).click()
  await expect.poll(async () => (await stored(request, tag)).geofence).toMatchObject({ name: 'Side gate', minVisitSeconds: 0, shape: AREA.shape })

  const again = await editClient(page, tag)
  await again.getByRole('button', { name: 'Delete Custom Geofence' }).click()
  await expect(again.getByText('No geofence of its own')).toBeVisible()
  await again.getByRole('button', { name: 'Save' }).click()
  await expect.poll(async () => (await stored(request, tag)).geofence).toBeUndefined()
})

test('UC-64.4 a stay in the circle of the team for the minimum writes the arrival; driving past does not', async ({ page, request }) => {
  await setGeofences(request, { enabled: true, radius: 100, minVisitSeconds: 60 })
  const route = await makeRoute(request, { stops: 2 })
  const stop = at(route, 'Stop A')
  const track = backdoor(request, route).track
  await track([fix(36000, stop), fix(36030, stop), fix(36040, AWAY)])
  expect(await times(request, route, 'Stop A')).toMatchObject({ arrivedAt: null, departedAt: null })
  await track([fix(36600, stop), fix(36660, stop)])
  expect(await times(request, route, 'Stop A')).toEqual({ arrivedAt: 610, departedAt: null, visitStatus: 'pending' })
  expect(await events(request, route)).toEqual(['Arrival at “Stop A” found at 10:10 from the positions'])

  await openEditor(page, route)
  await page.getByRole('button', { name: 'Toggle route info' }).click()
  const info = page.getByRole('region', { name: 'Route Info' })
  await info.getByRole('tab', { name: 'Activity tab' }).click()
  await expect(info.getByText('Arrival at “Stop A” found at 10:10 from the positions')).toBeVisible()
})

test('UC-64.5 the departure is written when the driver leaves; times the driver reported are kept', async ({ request }) => {
  await setGeofences(request, { enabled: true, radius: 100, minVisitSeconds: 0 })
  const route = await makeRoute(request, { stops: 2 })
  const api = backdoor(request, route)
  await api.track([fix(36600, at(route, 'Stop A')), fix(36700, at(route, 'Stop A'))])
  expect(await times(request, route, 'Stop A')).toMatchObject({ arrivedAt: 610, departedAt: null })
  await api.track([fix(37000, AWAY)])
  expect(await times(request, route, 'Stop A')).toMatchObject({ arrivedAt: 610, departedAt: 616 })
  // The newest first.
  expect(await events(request, route)).toEqual([
    'Departure from “Stop A” found at 10:16 from the positions',
    'Arrival at “Stop A” found at 10:10 from the positions',
  ])
  // The driver said they were at B at 08:20; the positions say 11:00, and the driver is believed.
  await api.visit('Stop B', 'done', { arrivedAt: 500 })
  await api.track([fix(39600, at(route, 'Stop B')), fix(39700, at(route, 'Stop B')), fix(40000, AWAY)])
  expect(await times(request, route, 'Stop B')).toEqual({ arrivedAt: 500, departedAt: null, visitStatus: 'done' })
})

test('UC-64.6 a client with a geofence is found in it; the other stops in the circle; the start is not visited', async ({ request }) => {
  await setGeofences(request, { enabled: true, radius: 100, minVisitSeconds: 60 })
  const tag = newTag()
  const client = await contact(request, tag, AREA)
  const route = await makeRoute(request, { stops: 1 })
  const added = await request.post(`/api/v1/routes/${route.id}/stops`, { data: { alias: 'Client', address: '5 Gate St', lat: client.lat, lng: client.lng, contactId: client.id } })
  expect(added.status()).toBe(201)
  const api = backdoor(request, route)
  const depot = at(route, route.destinations[0].alias)

  // At the address itself the client's area is not entered: it lies further north.
  await api.track([fix(36000, { lat: client.lat, lng: client.lng }), fix(36200, { lat: client.lat, lng: client.lng }), fix(36300, depot), fix(36500, depot)])
  expect(await times(request, route, 'Client')).toMatchObject({ arrivedAt: null })
  expect((await getRoute(request, route.id)).destinations[0]).toMatchObject({ isDepot: true })
  expect((await getRoute(request, route.id)).destinations[0].arrivedAt ?? null).toBeNull()

  // In the area, 30 s are enough for this client.
  await api.track([fix(37200, { lat: 29.803, lng: -95.4 }), fix(37230, { lat: 29.803, lng: -95.4 })])
  expect(await times(request, route, 'Client')).toMatchObject({ arrivedAt: 620, departedAt: null })
  // The other stop has none of its own: the circle of the team.
  await api.track([fix(38000, at(route, 'Stop A')), fix(38070, at(route, 'Stop A'))])
  expect(await times(request, route, 'Stop A')).toMatchObject({ arrivedAt: 633 })
})

test('UC-64.7 with the geofences off positions write nothing, and a found arrival does not mark the visit', async ({ request }) => {
  const route = await makeRoute(request, { stops: 1 })
  const stop = at(route, 'Stop A')
  const api = backdoor(request, route)
  await api.track([fix(36600, stop), fix(36700, stop), fix(37000, AWAY)])
  expect(await times(request, route, 'Stop A')).toEqual({ arrivedAt: null, departedAt: null, visitStatus: 'pending' })
  expect(await events(request, route)).toEqual([])

  await setGeofences(request, { enabled: true, radius: 100, minVisitSeconds: 0 })
  await api.track([fix(37100, stop), fix(37200, stop)])
  const found = await times(request, route, 'Stop A')
  expect(found.arrivedAt).not.toBeNull()
  expect(found.visitStatus).toBe('pending')
  expect((await getRoute(request, route.id)).status).toBe('planned')
})
