// UC-30, UC-47 and UC-50: logging in, what each role gets, and the driver's page on a phone.
import { createServer, request as forward } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { APIRequestContext, Browser, Page } from '@playwright/test'
import { API, PASSWORD } from './auth'
import { backdoor, dialog, expect, getRoute, inDays, makeRoute, newTag, openEditor, openStop, stopRow, test, today, visit, type Route } from './fixtures'

const PHONE = { width: 390, height: 844 }

const logIn = async (page: Page, login: string, password: string) => {
  await page.getByLabel('Login').fill(login)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
}
/** The form, as someone without a session sees it. */
const loggedOut = async (page: Page) => {
  await page.context().clearCookies()
  await visit(page, '/#/routes')
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible()
}

/** A driver of this test alone, with an account. */
async function newDriver(request: APIRequestContext) {
  const name = `${newTag()}driver`
  const login = name.toLowerCase()
  expect((await request.post('/api/v1/directory/drivers', { data: { name } })).status()).toBe(201)
  expect((await request.put(`/api/v1/users/${login}`, { data: { role: 'driver', driver: name, password: 'driver pass' } })).status()).toBe(204)
  return { name, login }
}

async function sentTo(request: APIRequestContext, driver: string, options: { stops?: number; date?: string } = {}): Promise<Route> {
  const route = await makeRoute(request, { stops: 2, ...options, driver, vehicle: 'Vehicle 0001' })
  await backdoor(request, route).dispatch()
  return route
}

/** The driver's page on a phone, logged in. */
async function onThePhone(page: Page, login: string, errors: string[]) {
  await page.setViewportSize(PHONE)
  await loggedOut(page)
  await logIn(page, login, 'driver pass')
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
  // The question "who am I" was answered 401 before the login.
  errors.length = 0
}

const card = (page: Page, alias: string) => page.getByRole('listitem').filter({ has: page.getByRole('button', { name: new RegExp(`${alias} \\d+ Test St`) }) })
const summary = (page: Page) => page.getByRole('region', { name: 'Route' })

test('UC-30.1 without a session there is only the form, and a wrong password is refused', async ({ page, errors }) => {
  await loggedOut(page)
  await expect(page.getByRole('table')).toHaveCount(0)
  await logIn(page, 'admin', 'not the password')
  await expect(page.getByRole('alert')).toHaveText('Wrong login or password.')
  await logIn(page, 'Admin', PASSWORD)
  await expect(page.getByRole('table', { name: 'Routes' })).toBeVisible()
  errors.length = 0
})

test('UC-30.2 logging out closes the application and the API', async ({ page, errors }) => {
  await loggedOut(page)
  await logIn(page, 'admin', PASSWORD)
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible()
  expect((await page.request.get('/api/v1/routes')).status()).toBe(401)
  errors.length = 0
})

test('UC-30.3 an account made for a driver opens the driver page, not the office', async ({ page, request, errors }) => {
  const name = `${newTag()}driver`
  const login = name.toLowerCase()
  await request.post('/api/v1/directory/drivers', { data: { name } })
  await visit(page, '/#/team')
  const accounts = page.getByRole('region', { name: 'Accounts' })
  await accounts.getByLabel('Drives as').selectOption(name)
  await accounts.getByLabel('Login').fill(login)
  await accounts.getByLabel('Password, 8 or more').fill('driver pass')
  await accounts.getByRole('button', { name: 'Add account' }).click()
  await expect(accounts.getByRole('listitem').filter({ hasText: login })).toContainText(`Drives as ${name}`)

  await onThePhone(page, login, errors)
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
  await visit(page, '/#/team')
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
  expect((await page.request.get('/api/v1/routes')).status()).toBe(403)
})

test('UC-30.4 a short password is not taken, and removing an account ends its session', async ({ page, request, errors, browser }) => {
  const driver = await newDriver(request)
  const phone = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: PHONE })
  const theirs = await phone.newPage()
  await visit(theirs, '/')
  await logIn(theirs, driver.login, 'driver pass')
  await expect(theirs.getByRole('heading', { level: 1, name: driver.name })).toBeVisible()

  await visit(page, '/#/team')
  const accounts = page.getByRole('region', { name: 'Accounts' })
  await accounts.getByLabel('Kind').selectOption('dispatcher')
  await accounts.getByLabel('Login').fill('eve')
  await accounts.getByLabel('Password, 8 or more').fill('short')
  await expect(accounts.getByRole('button', { name: 'Add account' })).toBeDisabled()
  await accounts.getByRole('button', { name: 'Remove account admin' }).click()
  await expect(accounts.getByRole('alert')).toHaveText('You cannot remove your own account.')
  await accounts.getByRole('button', { name: `Remove account ${driver.login}` }).click()
  await expect(accounts.getByRole('listitem').filter({ hasText: driver.login })).toHaveCount(0)

  await theirs.reload()
  await expect(theirs.getByRole('button', { name: 'Log in' })).toBeVisible()
  await phone.close()
  errors.length = 0
})

test('UC-30.5 after several wrong passwords a login has to wait', async ({ page, errors }) => {
  const login = newTag().toLowerCase()
  await loggedOut(page)
  for (let i = 0; i < 5; i++) {
    await logIn(page, login, 'a wrong password')
    await expect(page.getByLabel('Password')).toHaveValue('')
  }
  await logIn(page, login, 'a wrong password')
  await expect(page.getByRole('alert')).toContainText('Too many wrong passwords')
  errors.length = 0
})

test('UC-47.1 a driver sees their own dispatched routes of today and tomorrow only', async ({ page, request, errors }) => {
  const driver = await newDriver(request)
  const other = await newDriver(request)
  await onThePhone(page, driver.login, errors)
  await expect(page.getByText('No routes have been sent to you yet.')).toBeVisible()
  const mine = await sentTo(request, driver.name)
  const next = await sentTo(request, driver.name, { date: inDays(1) })
  const later = await sentTo(request, driver.name, { date: inDays(3) })
  const theirs = await sentTo(request, other.name)
  const unsent = await makeRoute(request, { stops: 1, driver: driver.name, vehicle: 'Vehicle 0001' })
  await page.reload()
  const routes = page.getByRole('navigation', { name: 'Your routes' })
  await expect(routes.getByRole('button')).toHaveCount(2)
  for (const route of [mine, next]) await expect(routes).toContainText(route.name)
  for (const route of [later, theirs, unsent]) await expect(routes).not.toContainText(route.name)
})

test('UC-47.2 starting, arriving and reporting reach the office with the times', async ({ page, request, errors }) => {
  const driver = await newDriver(request)
  const route = await sentTo(request, driver.name)
  await onThePhone(page, driver.login, errors)
  await summary(page).getByRole('button', { name: 'Start route' }).click()
  await expect.poll(async () => (await getRoute(request, route.id)).status).toBe('started')
  // The next destination is open by itself.
  await card(page, 'Stop A').getByRole('button', { name: 'I have arrived' }).click()
  await expect(card(page, 'Stop A')).toContainText('Arrived')
  await card(page, 'Stop A').getByRole('button', { name: 'Done' }).click()
  await card(page, 'Stop B').getByRole('button', { name: 'Failed' }).click()
  await expect(summary(page)).toContainText('2 of 2 destinations reported')
  await expect.poll(async () => (await getRoute(request, route.id)).destinations.map((d) => d.visitStatus)).toEqual(['pending', 'done', 'failed'])
  const [, first] = (await getRoute(request, route.id)).destinations
  expect(first.arrivedAt).not.toBeNull()
  expect(first.departedAt).toBeGreaterThanOrEqual(first.arrivedAt!)
})

test('UC-47.3 a destination gives directions and the customer to call, and takes a note', async ({ page, request, errors }) => {
  const driver = await newDriver(request)
  const route = await sentTo(request, driver.name, { stops: 1 })
  await backdoor(request, route).stop('Stop A', { customerName: 'Ann Lee', phone: '+1 (713) 555-0100', revenue: 900 })
  await onThePhone(page, driver.login, errors)
  const stop = card(page, 'Stop A')
  await expect(stop).toContainText('Ann Lee')
  await expect(stop.getByRole('link', { name: 'Navigate' })).toHaveAttribute('href', /maps.*29\.78\d*,-95\.36/)
  await expect(stop.getByRole('link', { name: 'Call' })).toHaveAttribute('href', 'tel:+17135550100')
  await expect(page.getByText('900')).toHaveCount(0)
  await stop.getByLabel('Note').fill('left with the guard')
  await stop.getByRole('button', { name: 'Add' }).click()
  await expect(stop.getByRole('list', { name: 'Notes' })).toContainText('left with the guard')
  await expect.poll(async () => (await getRoute(request, route.id)).destinations[1].notes.map((n) => n.text)).toEqual(['left with the guard'])
})

test('UC-47.4 the route is finished only when every destination is reported', async ({ page, request, errors }) => {
  const driver = await newDriver(request)
  const route = await sentTo(request, driver.name)
  await onThePhone(page, driver.login, errors)
  await summary(page).getByRole('button', { name: 'Start route' }).click()
  await card(page, 'Stop A').getByRole('button', { name: 'Done' }).click()
  await expect(summary(page).getByRole('button', { name: 'Finish route' })).toHaveCount(0)
  await card(page, 'Stop B').getByRole('button', { name: 'Skip' }).click()
  await summary(page).getByRole('button', { name: 'Finish route' }).click()
  await expect.poll(async () => (await getRoute(request, route.id)).status).toBe('completed')
  await expect(summary(page)).toContainText('Completed')
})

test('UC-47.5 without a connection reports are kept on the phone and sent later', async ({ page, request, errors, context }) => {
  const driver = await newDriver(request)
  const route = await sentTo(request, driver.name)
  await onThePhone(page, driver.login, errors)
  await context.setOffline(true)
  await card(page, 'Stop A').getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('status')).toContainText('1 report is kept on the phone')
  await expect(summary(page)).toContainText('1 of 2 destinations reported')
  await expect(page.getByRole('button', { name: 'Log out' })).toBeDisabled()
  expect((await getRoute(request, route.id)).destinations[1].visitStatus).toBe('pending')
  await context.setOffline(false)
  await expect.poll(async () => (await getRoute(request, route.id)).destinations[1].visitStatus, { timeout: 20_000 }).toBe('done')
  await expect(page.getByRole('status')).toHaveCount(0)
  errors.length = 0
})

test('UC-47.6 a report the office no longer accepts is said, not retried', async ({ page, request, errors }) => {
  const driver = await newDriver(request)
  const route = await sentTo(request, driver.name)
  await onThePhone(page, driver.login, errors)
  await expect(card(page, 'Stop A')).toBeVisible()
  expect((await request.delete(`/api/v1/routes/${route.id}/dispatch`)).ok()).toBe(true)
  await card(page, 'Stop A').getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('alert')).toContainText('Not accepted: Route not found.')
  await expect(page.getByRole('status')).toHaveCount(0)
  errors.length = 0
})

test('UC-47.7 a started route sends the position of the phone', async ({ page, request, errors, context }) => {
  const driver = await newDriver(request)
  const route = await sentTo(request, driver.name, { date: today() })
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 29.77, longitude: -95.37 })
  await onThePhone(page, driver.login, errors)
  await summary(page).getByRole('button', { name: 'Start route' }).click()
  await expect(summary(page)).toContainText('Sharing your location')
  // Positions go in batches; pausing sends what has gathered.
  await summary(page).getByRole('button', { name: 'Pause' }).click()
  await expect
    .poll(async () => ((await (await request.get(`/api/v1/routes/${route.id}/tracking`)).json()) as { points: { lat: number }[] }).points.map((p) => p.lat))
    .toContain(29.77)
})

/**
 * The built application behind a door that can be shut: then the phone reaches nothing at
 * all, the page's own files included.
 */
async function door() {
  let delay = 0
  const server = createServer((request, response) => void setTimeout(() => {
    const out = forward(new URL(request.url!, API), { method: request.method, headers: request.headers }, (answer) => {
      response.writeHead(answer.statusCode!, answer.headers)
      answer.pipe(response)
    })
    out.on('error', () => response.destroy())
    request.pipe(out)
  }, delay))
  let port = 0
  const open = () =>
    new Promise<void>((done) =>
      server.listen(port, '127.0.0.1', () => {
        port = (server.address() as AddressInfo).port
        done()
      }),
    )
  const shut = () =>
    new Promise<void>((done) => {
      server.close(() => done())
      server.closeAllConnections()
    })
  await open()
  return { url: `http://127.0.0.1:${port}`, open, shut, slow: (ms: number) => (delay = ms) }
}

/** A phone of its own on the built page, logged in and with the page kept for offline. */
async function builtPhone(browser: Browser, url: string, login: string) {
  const context = await browser.newContext({ viewport: PHONE, storageState: { cookies: [], origins: [] } })
  const page = await context.newPage()
  const crashes: string[] = []
  page.on('pageerror', (e) => crashes.push(e.message))
  await page.goto(url)
  await logIn(page, login, 'driver pass')
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
  await expect.poll(() => page.evaluate(async () => !!(await (await caches.open('shell-v1')).match('/')))).toBe(true)
  return { page, context, crashes }
}

const onThePhoneStored = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('driver:')))

test('UC-47.8 without a connection the page opens again with the routes as last loaded', async ({ browser, request }) => {
  const driver = await newDriver(request)
  const route = await sentTo(request, driver.name)
  const server = await door()
  const { page, context, crashes } = await builtPhone(browser, server.url, driver.login)
  try {
    await expect(card(page, 'Stop A')).toBeVisible()
    // A signal too weak to wait for: the kept page comes long before the answer would.
    server.slow(20_000)
    await page.reload({ timeout: 12_000 })
    await expect(card(page, 'Stop A')).toBeVisible()
    server.slow(0)
    await server.shut()
    await page.reload()
    await expect(page.getByRole('heading', { name: driver.name })).toBeVisible()
    await expect(page.getByRole('status')).toContainText('No connection. Routes as of')
    await card(page, 'Stop A').getByRole('button', { name: 'Done' }).click()
    await expect(page.getByRole('status')).toContainText('1 report is kept on the phone')
    // The report is still there after another opening.
    await page.reload()
    await expect(summary(page)).toContainText('1 of 2 destinations reported')
    await server.open()
    await expect.poll(async () => (await getRoute(request, route.id)).destinations[1].visitStatus, { timeout: 20_000 }).toBe('done')
    await expect(page.getByRole('status')).toHaveCount(0)
    expect(crashes).toEqual([])
  } finally {
    await context.close()
    await server.shut()
  }
})

test('UC-47.9 logging out or an ended session leaves no routes on the phone', async ({ browser, request }) => {
  const driver = await newDriver(request)
  await sentTo(request, driver.name)
  const server = await door()
  const { page, context, crashes } = await builtPhone(browser, server.url, driver.login)
  try {
    await expect.poll(() => onThePhoneStored(page)).toEqual(['driver:account', 'driver:day'])
    await page.getByRole('button', { name: 'Log out' }).click()
    await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible()
    expect(await onThePhoneStored(page)).toEqual([])

    await logIn(page, driver.login, 'driver pass')
    await expect(card(page, 'Stop A')).toBeVisible()
    // A new password given by the office ends the sessions.
    const changed = await request.put(`/api/v1/users/${driver.login}`, { data: { role: 'driver', driver: driver.name, password: 'another pass' } })
    expect(changed.status()).toBe(204)
    await page.reload()
    await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible()
    expect(await onThePhoneStored(page)).toEqual([])
    expect(crashes).toEqual([])
  } finally {
    await context.close()
    await server.shut()
  }
})

// UC-50: photos and signatures.

const photograph = async (phone: Page, alias: string) => {
  const png = await phone.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 3000
    canvas.height = 2000
    canvas.getContext('2d')!.fillRect(100, 100, 900, 900)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await card(phone, alias).locator('input[type=file]').setInputFiles({ name: 'door.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
}

const sign = async (phone: Page, alias: string, who: string) => {
  await card(phone, alias).getByRole('button', { name: 'Signature' }).click()
  const pad = phone.getByRole('group', { name: 'Signature' })
  const save = pad.getByRole('button', { name: 'Save' })
  await pad.getByLabel('Received by').fill(who)
  await expect(save).toBeDisabled()
  await pad.getByLabel('Sign here').scrollIntoViewIfNeeded()
  const box = (await pad.getByLabel('Sign here').boundingBox())!
  await phone.mouse.move(box.x + 20, box.y + 40)
  await phone.mouse.down()
  await phone.mouse.move(box.x + 150, box.y + 100, { steps: 5 })
  await phone.mouse.up()
  await pad.getByLabel('Received by').fill('')
  await expect(save).toBeDisabled()
  await pad.getByLabel('Received by').fill(who)
  await save.click()
}

const taken = (phone: Page, alias: string) => card(phone, alias).getByRole('list', { name: 'Proof of delivery' }).getByRole('listitem')
const proofsOf = (request: APIRequestContext, id: string) => async () => (await getRoute(request, id)).destinations[1].proofs

/** A route sent to a new driver, and their phone on the built page. */
async function delivering(browser: Browser, request: APIRequestContext, url = API) {
  const driver = await newDriver(request)
  const route = await sentTo(request, driver.name)
  return { route, ...(await builtPhone(browser, url, driver.login)) }
}

test('UC-50.1 a photo is made smaller, sent, and seen by the office', async ({ page, request, browser }) => {
  const { route, page: phone, context } = await delivering(browser, request)
  try {
    await photograph(phone, 'Stop A')
    await expect(taken(phone, 'Stop A')).toContainText('Sent')
    await openEditor(page, route)
    const panel = await openStop(page, 'Stop A')
    const picture = panel.getByRole('img', { name: 'Photo' })
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1280, 853])
  } finally {
    await context.close()
  }
})

test('UC-50.2 a signature needs a stroke and a name, and a new one replaces the old', async ({ request, browser }) => {
  const { route, page: phone, context } = await delivering(browser, request)
  try {
    await sign(phone, 'Stop A', 'Ann Lee')
    await expect(taken(phone, 'Stop A')).toContainText('Signed by Ann Lee')
    await expect.poll(proofsOf(request, route.id)).toMatchObject([{ kind: 'signature', by: 'Ann Lee' }])
    await sign(phone, 'Stop A', 'Bob Ray')
    await expect(taken(phone, 'Stop A')).toHaveCount(1)
    await expect.poll(proofsOf(request, route.id)).toMatchObject([{ kind: 'signature', by: 'Bob Ray' }])
  } finally {
    await context.close()
  }
})

test('UC-50.3 without a connection photos and signatures wait on the phone', async ({ request, browser }) => {
  const server = await door()
  const { route, page: phone, context, crashes } = await delivering(browser, request, server.url)
  try {
    await expect(card(phone, 'Stop A')).toBeVisible()
    await server.shut()
    await photograph(phone, 'Stop A')
    await sign(phone, 'Stop A', 'Ann Lee')
    await expect(phone.getByRole('status')).toContainText('2 reports are kept on the phone')
    // They are still there, pictures and all, after the page is opened again.
    await phone.reload()
    await expect(taken(phone, 'Stop A')).toHaveText([/Photo\s*Waiting to be sent/, /Signed by Ann Lee\s*Waiting to be sent/])
    for (const image of await taken(phone, 'Stop A').getByRole('img').all()) {
      await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    }
    expect(await proofsOf(request, route.id)()).toEqual([])
    await server.open()
    await expect.poll(proofsOf(request, route.id), { timeout: 20_000 }).toHaveLength(2)
    await expect(taken(phone, 'Stop A').getByText('Sent')).toHaveCount(2)
    // Nothing is left behind on the phone.
    await expect.poll(() => phone.evaluate(() => new Promise<number>((done) => {
      const opening = indexedDB.open('driver')
      opening.onsuccess = () => {
        const count = opening.result.transaction('pictures').objectStore('pictures').count()
        count.onsuccess = () => done(count.result)
      }
    }))).toBe(0)
    expect(crashes).toEqual([])
  } finally {
    await context.close()
    await server.shut()
  }
})

test('UC-50.4 the office removes a proof after a confirmation, and the history says so', async ({ page, request, browser }) => {
  const { route, page: phone, context } = await delivering(browser, request)
  try {
    await sign(phone, 'Stop A', 'Ann Lee')
    await expect.poll(proofsOf(request, route.id)).toHaveLength(1)
  } finally {
    await context.close()
  }
  await openEditor(page, route)
  const panel = await openStop(page, 'Stop A')
  await panel.getByRole('button', { name: 'Delete Signed by Ann Lee' }).click()
  await dialog(page, 'Delete Proof').getByRole('button', { name: 'Delete' }).click()
  await expect(panel.getByRole('list', { name: 'Proof of delivery' })).toHaveCount(0)
  await expect.poll(proofsOf(request, route.id)).toEqual([])
  const events = (await (await request.get(`/api/v1/routes/${route.id}/events`)).json()) as { text: string }[]
  expect(events.slice(0, 2).map((e) => e.text)).toEqual(['Proof removed from “Stop A”', '“Stop A” signed by Ann Lee'])
})

test('UC-50.5 a destination with a proof stays on the route, and a public link does not show it', async ({ page, request, browser }) => {
  const { route, page: phone, context } = await delivering(browser, request)
  try {
    await photograph(phone, 'Stop A')
    await expect.poll(proofsOf(request, route.id)).toHaveLength(1)
  } finally {
    await context.close()
  }
  await openEditor(page, route)
  await stopRow(page, 'Stop A').click({ button: 'right' })
  const remove = page.getByRole('menu').getByRole('button', { name: 'Delete Destination' })
  await expect(remove).toBeDisabled()
  await expect(remove).toHaveAttribute('title', 'Remove the photos and the signature of the destination first')

  const shared = (await (await request.post(`/api/v1/routes/${route.id}/share`)).json()) as { share: string }
  const stranger = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  try {
    const seen = (await (await stranger.request.get(`${API}/api/v1/shared/${shared.share}`)).json()) as Route
    expect(seen.destinations.map((d) => d.proofs)).toEqual([[], [], []])
    const [{ id }] = await proofsOf(request, route.id)()
    expect((await stranger.request.get(`${API}/api/v1/routes/${route.id}/proofs/${id}`)).status()).toBe(401)
  } finally {
    await stranger.close()
  }
})
