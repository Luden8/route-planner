// UC-63: the operations dashboard, how the routes of some days are doing.
import type { APIRequestContext, Page } from '@playwright/test'
import { backdoor, expect, inDays, makeRoute, newTag, test, today, visit, type Route } from './fixtures'

const PAST = inDays(-3)

/** A facility of this test alone, so that the figures are of its routes only. */
async function newFacility(request: APIRequestContext) {
  const name = `${newTag()}facility`
  expect((await request.post('/api/v1/directory/facilities', { data: { name } })).status()).toBe(201)
  return name
}

/** A route of four stops three days ago: A in its window, B failed, C late, D not visited. */
async function worked(request: APIRequestContext, facility: string, name?: string) {
  const route = await makeRoute(request, { stops: 4, date: PAST, facility, name, driver: 'Driver 0001', vehicle: 'Vehicle 0001' })
  const b = backdoor(request, route)
  await b.windows('Stop A', [540, 660])
  await b.windows('Stop C', [540, 660])
  await b.visit('Stop A', 'done', { arrivedAt: 600, departedAt: 610 })
  await b.visit('Stop B', 'failed')
  await b.visit('Stop C', 'done', { arrivedAt: 700, departedAt: 710 })
  return route
}

const open = async (page: Page, facility: string, day = PAST) => {
  await visit(page, '/#/operations')
  await expect(page.getByRole('heading', { level: 1, name: 'Operations Dashboard' })).toBeVisible()
  await page.getByLabel('From', { exact: true }).fill(day)
  await page.getByLabel('To', { exact: true }).fill(day)
  await page.getByRole('combobox', { name: 'Facility' }).selectOption(facility)
}
const card = (page: Page, title: string) => page.getByRole('region', { name: title, exact: true })

test('UC-63.1 the health trackers say how much is done, how many arrivals were in their window, and a score of them', async ({ page, request }) => {
  const facility = await newFacility(request)
  await worked(request, facility)
  await visit(page, '/#/routes')
  await page.getByRole('link', { name: 'Operations' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Operations Dashboard' })).toBeVisible()
  await page.getByLabel('From', { exact: true }).fill(PAST)
  await page.getByLabel('To', { exact: true }).fill(PAST)
  await page.getByRole('combobox', { name: 'Facility' }).selectOption(facility)

  await expect(card(page, 'Destinations')).toContainText('50%')
  await expect(card(page, 'Destinations')).toContainText('2 of 4 done of due')
  await expect(card(page, 'Destinations')).toContainText('Critical')
  await expect(card(page, 'Arrival Time Adherence')).toContainText('1 of 2 arrivals within their window')
  await expect(card(page, 'Continuous Sequence Adherence')).toContainText('100%')
  await expect(card(page, 'Continuous Sequence Adherence')).toContainText('Healthy')
  await expect(card(page, 'Performance Score')).toContainText('63%')
})

test('UC-63.2 a day with nothing due has no figures, and a last day before the first is refused', async ({ page, request }) => {
  const facility = await newFacility(request)
  await open(page, facility, inDays(30))
  await expect(card(page, 'Performance Score')).toContainText('–')
  await expect(card(page, 'Performance Score')).toContainText('No data')
  await expect(page.getByRole('region', { name: 'Organization Health' })).toContainText('Every route is healthy')
  await page.getByLabel('To', { exact: true }).fill(inDays(20))
  await expect(page.getByRole('alert')).toHaveText('The last day is before the first')
})

test('UC-63.3 routes are counted by status, and destinations by status or by customer', async ({ page, request }) => {
  const facility = await newFacility(request)
  const route = await worked(request, facility)
  await backdoor(request, route).stop('Stop A', { customerName: 'Acme' })
  const idle = await makeRoute(request, { stops: 2, date: PAST, facility })
  await open(page, facility)
  const status = card(page, 'Routes Status')
  await expect(status.getByRole('row', { name: /Started/ })).toContainText('1')
  await expect(status.getByRole('row', { name: /Started/ })).toContainText('50%')
  await expect(status.getByRole('row', { name: /Planned/ })).toContainText('1')
  const stops = card(page, 'Destinations by Status')
  await expect(stops.getByRole('row', { name: /Done/ })).toContainText('2')
  await expect(stops.getByRole('row', { name: /Failed/ })).toContainText('1')
  await expect(stops.getByRole('row', { name: /Pending/ })).toContainText('3') // one of the first route, two of the idle one
  await stops.getByRole('combobox', { name: 'Group by' }).selectOption('customer')
  await expect(stops.getByRole('heading', { name: 'Destinations by Customer' })).toBeVisible()
  await expect(stops.getByRole('row', { name: /Acme/ })).toContainText('1')
  expect(idle.id).toBeTruthy()
})

test('UC-63.4 Show Not Started brings the routes not begun into the figures', async ({ page, request }) => {
  const facility = await newFacility(request)
  await worked(request, facility)
  await makeRoute(request, { stops: 2, date: PAST, facility })
  await open(page, facility)
  await expect(card(page, 'Destinations')).toContainText('2 of 4 done of due')
  await page.getByRole('checkbox', { name: 'Show Not Started' }).check()
  await expect(card(page, 'Destinations')).toContainText('2 of 6 done of due')
  await expect(card(page, 'Destinations')).toContainText('33%')
})

test('UC-63.5 Organization Health lists the routes under 95%, the worst first, and each opens', async ({ page, request }) => {
  const facility = await newFacility(request)
  const weak = await worked(request, facility)
  const best = await makeRoute(request, { stops: 2, date: PAST, facility, driver: 'Driver 0002', vehicle: 'Vehicle 0001' })
  await backdoor(request, best).visit('Stop A', 'done')
  await backdoor(request, best).visit('Stop B', 'done')
  const worse = await makeRoute(request, { stops: 2, date: PAST, facility })
  await backdoor(request, worse).visit('Stop A', 'failed')
  await backdoor(request, worse).visit('Stop B', 'failed')
  await open(page, facility)
  const health = page.getByRole('region', { name: 'Organization Health' })
  const rows = health.getByRole('row')
  await expect(rows).toHaveCount(3) // the header and two routes
  await expect(rows.nth(1)).toContainText(worse.name)
  await expect(rows.nth(1)).toContainText('Unassigned')
  await expect(rows.nth(1)).toContainText('33%')
  await expect(rows.nth(1)).toContainText('Critical')
  await expect(rows.nth(2)).toContainText(weak.name)
  await expect(rows.nth(2)).toContainText('Driver 0001')
  await expect(health).not.toContainText(best.name)
  await health.getByRole('button', { name: weak.name }).click()
  await expect(page).toHaveURL(new RegExp(`#/routes/${weak.id}`))
})

test('UC-63.6 the Activity Feed has the important things first, and is filtered by priority and text', async ({ page, request }) => {
  const facility = await newFacility(request)
  const route = await worked(request, facility)
  await open(page, facility)
  const feed = page.getByRole('region', { name: 'Activity Feed' })
  const high = feed.getByRole('region', { name: 'High priority' })
  await expect(high).toContainText('“Stop B” marked Failed')
  await expect(high).toContainText('Late arrival at “Stop C”')
  await expect(high).toContainText(route.name)
  await expect(feed.getByRole('region', { name: 'Low priority' })).toContainText('“Stop A” marked Done')
  await expect(feed.getByRole('region', { name: 'Medium priority' })).toHaveCount(0)
  await feed.getByRole('combobox', { name: 'Priority' }).selectOption('high')
  await expect(feed.getByRole('region', { name: 'Low priority' })).toHaveCount(0)
  await feed.getByLabel('Filter events').fill('Failed')
  await expect(high.getByRole('listitem')).toHaveCount(1)
  await feed.getByLabel('Filter events').fill('nothing like it')
  await expect(feed).toContainText('Nothing has happened.')
  await feed.getByLabel('Filter events').fill('')
  await high.getByRole('button', { name: route.name }).first().click()
  await expect(page).toHaveURL(new RegExp(`#/routes/${route.id}`))
})

test('UC-63.7 a visit out of sequence shows in the sequence adherence and, high, in the feed', async ({ page, request, browser }) => {
  const facility = await newFacility(request)
  const name = `${newTag()}driver`
  expect((await request.post('/api/v1/directory/drivers', { data: { name } })).status()).toBe(201)
  expect((await request.put(`/api/v1/users/${name.toLowerCase()}`, { data: { role: 'driver', driver: name, password: 'driver pass' } })).status()).toBe(204)
  const route = await makeRoute(request, { stops: 3, date: today(), facility, driver: name, vehicle: 'Vehicle 0001' })
  await backdoor(request, route).dispatch()
  const phone = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const theirs = await phone.newPage()
  await visit(theirs, '/')
  await theirs.getByLabel('Login').fill(name.toLowerCase())
  await theirs.getByLabel('Password').fill('driver pass')
  await theirs.getByRole('button', { name: 'Log in' }).click()
  await expect(theirs.getByRole('heading', { level: 1, name })).toBeVisible()
  const stop = (route as Route).destinations.find((d) => d.alias === 'Stop C')!
  expect((await theirs.request.put(`/api/v1/driver/routes/${route.id}/stops/${stop.id}/visit`, { data: { status: 'done' } })).status()).toBe(200)
  await phone.close()

  await open(page, facility, today())
  await expect(card(page, 'Continuous Sequence Adherence')).toContainText('0%')
  await expect(card(page, 'Continuous Sequence Adherence')).toContainText('0 of 1 visits in their place')
  await expect(card(page, 'Continuous Sequence Adherence')).toContainText('Critical')
  await expect(page.getByRole('region', { name: 'High priority' })).toContainText('Out of sequence: Stop C was visited before Stop A')
})

test('UC-63.8 the figures are asked for again by themselves', async ({ page, request }) => {
  const facility = await newFacility(request)
  const route = await makeRoute(request, { stops: 2, date: PAST, facility })
  await backdoor(request, route).visit('Stop A', 'done')
  await open(page, facility)
  await expect(card(page, 'Destinations')).toContainText('1 of 2 done of due')
  await expect(page.getByRole('status')).toContainText('Updated')
  await backdoor(request, route).visit('Stop B', 'done')
  await expect(card(page, 'Destinations')).toContainText('2 of 2 done of due', { timeout: 20_000 })
})
