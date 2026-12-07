// UC-38, UC-39, UC-40: sharing and manifests, breaks, repeats and dynamic insert, merging and comparing.
import type { Page } from '@playwright/test'
import { allRoutes, backdoor, choose, confirm, dialog, expect, getRoute, getSchedule, inDays, makeRoute, newTag, openEditor, openList, rowMenu, stopsOf, test, today, visit, type Route } from './fixtures'

async function pair(request: Parameters<typeof makeRoute>[0], stops = 2) {
  const tag = newTag()
  const routes: Route[] = []
  for (const n of [1, 2]) routes.push(await makeRoute(request, { name: `${tag}${n}`, stops }))
  return { tag, routes }
}
const selectAll = async (page: Page, tag: string) => {
  await openList(page, tag)
  await page.getByRole('checkbox', { name: 'Select all' }).check()
}
const share = (page: Page) => dialog(page, 'Share Route')

test('UC-38.1 a public link shows the route without anything to change', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await openList(page, route.name)
  await rowMenu(page, route.name, 'Share')
  await share(page).getByRole('button', { name: 'Create Link' }).click()
  const url = await share(page).getByLabel('Public link, view only').inputValue()
  expect(url).toContain('#/shared/')
  await backdoor(request, route).stop('Stop A', { phone: '+1 713 555 0100', revenue: 900 })
  const sent = await (await request.get(`/api/v1/shared/${url.split('/').at(-1)}`)).text()
  expect(sent).not.toContain('555 0100')
  expect(sent).not.toContain('900')
  await visit(page, url)
  await expect(page.getByRole('heading', { level: 1, name: route.name })).toBeVisible()
  await expect(page.getByText('View only')).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveCount(3)
  await expect(page.locator('.maplibregl-marker')).toHaveCount(3)
  await expect(page.getByRole('button', { name: 'Dispatch' })).toHaveCount(0)
})

test('UC-38.2 a removed link stops working', async ({ page, request, errors }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await choose(page, 'File', 'Share')
  await share(page).getByRole('button', { name: 'Create Link' }).click()
  const url = await share(page).getByLabel('Public link, view only').inputValue()
  await share(page).getByRole('button', { name: 'Remove Link' }).click()
  await expect(share(page).getByRole('button', { name: 'Create Link' })).toBeVisible()
  await expect.poll(async () => (await getRoute(request, route.id)).share).toBeNull()
  await visit(page, url)
  await expect(page.getByRole('alert')).toHaveText('This link does not work: Route not found.')
  errors.length = 0
})

test('UC-38.3 the manifest lists the destinations with a place to sign and is printed', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2, driver: 'Driver 0002' })
  await backdoor(request, route).note('Stop A', 'gate closed')
  await page.addInitScript(() => {
    window.print = () => document.body.setAttribute('data-printed', '')
  })
  await openList(page, route.name)
  await rowMenu(page, route.name, 'View Manifest')
  const sheet = page.getByRole('region', { name: route.name })
  await expect(sheet).toContainText('Driver 0002')
  await expect(sheet.getByRole('row')).toHaveCount(4)
  await expect(sheet.getByRole('columnheader', { name: 'Signature' })).toBeVisible()
  await expect(sheet).toContainText('gate closed')
  await page.getByRole('button', { name: 'Print' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-printed', '')
})

test('UC-38.4 one manifest holds all the selected routes, and the editor opens one too', async ({ page, request }) => {
  const { tag, routes } = await pair(request)
  await selectAll(page, tag)
  await choose(page, 'Bulk Actions', 'View Manifest')
  for (const route of routes) await expect(page.getByRole('region', { name: route.name })).toBeVisible()
  await openEditor(page, routes[0])
  await choose(page, 'File', 'View Manifest')
  await expect(page.getByRole('region', { name: routes[0].name })).toBeVisible()
  await expect(page.getByRole('region', { name: routes[1].name })).toHaveCount(0)
})

const breaks = (page: Page) => dialog(page, 'Insert Breaks')

test('UC-39.1 a break delays everything after the destination where it is taken', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 3 })
  const before = await getSchedule(request, route.id)
  await openEditor(page, route)
  await choose(page, 'Insert', 'Break')
  await breaks(page).getByLabel('Break 1 not before').fill('09:00')
  await breaks(page).getByLabel('Break 1 minutes').fill('45')
  await confirm(page, 'Insert Breaks', 'Save')
  await expect.poll(async () => (await getSchedule(request, route.id)).durationMin).toBeCloseTo(before.durationMin + 45)
  const after = await getSchedule(request, route.id)
  expect(after.arrivals.at(-1)).toBe(before.arrivals.at(-1)! + 45)
  await expect(page.getByText(/Planned Duration/)).toBeVisible()
})

test('UC-39.2 up to three breaks are set and removed from the row menu', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openList(page, route.name)
  await rowMenu(page, route.name, 'Insert Breaks')
  for (let i = 0; i < 2; i++) await breaks(page).getByRole('button', { name: 'Add Break' }).click()
  await expect(breaks(page).getByRole('button', { name: 'Add Break' })).toHaveCount(0)
  await breaks(page).getByLabel('Break 3 not before').fill('08:00')
  await confirm(page, 'Insert Breaks', 'Save')
  // Kept in the order of their time.
  await expect.poll(async () => (await getRoute(request, route.id)).breaks.map((b) => b.from)).toEqual([480, 720, 900])
  await rowMenu(page, route.name, 'Insert Breaks')
  for (let i = 3; i > 0; i--) await breaks(page).getByRole('button', { name: `Remove break ${i}` }).click()
  await confirm(page, 'Insert Breaks', 'Save')
  await expect.poll(async () => (await getRoute(request, route.id)).breaks).toEqual([])
})

test('UC-39.3 a locked route takes no breaks', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await backdoor(request, route).lock()
  await openList(page, route.name)
  await page.getByRole('button', { name: `Actions for ${route.name}` }).click()
  await expect(page.getByRole('button', { name: 'Insert Breaks' })).toBeDisabled()
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Insert', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Break', exact: true })).toBeDisabled()
})

test('UC-39.4 a recurring schedule makes copies for the following weeks', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await backdoor(request, route).visit('Stop A', 'done')
  await openList(page, route.name)
  await rowMenu(page, route.name, 'Create Recurring Schedule')
  const box = dialog(page, 'Create Recurring Schedule')
  await box.getByLabel('Repeat').selectOption('7')
  await box.getByLabel('Number of copies').fill('2')
  await confirm(page, 'Create Recurring Schedule', 'Create')
  await expect(page.getByText('3 records found')).toBeVisible()
  const copies = (await allRoutes(request)).filter((r) => r.name === route.name && r.id !== route.id)
  expect(copies.map((r) => r.date).sort()).toEqual([inDays(7), inDays(14)])
  expect(copies.flatMap((r) => r.destinations.map((d) => d.visitStatus))).toEqual(Array(6).fill('pending'))
})

/** Picks a point by clicking the middle of the map. */
async function pickForDynamicInsert(page: Page) {
  await choose(page, 'Operations', 'Dynamic Insert')
  await page.locator('canvas').click({ position: { x: 300, y: 300 } })
  return dialog(page, 'Dynamic Insert')
}

test('UC-39.5 Dynamic Insert offers the cheapest routes of the day and inserts there', async ({ page, request }) => {
  // A day of its own, so that only these two routes compete.
  const date = inDays(60)
  const route = await makeRoute(request, { stops: 2, date })
  const other = await makeRoute(request, { stops: 2, date })
  await openEditor(page, route)
  const box = await pickForDynamicInsert(page)
  await expect(box.getByRole('radio')).toHaveCount(2)
  await expect(box.getByText(/^\+\d+ min, \+[\d.]+ km/).first()).toBeVisible()
  await box.getByLabel('Alias').fill('Rush Order')
  await box.getByRole('radio').first().check()
  await box.getByRole('button', { name: 'Insert' }).click()
  const taker = async () => {
    for (const r of [route, other]) if ((await stopsOf(request, r.id)).includes('Rush Order')) return r
  }
  await expect.poll(taker).toBeTruthy()
  // The editor is now on the route that took it, which may not be the one it was asked from.
  await expect(page).toHaveURL(new RegExp(`#/routes/${(await taker())!.id}$`))
  await expect(page.getByText('Rush Order').first()).toBeVisible()
})

test('UC-39.6 Dynamic Insert says when no route of the day can take the address', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1, date: inDays(61) })
  await backdoor(request, route).lock()
  await openEditor(page, route)
  const box = await pickForDynamicInsert(page)
  await expect(box).toContainText('No unlocked route')
  await expect(box.getByRole('button', { name: 'Insert' })).toBeDisabled()
})

test('UC-39.7 Refresh Directions asks the road server again', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2, date: today() })
  await openEditor(page, route)
  const asked = page.waitForResponse((r) => r.url().endsWith('/routes/bulk') && r.request().postDataJSON().action === 'refresh')
  await choose(page, 'Route', 'Refresh Directions')
  expect((await asked).ok()).toBe(true)
})

test('UC-40.1 merging moves the destinations into the kept route and removes the others', async ({ page, request }) => {
  const { tag, routes } = await pair(request)
  await selectAll(page, tag)
  await choose(page, 'Bulk Actions', 'Merge Selected Routes')
  const box = dialog(page, 'Merge Selected Routes')
  await box.getByLabel('Keep route').selectOption(routes[1].id)
  await confirm(page, 'Merge Selected Routes', 'Merge')
  await expect(page.getByText('1 records found')).toBeVisible()
  await expect.poll(async () => (await getRoute(request, routes[1].id)).destinations.length).toBe(5)
  expect((await request.get(`/api/v1/routes/${routes[0].id}`)).status()).toBe(404)
})

test('UC-40.2 routes with a lock or visit reports are not merged, and the dialog says why', async ({ page, request }) => {
  const { tag, routes } = await pair(request)
  await backdoor(request, routes[0]).visit('Stop A', 'done')
  await selectAll(page, tag)
  await choose(page, 'Bulk Actions', 'Merge Selected Routes')
  const box = dialog(page, 'Merge Selected Routes')
  await expect(box.getByRole('status')).toHaveText('Some destinations already have a visit status.')
  await expect(box.getByRole('button', { name: 'Merge' })).toBeDisabled()
  await backdoor(request, routes[0]).lock()
  await selectAll(page, tag)
  await choose(page, 'Bulk Actions', 'Merge Selected Routes')
  await expect(box.getByRole('status')).toHaveText('Route is locked.')
})

test('UC-40.3 selected routes are compared side by side', async ({ page, request }) => {
  const { tag, routes } = await pair(request)
  await selectAll(page, tag)
  await choose(page, 'Bulk Actions', 'Compare Selected Routes')
  const box = dialog(page, 'Compare Routes')
  for (const route of routes) await expect(box.getByRole('columnheader', { name: route.name })).toBeVisible()
  await expect(box.getByRole('row').filter({ hasText: 'Destinations Count' }).getByRole('cell')).toHaveText(['2', '2'])
  await box.getByRole('button', { name: 'Close' }).last().click()
  await expect(box).toHaveCount(0)
})

test('UC-40.4 merging and comparing need two routes', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openList(page, route.name)
  await page.getByRole('checkbox', { name: `Select ${route.name}` }).check()
  await page.getByRole('button', { name: 'Bulk Actions' }).click()
  for (const name of ['Merge Selected Routes', 'Compare Selected Routes']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeDisabled()
  }
})

test('UC-40.5 unlinking from optimization turns auto-optimization off', async ({ page, request }) => {
  const { tag, routes } = await pair(request)
  for (const route of routes) await backdoor(request, route).settings({ autoOptimize: true })
  await selectAll(page, tag)
  await choose(page, 'Bulk Actions', 'Unlink Routes from Optimization')
  await confirm(page, 'Unlink Routes from Optimization', 'Unlink')
  for (const route of routes) await expect.poll(async () => (await getRoute(request, route.id)).settings.autoOptimize).toBe(false)
})

test('UC-06.7 an address is inserted from the row menu by its coordinates', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openList(page, route.name)
  await rowMenu(page, route.name, 'Insert Address')
  const box = dialog(page, 'Insert Address')
  await expect(box.getByRole('button', { name: 'Insert' })).toBeDisabled()
  await box.getByLabel('Alias').fill('Dock')
  await box.getByLabel('Lat & Lng').fill('29.8, -95.4')
  await confirm(page, 'Insert Address', 'Insert')
  await expect.poll(() => stopsOf(request, route.id)).toEqual(['Stop A', 'Dock'])
})
