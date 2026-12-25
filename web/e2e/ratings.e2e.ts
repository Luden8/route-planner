// UC-69: what a customer says of a delivery, and the dashboard where the office reads it by driver.
import { readFile } from 'node:fs/promises'
import type { APIRequestContext, Page } from '@playwright/test'
import { backdoor, dialog, expect, makeRoute, newTag, test, today, visit } from './fixtures'

const SURVEY = { question: '', logoUrl: '', color: '' }
const PAGE = {
  logoUrl: '', baseUrl: '', hideDriverName: false, phone: '', hideAddress: false, etaPadding: 0, expireHours: 0, hideAddressHours: 0, driverWithin: 0,
  etaSource: 'planned', orderTitle: '', orderFields: [], gallery: 'off', showNotes: false,
}
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

// What the team chose is one for everybody: each test puts back what it changed.
test.afterEach(async ({ request }) => {
  await request.put('/api/v1/directory/survey', { data: SURVEY })
  await request.put('/api/v1/directory/tracking-page', { data: PAGE })
  await request.put('/api/v1/directory/notifications', { data: { from: 480, to: 1200, templates: [] } })
})

/** A route of two stops with an order each, driven by a driver of this test alone, with Stop A delivered. */
async function delivered(request: APIRequestContext, over: { visit?: boolean } = {}) {
  const tag = newTag()
  const driver = `${tag}driver`
  expect((await request.post('/api/v1/directory/drivers', { data: { name: driver } })).status()).toBe(201)
  const route = await makeRoute(request, { stops: 2, name: `${tag}route`, driver, vehicle: 'Vehicle 0002' })
  const b = backdoor(request, route)
  await b.stop('Stop A', { trackingNumber: `${tag}A`, customerName: 'Jo Smith', phone: '+1 555 0100' })
  await b.stop('Stop B', { trackingNumber: `${tag}B`, customerName: 'Bo Other' })
  await b.dispatch()
  await b.status('started')
  if (over.visit !== false) await b.visit('Stop A', 'done', { arrivedAt: 600 })
  return { route, b, driver, a: `${tag}A`, other: `${tag}B` }
}

const rate = (page: Page, number: string) => visit(page, `/#/rate/${encodeURIComponent(number)}`)
const choose = (page: Page, label: string) => page.getByRole('radio', { name: label, exact: true })
const send = (page: Page) => page.getByRole('button', { name: /^Send/ })
const ratings = async (request: APIRequestContext) => (await (await request.get(`/api/v1/ratings?from=${today()}&to=${today()}`)).json()) as { driver: string; score: number; comment: string; number: string }[]
const board = async (page: Page, driver?: string) => {
  await visit(page, '/#/ratings')
  if (driver) await page.getByLabel('User', { exact: true }).selectOption(driver)
}

test('UC-69.1 the survey needs no login, and says that a delivery is rated once it is delivered', async ({ browser, request }) => {
  const { a } = await delivered(request, { visit: false })
  const guest = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  try {
    const page = await guest.newPage()
    await rate(page, a)
    await expect(page.getByRole('heading', { level: 1, name: 'Rate your delivery' })).toBeVisible()
    await expect(page.getByText(`You can rate the delivery of order ${a} once it is delivered.`)).toBeVisible()
    await expect(page.getByRole('radio')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Log in' })).toHaveCount(0)
    await rate(page, 'NOPE-0000')
    await expect(page.getByRole('alert')).toHaveText('No order has that tracking number.')
  } finally {
    await guest.close()
  }
})

test('UC-69.2 a delivered order is rated with one of five answers and a comment that may stay empty', async ({ page, request }) => {
  const { a, driver } = await delivered(request)
  await rate(page, a)
  await expect(page.getByText('How satisfied are you with the delivery?')).toBeVisible()
  await expect(page.getByRole('radio')).toHaveCount(5)
  await expect(page.getByRole('radio').evaluateAll((all) => all.map((r) => r.closest('label')?.textContent?.trim()))).resolves.toEqual([
    'Very Satisfied', 'Satisfied', 'Neutral', 'Dissatisfied', 'Very Dissatisfied',
  ])
  await expect(send(page)).toBeDisabled()
  await choose(page, 'Satisfied').check()
  await page.getByLabel('Comments').fill('Left at the door, thanks')
  await send(page).click()
  await expect(page.getByRole('status')).toHaveText('Thank you for your feedback.')
  expect((await ratings(request)).filter((r) => r.driver === driver)).toMatchObject([{ score: 4, comment: 'Left at the door, thanks', number: a }])
})

test('UC-69.3 a customer who rates again takes the place of what they said, and sees what they said before', async ({ page, request }) => {
  const { a, driver } = await delivered(request)
  await rate(page, a)
  await choose(page, 'Dissatisfied').check()
  await send(page).click()
  await expect(page.getByRole('status')).toBeVisible()

  await rate(page, a)
  await expect(choose(page, 'Dissatisfied')).toBeChecked()
  await choose(page, 'Very Satisfied').check()
  await page.getByLabel('Comments').fill('  Sorted out, thanks  ')
  await page.getByRole('button', { name: 'Send Again' }).click()
  await expect(page.getByRole('status')).toBeVisible()
  expect((await ratings(request)).filter((r) => r.driver === driver)).toMatchObject([{ score: 5, comment: 'Sorted out, thanks' }])
})

test('UC-69.4 the tracking page leads to the survey once the order is done, and not before', async ({ page, request }) => {
  const { a, other } = await delivered(request)
  await visit(page, `/#/track/${encodeURIComponent(other)}`)
  await expect(page.getByLabel('Status', { exact: true })).toHaveText('On Its Way')
  await expect(page.getByRole('link', { name: 'Rate your delivery' })).toHaveCount(0)
  await visit(page, `/#/track/${encodeURIComponent(a)}`)
  await expect(page.getByLabel('Status', { exact: true })).toHaveText('Done')
  await page.getByRole('link', { name: 'Rate your delivery' }).click()
  await expect(page).toHaveURL(new RegExp(`#/rate/${encodeURIComponent(a)}`))
  await expect(page.getByRole('radio')).toHaveCount(5)
})

test('UC-69.5 the dashboard gives the average, how many gave each answer and the ratings of each driver', async ({ page, request }) => {
  const { a, driver, route } = await delivered(request)
  await request.put(`/api/v1/routes/${route.id}/stops/${route.destinations[2].id}/visit`, { data: { status: 'done', arrivedAt: 700 } })
  const put = (number: string, score: number, comment: string) => request.put(`/api/v1/track/${encodeURIComponent(number)}/survey`, { data: { score, comment } })
  const tag = a.slice(0, -1)
  expect((await put(a, 5, 'Fast')).ok()).toBe(true)
  expect((await put(`${tag}B`, 2, 'Late')).ok()).toBe(true)

  await visit(page, '/#/routes')
  await page.getByRole('link', { name: 'Ratings' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Driver Rating Dashboard' })).toBeVisible()
  await page.getByLabel('User', { exact: true }).selectOption(driver)
  await expect(page.getByLabel('Average', { exact: true })).toContainText('3.5')
  await expect(page.getByLabel('Count', { exact: true })).toHaveText('2 ratings')
  const distribution = page.getByRole('list', { name: 'Rating distribution' }).getByRole('listitem')
  await expect(distribution).toHaveText([/Very Satisfied.*1/, /Satisfied.*0/, /Neutral.*0/, /Dissatisfied.*1/, /Very Dissatisfied.*0/])
  const byUser = page.getByRole('table', { name: 'Driver ratings' }).getByRole('row').nth(1)
  await expect(byUser).toContainText(driver)
  await expect(byUser).toContainText('3.5')
  const rows = page.getByRole('table', { name: 'Customer ratings' }).getByRole('row').filter({ has: page.getByRole('cell') })
  await expect(rows).toHaveCount(2)
  await expect(rows.filter({ hasText: 'Stop A' })).toContainText('Very Satisfied (5)')
  await expect(rows.filter({ hasText: 'Stop A' })).toContainText('Jo Smith')
  await expect(rows.filter({ hasText: 'Stop A' })).toContainText('Fast')
  await expect(rows.filter({ hasText: 'Stop B' })).toContainText('Dissatisfied (2)')
  await expect(rows.first().getByRole('link', { name: route.name })).toHaveAttribute('href', new RegExp(`#/routes/${route.id}$`))
})

test('UC-69.6 the ratings are narrowed by days, user and answer, and downloaded', async ({ page, request }) => {
  const { a, driver } = await delivered(request)
  await request.put(`/api/v1/track/${encodeURIComponent(a)}/survey`, { data: { score: 3, comment: 'Fine' } })
  await board(page, driver)
  const count = page.getByLabel('Count', { exact: true })
  await expect(count).toHaveText('1 rating')
  await page.getByLabel('Rating', { exact: true }).selectOption('5')
  await expect(count).toHaveText('0 ratings')
  await expect(page.getByRole('table', { name: 'Customer ratings' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Download' })).toBeDisabled()
  await page.getByLabel('Rating', { exact: true }).selectOption('3')
  await expect(count).toHaveText('1 rating')

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^ratings-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2}\.csv$/)
  const text = (await readFile((await file.path())!, 'utf8')).replace(/^\uFEFF/, '').replaceAll('"', '')
  expect(text.split(/\r?\n/)[0]).toBe('Time,Driver,Route,Date,Stop,Customer,Tracking Number,Rating,Score,Comment')
  expect(text).toContain(`${driver},`)
  expect(text).toContain('Neutral,3,Fine')

  await page.getByLabel('From', { exact: true }).fill('2020-01-02')
  await page.getByLabel('To', { exact: true }).fill('2020-01-01')
  await expect(page.getByRole('alert')).toHaveText('The last day is before the first')
  await page.getByLabel('From', { exact: true }).fill('2020-01-01')
  await expect(page.getByLabel('Count', { exact: true })).toHaveText('0 ratings')
  await expect(page.getByText('No customer has rated a delivery of the routes of these days.')).toBeVisible()
})

test('UC-69.7 the survey settings change the question, the logo and the color of the page', async ({ page, request, browser }) => {
  const { a } = await delivered(request)
  await visit(page, '/#/ratings')
  await page.getByRole('button', { name: 'Survey Settings' }).click()
  const settings = dialog(page, 'Survey Settings')
  await settings.getByLabel('Logo Image URL').fill('ftp://x.test/logo.png')
  await expect(settings.getByRole('alert')).toContainText('begins with http:// or https://')
  await expect(settings.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  await settings.getByLabel('Logo Image URL').fill('https://logo.example.test/logo.png')
  await settings.getByLabel('Survey Question').fill('Did the parcel arrive well?')
  await settings.getByLabel('Logo Background Color').fill('#fde68a')
  await settings.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(settings).toHaveCount(0)
  const saved = async () => (await (await request.get('/api/v1/directory')).json()).survey
  await expect.poll(saved).toEqual({ question: 'Did the parcel arrive well?', logoUrl: 'https://logo.example.test/logo.png', color: '#fde68a' })

  const guest = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  try {
    await guest.route('https://logo.example.test/**', (route) => route.fulfill({ contentType: 'image/png', body: PIXEL }))
    const seen = await guest.newPage()
    await rate(seen, a)
    await expect(seen.getByText('Did the parcel arrive well?')).toBeVisible()
    await expect(seen.getByRole('img', { name: 'Logo' })).toHaveAttribute('src', 'https://logo.example.test/logo.png')
    await expect(seen.locator('main')).toHaveCSS('background-color', 'rgb(253, 230, 138)')
  } finally {
    await guest.close()
  }
})

test('UC-69.8 the address of the pages and the links of a message: the rating link goes out with the message', async ({ page, request }) => {
  await visit(page, '/#/notifications')
  await page.getByRole('tab', { name: 'Tracking Page', exact: true }).click()
  await page.getByLabel('Address of the Pages for Customers').fill('track.example.com')
  await expect(page.getByRole('alert')).toContainText('begins with http:// or https://')
  await expect(page.getByRole('button', { name: 'Save Tracking Page' })).toBeDisabled()
  await page.getByLabel('Address of the Pages for Customers').fill('https://track.example.com/')
  await page.getByRole('button', { name: 'Save Tracking Page' }).click()
  await expect(page.getByRole('button', { name: 'Save Tracking Page' })).toBeDisabled()
  expect((await (await request.get('/api/v1/directory')).json()).trackingPage.baseUrl).toBe('https://track.example.com')

  await page.getByRole('tab', { name: 'Notifications', exact: true }).click()
  await page.getByRole('button', { name: 'Add Notification' }).click()
  const add = dialog(page, 'Add Notification')
  const offered = await add.getByRole('combobox', { name: 'Insert Variable' }).locator('option').evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))
  expect(offered).toEqual(expect.arrayContaining(['tracking_link', 'driver_rating_short_link']))
  await add.getByRole('combobox', { name: 'Insert Variable' }).selectOption('driver_rating_short_link')
  await expect(add.getByRole('textbox', { name: 'Message' })).toHaveValue('{{driver_rating_short_link}}')
  await add.getByRole('textbox', { name: 'Message' }).fill('Rate us: {{driver_rating_short_link}} Follow: {{tracking_link}}')
  await add.getByRole('button', { name: 'Create Notification' }).click()
  await expect(add).toHaveCount(0)
  await request.put('/api/v1/directory/notifications', {
    data: { from: 0, to: 1439, templates: [{ event: 'completed', channel: 'sms', subject: '', text: 'Rate us: {{driver_rating_short_link}} Follow: {{tracking_link}}', enabled: true }] },
  })

  const { a, b, route } = await delivered(request, { visit: false })
  await b.visit('Stop A', 'done', { arrivedAt: 600 })
  const written = (await (await request.get(`/api/v1/notifications?from=${today()}&to=${today()}`)).json()) as { routeId: string; text: string }[]
  expect(written.filter((n) => n.routeId === route.id).map((n) => n.text)).toEqual([
    `Rate us: https://track.example.com/#/rate/${encodeURIComponent(a)} Follow: https://track.example.com/#/track/${encodeURIComponent(a)}`,
  ])
})

test('UC-69.9 a comment is at most 1000 characters and a whitespace comment is not kept', async ({ page, request }) => {
  const { a, driver } = await delivered(request)
  await rate(page, a)
  await choose(page, 'Neutral').check()
  await page.getByLabel('Comments').fill('x'.repeat(1100))
  await expect(page.getByLabel('Comments')).toHaveValue('x'.repeat(1000))
  await page.getByLabel('Comments').fill('   ')
  await send(page).click()
  await expect(page.getByRole('status')).toBeVisible()
  expect((await ratings(request)).filter((r) => r.driver === driver)).toMatchObject([{ score: 3, comment: '' }])
  const tooLong = await request.put(`/api/v1/track/${encodeURIComponent(a)}/survey`, { data: { score: 3, comment: 'y'.repeat(1001) } })
  expect(tooLong.status()).toBe(400)
  const early = await request.put(`/api/v1/track/${encodeURIComponent(a.slice(0, -1))}B/survey`, { data: { score: 3, comment: '' } })
  expect(early.status()).toBe(409)
})
