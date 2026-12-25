// UC-68: the page where a customer follows an order by its tracking number, and its settings.
import type { APIRequestContext, Browser, Page } from '@playwright/test'
import { API } from './auth'
import { backdoor, dialog, expect, getRoute, getSchedule, inDays, makeRoute, newTag, openEditor, openStop, test, visit } from './fixtures'

const DEFAULTS = {
  logoUrl: '', baseUrl: '', hideDriverName: false, phone: '', hideAddress: false, etaPadding: 0, expireHours: 0, hideAddressHours: 0, driverWithin: 0,
  etaSource: 'planned', orderTitle: '', orderFields: [] as string[], gallery: 'off', showNotes: false,
}
/** One transparent pixel: a picture that is a picture. */
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

async function settle(request: APIRequestContext, settings: Partial<typeof DEFAULTS>) {
  const response = await request.put('/api/v1/directory/tracking-page', { data: { ...DEFAULTS, ...settings } })
  expect(response.ok(), await response.text()).toBe(true)
}

// How the page looks is one for the whole team: each test puts back what it changed.
test.afterEach(async ({ request }) => settle(request, {}))

const fmt = (minutes: number) => {
  const h = Math.floor(minutes / 60) % 24
  return `${String(h % 12 || 12).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

/** A route of two stops with an order each, to a driver who is not on the road yet. */
async function parcels(request: APIRequestContext, over: { date?: string; stops?: number; driver?: string } = {}) {
  const tag = newTag()
  const route = await makeRoute(request, { stops: 2, ...over, name: `${tag}route`, driver: over.driver ?? 'Driver 0003', vehicle: 'Vehicle 0002' })
  const b = backdoor(request, route)
  await b.stop('Stop A', { trackingNumber: `${tag}A`, customerName: 'Jo Smith', phone: '+1 555 0100', orderNo: 'ORD-A1', revenue: 500, weight: 3, custom: [{ name: 'Floor', value: '3' }] })
  await b.stop('Stop B', { trackingNumber: `${tag}B`, customerName: 'Bo Other', phone: '+1 555 0199', orderNo: 'ORD-B1' })
  await b.note('Stop A', 'Gate code 1234')
  return { route, b, a: `${tag}A`, other: `${tag}B` }
}

const go = (page: Page, number: string) => visit(page, `/#/track/${encodeURIComponent(number)}`)
const status = (page: Page) => page.getByLabel('Status', { exact: true })
const fact = (page: Page, name: string) => page.locator('dt', { hasText: name }).locator('xpath=following-sibling::dd[1]')
const hasFact = (page: Page, name: string) => page.locator('dt', { hasText: name })
const driverPin = (page: Page) => page.getByRole('button', { name: 'Driver', exact: true })

test('UC-68.1 the page needs no login: a number is typed, in any case, and an unknown one is told so', async ({ browser, request }) => {
  const { a } = await parcels(request)
  const guest = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  try {
    await guest.route('https://tiles.openfreemap.org/**', (route) => route.fulfill({ json: { version: 8, sources: {}, layers: [] } }))
    const page = await guest.newPage()
    await visit(page, '/#/track')
    await expect(page.getByRole('heading', { level: 1, name: 'Track Your Order' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Log in' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Track Order' })).toBeDisabled()
    await page.getByLabel('Tracking Number').fill(` ${a.toLowerCase()} `)
    await page.getByRole('button', { name: 'Track Order' }).click()
    await expect(page.getByRole('heading', { level: 2, name: `Order ${a}` })).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`#/track/${encodeURIComponent(a.toLowerCase())}`))
    await expect(status(page)).toHaveText('Preparing')

    await page.getByLabel('Tracking Number').fill('NOPE-0000')
    await page.getByRole('button', { name: 'Track Order' }).click()
    await expect(page.getByRole('alert')).toHaveText('No order has that tracking number.')
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(0)
  } finally {
    await guest.close()
  }
})

test('UC-68.2 a stop with a tracking number has a link to its page in the editor', async ({ page, request }) => {
  const { route, a } = await parcels(request)
  await backdoor(request, route).stop('Stop A', { trackingNumber: a })
  await openEditor(page, route)
  const panel = await openStop(page, 'Stop A')
  const link = panel.getByRole('link', { name: 'Open the tracking page' })
  await expect(link).toHaveAttribute('href', new RegExp(`/#/track/${encodeURIComponent(a)}$`))
  await expect(link).toHaveAttribute('target', '_blank')
  await backdoor(request, route).stop('Stop A', { trackingNumber: '' })
  await openEditor(page, route)
  await expect(await openStop(page, 'Stop A')).not.toContainText('Open the tracking page')
})

test('UC-68.3 the status follows the route and the visit: Preparing, On Its Way, Done, Not Delivered', async ({ page, request }) => {
  const { b, a, other } = await parcels(request)
  const steps = page.getByRole('list', { name: 'Progress' })
  await go(page, a)
  await expect(status(page)).toHaveText('Preparing')
  await expect(page.getByText('The route has not started yet.')).toBeVisible()
  await expect(steps.getByRole('listitem').filter({ hasText: 'Preparing' })).toHaveAttribute('aria-current', 'step')

  await b.dispatch()
  await b.status('started')
  await go(page, a)
  await expect(status(page)).toHaveText('On Its Way')
  await expect(steps.getByRole('listitem').filter({ hasText: 'On Its Way' })).toHaveAttribute('aria-current', 'step')

  await b.visit('Stop A', 'done', { arrivedAt: 600 })
  await b.visit('Stop B', 'failed')
  await go(page, a)
  await expect(status(page)).toHaveText('Done')
  await expect(page.getByText('The order was delivered.')).toBeVisible()
  await go(page, other)
  await expect(status(page)).toHaveText('Not Delivered')
  await expect(steps.getByRole('listitem').filter({ hasText: 'Not Delivered' })).toBeVisible()
  await expect(page.getByText('The driver could not deliver the order.')).toBeVisible()
})

test('UC-68.4 by default the page shows that stop and the driver, and nothing else of the route or the customer', async ({ page, request }) => {
  const { a, route } = await parcels(request)
  await go(page, a)
  await expect(fact(page, 'Driver')).toHaveText('Driver 0003')
  await expect(fact(page, 'Address')).toHaveText('100 Test St')
  await expect(page.getByRole('region', { name: 'Where your order is' })).toBeVisible()
  const text = await page.locator('main').innerText()
  for (const hidden of ['Jo Smith', '+1 555', 'ORD-A1', 'Revenue', 'Gate code', 'Bo Other', 'ORD-B1', '101 Test St', route.name, 'Stop A', 'Stop B']) {
    expect(text, `the page gives away ${hidden}`).not.toContain(hidden)
  }
  await expect(page.getByRole('region', { name: 'Gallery' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Notes' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: /555/ })).toHaveCount(0)
})

test('UC-68.5 the expected arrival is the plan, with a window when it is padded; after the visit it says when the driver came', async ({ page, request }) => {
  const { route, b, a } = await parcels(request, { date: inDays(1) })
  const planned = (await getSchedule(request, route.id)).arrivals[1]
  await go(page, a)
  await expect(fact(page, 'Expected Arrival')).toHaveText(`${fmt(planned)}, ${new Date(`${route.date}T12:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`)
  await settle(request, { etaPadding: 30 })
  await go(page, a)
  await expect(fact(page, 'Expected Arrival')).toContainText(`${fmt(planned)} – ${fmt(planned + 30)}`)

  await b.dispatch()
  await b.status('started')
  await b.visit('Stop A', 'done', { arrivedAt: 600 })
  await go(page, a)
  await expect(hasFact(page, 'Expected Arrival')).toHaveCount(0)
  await expect(fact(page, 'Visited')).toContainText('10:00 AM')
})

test('UC-68.6 the settings tab changes what the page shows: logo, driver, phone, title, fields, photos and notes', async ({ page, request, browser }) => {
  const { a } = await parcels(request)
  await visit(page, '/#/notifications')
  await page.getByRole('tab', { name: 'Tracking Page', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Open Your Customer Portal' })).toHaveAttribute('href', '#/track')
  const save = page.getByRole('button', { name: 'Save Tracking Page' })
  await expect(save).toBeDisabled()
  await expect(page.getByRole('switch', { name: "Show Driver's Name" })).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('switch', { name: 'Display Destination Address' })).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('switch', { name: 'Enable Gallery' })).toHaveAttribute('aria-checked', 'false')

  await page.getByLabel('Logo Image URL').fill('https://logo.example.test/logo.png')
  await page.getByRole('switch', { name: "Show Driver's Name" }).click()
  await page.getByLabel('Phone Number', { exact: true }).fill('555 0000')
  await page.getByLabel('Custom Title').fill('Your parcel')
  await page.getByRole('button', { name: 'Manage Order Information' }).click()
  const fields = dialog(page, 'Manage Order Information')
  await fields.getByLabel('Weight').check()
  await fields.getByLabel('Order No').check()
  await fields.getByLabel('Own field of the stop').fill('Floor')
  await fields.getByRole('button', { name: 'Add Field' }).click()
  await expect(fields.getByLabel('Floor')).toBeChecked()
  await fields.getByLabel('Own field of the stop').fill('Gate')
  await fields.getByRole('button', { name: 'Add Field' }).click()
  await fields.getByLabel('Gate').click()
  await fields.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Shown: Weight, Order No, Floor.')).toBeVisible()
  await page.getByRole('switch', { name: 'Show Note Details' }).click()
  await expect(save).toBeEnabled()
  await save.click()
  await expect(save).toBeDisabled()

  const saved = (await (await request.get('/api/v1/directory')).json()).trackingPage
  expect(saved).toMatchObject({ logoUrl: 'https://logo.example.test/logo.png', hideDriverName: true, phone: '555 0000', orderTitle: 'Your parcel', orderFields: ['weight', 'order_no', 'custom_fields.Floor'], showNotes: true })

  const guest = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  try {
    await guest.route('https://tiles.openfreemap.org/**', (route) => route.fulfill({ json: { version: 8, sources: {}, layers: [] } }))
    await guest.route('https://logo.example.test/**', (route) => route.fulfill({ contentType: 'image/png', body: PIXEL }))
    const seen = await guest.newPage()
    await visit(seen, `/#/track/${encodeURIComponent(a)}`)
    await expect(seen.getByRole('img', { name: 'Logo' })).toHaveAttribute('src', 'https://logo.example.test/logo.png')
    await expect(hasFact(seen, 'Driver')).toHaveCount(0)
    await expect(seen.getByRole('link', { name: '555 0000' })).toHaveAttribute('href', 'tel:5550000')
    const info = seen.getByRole('region', { name: 'Your parcel' })
    await expect(info.locator('dt')).toHaveText(['Weight', 'Order No', 'Floor'])
    await expect(info.locator('dd')).toHaveText(['3', 'ORD-A1', '3'])
    await expect(seen.getByRole('region', { name: 'Notes' })).toContainText('Gate code 1234')
    await expect(seen.locator('main')).not.toContainText('Jo Smith')
  } finally {
    await guest.close()
  }
})

test('UC-68.7 a logo that is not a web address is not saved, and changes can be dropped', async ({ page }) => {
  await visit(page, '/#/notifications')
  await page.getByRole('tab', { name: 'Tracking Page', exact: true }).click()
  const save = page.getByRole('button', { name: 'Save Tracking Page' })
  await page.getByLabel('Logo Image URL').fill('ftp://example.com/logo.png')
  await expect(page.getByRole('alert')).toContainText('begins with http:// or https://')
  await expect(save).toBeDisabled()
  await page.getByLabel('Logo Image URL').fill('')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.getByLabel('Phone Number', { exact: true }).fill('555 1111')
  await expect(save).toBeEnabled()
  await page.getByRole('button', { name: 'Discard Changes' }).click()
  await expect(page.getByLabel('Phone Number', { exact: true })).toHaveValue('')
  await expect(save).toBeDisabled()
})

test('UC-68.8 the driver is on the map only on the way, and near when the team asks for it', async ({ page, request }) => {
  const { b, a } = await parcels(request, { date: inDays(1) })
  await b.dispatch()
  await b.status('started')
  await go(page, a)
  await expect(page.getByRole('button', { name: 'Your address' })).toBeVisible()
  await expect(driverPin(page)).toHaveCount(0)

  await b.track([{ second: 36000, lat: 29.77, lng: -95.36, speedKmh: 30 }])
  await go(page, a)
  await expect(driverPin(page)).toBeVisible()

  // The arrival is a day away: the driver is not near.
  await settle(request, { driverWithin: 15 })
  await go(page, a)
  await expect(page.getByRole('button', { name: 'Your address' })).toBeVisible()
  await expect(driverPin(page)).toHaveCount(0)

  await settle(request, { hideAddress: true })
  await go(page, a)
  await expect(page.getByRole('button', { name: 'Your address' })).toHaveCount(0)
  await expect(hasFact(page, 'Address')).toHaveCount(0)
})

/** A driver with an account, and a route of two stops sent to them. */
async function withDriver(request: APIRequestContext, browser: Browser) {
  const name = `${newTag()}driver`
  const login = name.toLowerCase()
  expect((await request.post('/api/v1/directory/drivers', { data: { name } })).status()).toBe(201)
  expect((await request.put(`/api/v1/users/${login}`, { data: { role: 'driver', driver: name, password: 'driver pass' } })).status()).toBe(204)
  const made = await parcels(request, { driver: name })
  await made.b.dispatch()
  await made.b.status('started')
  const phone = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  expect((await phone.request.post(`${API}/api/v1/auth/login`, { data: { login, password: 'driver pass' } })).ok()).toBe(true)
  const photo = async (alias: string, key: string) => {
    const stop = made.route.destinations.find((d) => d.alias === alias)!.id
    const response = await phone.request.post(`${API}/api/v1/driver/routes/${made.route.id}/stops/${stop}/proofs`, {
      data: { kind: 'photo', key, data: Buffer.concat([PIXEL, Buffer.from(key)]).toString('base64') },
    })
    expect(response.status(), await response.text()).toBe(201)
  }
  return { ...made, phone, photo }
}

test('UC-68.9 the gallery shows all, the first or the last photo of that stop, and serves no photo that is not shown', async ({ page, request, browser }) => {
  const { route, a, other, phone, photo } = await withDriver(request, browser)
  try {
    await photo('Stop A', 'first-photo')
    await photo('Stop A', 'second-photo')
    await photo('Stop B', 'other-photo')
    const [first, last] = (await getRoute(request, route.id)).destinations[1].proofs.map((p) => p.id)
    const otherProof = (await getRoute(request, route.id)).destinations[2].proofs[0].id
    const photoUrl = (number: string, id: number) => `${API}/api/v1/track/${encodeURIComponent(number)}/photos/${id}`
    const images = page.getByRole('region', { name: 'Gallery' }).getByRole('img')

    await go(page, a)
    await expect(page.getByRole('region', { name: 'Gallery' })).toHaveCount(0)
    expect((await phone.request.get(photoUrl(a, first))).status()).toBe(404)

    await settle(request, { gallery: 'all' })
    await go(page, a)
    await expect(images).toHaveCount(2)
    await expect(images.first()).toHaveAttribute('src', new RegExp(`/photos/${first}$`))
    expect((await phone.request.get(photoUrl(a, first))).headers()['content-type']).toBe('image/png')
    // Not through the number of another stop, and not one of another stop.
    expect((await phone.request.get(photoUrl(other, first))).status()).toBe(404)
    expect((await phone.request.get(photoUrl(a, otherProof))).status()).toBe(404)

    await settle(request, { gallery: 'first' })
    await go(page, a)
    await expect(images).toHaveCount(1)
    await expect(images).toHaveAttribute('src', new RegExp(`/photos/${first}$`))
    expect((await phone.request.get(photoUrl(a, last))).status()).toBe(404)

    await settle(request, { gallery: 'last' })
    await go(page, a)
    await expect(images).toHaveAttribute('src', new RegExp(`/photos/${last}$`))
  } finally {
    await phone.close()
  }
})

test('UC-68.10 the address and then the details are hidden some hours after the visit', async ({ page, request }) => {
  const { b, a, other } = await parcels(request, { date: inDays(-3) })
  await b.dispatch()
  await b.status('started')
  await b.visit('Stop A', 'done', { arrivedAt: 600 })
  await settle(request, { orderFields: ['order_no'], hideAddressHours: 1 })
  await go(page, a)
  await expect(status(page)).toHaveText('Done')
  await expect(hasFact(page, 'Address')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Your address' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Order Information' })).toContainText('ORD-A1')
  await expect(fact(page, 'Driver')).toHaveText('Driver 0003')

  await settle(request, { orderFields: ['order_no'], hideAddressHours: 1, expireHours: 1 })
  await go(page, a)
  await expect(status(page)).toHaveText('Done')
  await expect(page.getByText('The details of this order are no longer shown.')).toBeVisible()
  await expect(hasFact(page, 'Driver')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Order Information' })).toHaveCount(0)

  // A stop nobody has visited keeps its details whatever the hours.
  await go(page, other)
  await expect(status(page)).toHaveText('On Its Way')
  await expect(page.getByText('no longer shown')).toHaveCount(0)
})

test('UC-68.11 the page asks again by itself while it is open', async ({ page, request }) => {
  test.setTimeout(90_000)
  const { b, a } = await parcels(request)
  await go(page, a)
  await expect(status(page)).toHaveText('Preparing')
  await b.dispatch()
  await b.status('started')
  await expect(status(page)).toHaveText('On Its Way', { timeout: 30_000 })
})

test('UC-68.12 the arrival is the plan, or the plan moved by how late the driver was at the last stop they reported', async ({ page, request }) => {
  const { route, b, other } = await parcels(request, { date: inDays(1) })
  const planned = (await getSchedule(request, route.id)).arrivals[2]
  await b.dispatch()
  await b.status('started')
  await b.visit('Stop A', 'done', { arrivedAt: (await getSchedule(request, route.id)).arrivals[1] + 20 })
  await go(page, other)
  await expect(fact(page, 'Expected Arrival')).toContainText(fmt(planned))
  await settle(request, { etaSource: 'predicted' })
  await go(page, other)
  await expect(fact(page, 'Expected Arrival')).toContainText(fmt(planned + 20))
})
