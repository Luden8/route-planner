// UC-34: destinations from a file, and finding a point by its address.
import type { Page } from '@playwright/test'
import { allRoutes, backdoor, choose, dialog, expect, getRoute, inDays, makeRoute, newTag, openEditor, openList, rowMenu, stopsOf, test, type Route } from './fixtures'

const importer = (page: Page, title = 'Import Route') => dialog(page, title)
const upload = (page: Page, lines: string[], name = 'file.csv', title?: string) =>
  importer(page, title).locator('input[type=file]').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(lines.join('\n')) })
const line = (page: Page, number: number) =>
  page.getByRole('row').filter({ has: page.getByRole('checkbox', { name: `Import line ${number}`, exact: true }) })
const create = (page: Page) => importer(page).getByRole('button', { name: /^Create route with \d+ destinations$/ })

async function openImport(page: Page) {
  await openList(page)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
}

/** The route the dialog has just made, read once the editor is on it. */
async function made(page: Page, request: Parameters<typeof makeRoute>[0]): Promise<Route> {
  await expect(page).toHaveURL(/#\/routes\/r\d+$/)
  return getRoute(request, page.url().split('/').at(-1)!)
}

test('UC-34.1 a file becomes a route with its addresses found and its data kept', async ({ page, request }) => {
  const name = `${newTag()}file`
  await openImport(page)
  await upload(page, [
    'Name,Street,City,Window From,Window To,Service Time,Customer,Phone,Order ID,Weight,Notes,Type',
    'Ann,10 Known St,Houston,9am,11am,7,Ann Lee,+1 713 555 0100,A-1,20,Ring twice,Pickup',
    'Bob,20 Known St,Houston,,,,,,A-2,,,',
  ], `${name}.csv`)
  await expect(importer(page).getByRole('status')).toHaveText('2 lines: 2 to import')
  await expect(line(page, 2)).toContainText('10 Known St, Houston, TX')
  await expect(importer(page).getByLabel('Route Name')).toHaveValue(name)
  await importer(page).getByLabel('Start Date').fill(inDays(2))
  await importer(page).getByLabel('Start Time').fill('08:00')
  await create(page).click()
  const route = await made(page, request)
  expect(route).toMatchObject({ name, date: inDays(2), startMinutes: 480 })
  const ann = route.destinations.find((d) => d.alias === 'Ann')!
  expect(ann).toMatchObject({
    address: '10 Known St, Houston, TX', lng: -95.36, stopType: 'PICKUP', serviceSeconds: 420, customerName: 'Ann Lee',
    phone: '+1 713 555 0100', orderNo: 'A-1', weight: 20, timeWindows: [{ from: 540, to: 660 }],
  })
  expect(ann.notes.map((n) => n.text)).toEqual(['Ring twice'])
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
})

test('UC-34.2 approximate and unknown addresses are marked, corrected or left out', async ({ page, request }) => {
  await openImport(page)
  await upload(page, ['Name,Address', 'Near,5 Vague Rd', 'Lost,1 Nowhere Ln', 'Good,30 Known St'])
  const status = importer(page).getByRole('status')
  await expect(status).toHaveText('3 lines: 2 to import, 1 approximate — check them, 1 not found')
  await expect(line(page, 2)).toContainText('Approximate')
  await expect(line(page, 3).getByRole('checkbox')).toBeDisabled()
  const address = line(page, 3).getByRole('textbox', { name: 'Address of line 3' })
  await address.fill('40 Known St')
  await address.press('Enter')
  await expect(status).toHaveText('3 lines: 3 to import, 1 approximate — check them')
  await line(page, 2).getByRole('checkbox').uncheck()
  await create(page).click()
  const route = await made(page, request)
  expect(route.destinations.slice(1).map((d) => d.alias).sort()).toEqual(['Good', 'Lost'])
})

test('UC-34.3 one of several places is chosen for an address', async ({ page, request }) => {
  await openImport(page)
  await upload(page, ['Name,Address', 'Twin,12 Twin Ave'])
  await line(page, 2).getByRole('combobox', { name: 'Place for line 2' }).selectOption({ label: '12 Twin Ave, Pasadena, TX' })
  await create(page).click()
  const [, stop] = (await made(page, request)).destinations
  expect(stop).toMatchObject({ address: '12 Twin Ave, Pasadena, TX', lng: -95.21 })
})

test('UC-34.4 coordinates need no search, and the order of the file can be kept', async ({ page, request }) => {
  await openImport(page)
  // Far, near, middle: any optimization would reorder them.
  await upload(page, ['Name;Lat;Lng', 'Far;29.90;-95.36', 'Near;29.77;-95.36', 'Middle;29.83;-95.36'])
  await expect(line(page, 2)).toContainText('Coordinates from file')
  await importer(page).getByRole('checkbox', { name: /^Optimize the order/ }).uncheck()
  await create(page).click()
  const route = await made(page, request)
  expect(route.destinations.slice(1).map((d) => d.alias)).toEqual(['Far', 'Near', 'Middle'])
  expect(route.settings.autoOptimize).toBe(false)
})

test('UC-34.5 columns that are not recognized are chosen by hand', async ({ page, request }) => {
  await openImport(page)
  await upload(page, ['Who,Where', 'Cat,50 Known St'])
  await expect(importer(page).getByRole('status')).toContainText('0 to import')
  await expect(create(page)).toBeDisabled()
  await importer(page).getByLabel('Alias').selectOption({ label: 'Who' })
  await importer(page).getByLabel('Address', { exact: true }).selectOption({ label: 'Where' })
  await create(page).click()
  expect((await made(page, request)).destinations[1]).toMatchObject({ alias: 'Cat', address: '50 Known St, Houston, TX' })
})

test('UC-34.6 what cannot be read is named and left out', async ({ page }) => {
  await openImport(page)
  await upload(page, ['Name,Lat,Lng,Time Windows,Weight', 'Odd,29.8,-95.3,after lunch,heavy'])
  await expect(line(page, 2)).toContainText('Left out: time window, weight')
})

test('UC-34.7 more than 200 destinations are refused', async ({ page }) => {
  await openImport(page)
  await upload(page, ['Lat,Lng', ...Array.from({ length: 201 }, () => '29.8,-95.3')])
  await expect(importer(page).getByRole('alert')).toContainText('at most 200 destinations, and the file has 201')
  await expect(create(page)).toBeDisabled()
})

test('UC-34.8 destinations from a file are added to the open route', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await choose(page, 'Insert', 'Destinations from File')
  await upload(page, ['Name,Address', 'Dee,60 Known St', 'Eve,70 Known St'], 'more.csv', 'Import Destinations')
  await importer(page, 'Import Destinations').getByRole('button', { name: 'Add 2 destinations' }).click()
  await expect.poll(() => stopsOf(request, route.id)).toEqual(['Stop A', 'Dee', 'Eve'])
  await expect(importer(page, 'Import Destinations')).toHaveCount(0)
})

test('UC-34.9 a destination is inserted by searching for its address', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await choose(page, 'Insert', 'Destination by Address')
  const box = dialog(page, 'Insert Address')
  await box.getByLabel('Search address').fill('80 Known St')
  await box.getByLabel('Search address').press('Enter')
  await box.getByRole('list', { name: 'Found addresses' }).getByRole('button').click()
  await expect(box.getByLabel('Lat & Lng')).toHaveValue('29.850000, -95.360000')
  await box.getByRole('button', { name: 'Insert' }).click()
  await expect.poll(async () => (await getRoute(request, route.id)).destinations.at(-1)).toMatchObject({ address: '80 Known St, Houston, TX', lat: 29.85 })
})

test('UC-34.10 the search says when nothing is found or a result is only the street', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openList(page, route.name)
  await rowMenu(page, route.name, 'Insert Address')
  const box = dialog(page, 'Insert Address')
  const search = box.getByLabel('Search address')
  await search.fill('1 Nowhere Ln')
  await box.getByRole('button', { name: 'Find' }).click()
  await expect(box).toContainText('Nothing found.')
  await search.fill('5 Vague Rd')
  await box.getByRole('button', { name: 'Find' }).click()
  await expect(box.getByRole('list', { name: 'Found addresses' })).toContainText('approximate')
})

test('UC-34.11 without the address search the file still gives what has coordinates', async ({ page, errors }) => {
  await page.route('**/api/v1/geocode', (r) => r.fulfill({ status: 503, json: { error: 'Address search is not running' } }))
  await openImport(page)
  await upload(page, ['Name,Address,Lat,Lng', 'Pin,,29.8,-95.3', 'Word,90 Known St,,'])
  await expect(importer(page).getByRole('alert')).toHaveText('Address search is not running. Only lines with coordinates can be imported.')
  await expect(create(page)).toHaveText('Create route with 1 destinations')
  errors.length = 0
})

test('UC-34.12 the exported file of a route is imported again', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await backdoor(request, route).windows('Stop A', [600, 660])
  await openList(page, route.name)
  const [download] = await Promise.all([page.waitForEvent('download'), rowMenu(page, route.name, 'Export CSV')])
  const exported = await download.path()
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await importer(page).locator('input[type=file]').setInputFiles({ name: 'again.csv', mimeType: 'text/csv', buffer: (await import('node:fs')).readFileSync(exported) })
  await expect(importer(page).getByRole('status')).toHaveText('2 lines: 2 to import')
  const before = (await allRoutes(request)).length
  await create(page).click()
  const copy = await made(page, request)
  expect((await allRoutes(request)).length).toBe(before + 1)
  expect(copy.destinations.slice(1).map((d) => d.alias).sort()).toEqual(['Stop A', 'Stop B'])
  expect(copy.destinations.find((d) => d.alias === 'Stop A')!.timeWindows).toEqual([{ from: 600, to: 660 }])
})

test('UC-34.14 a window of a later day is read from the file', async ({ page, request }) => {
  const name = `${newTag()}days`
  await openImport(page)
  await upload(page, ['Name,Lat,Lng,Window From,Window To', 'Ann,29.80,-95.36,Day 1 9am,12pm', 'Bob,29.81,-95.36,5pm,Day 1 8am'], `${name}.csv`)
  await expect(importer(page).getByRole('status')).toHaveText('2 lines: 2 to import')
  await create(page).click()
  const route = await made(page, request)
  expect(route.destinations.find((d) => d.alias === 'Ann')!.timeWindows).toEqual([{ from: 1440 + 540, to: 1440 + 720 }])
  expect(route.destinations.find((d) => d.alias === 'Bob')!.timeWindows).toEqual([{ from: 1020, to: 1440 + 480 }])
})

test('UC-34.13 what the search did not answer about is asked again', async ({ page, request }) => {
  // The first time the search answers about the first address only.
  await page.route('**/api/v1/geocode', (route) => route.fulfill({
    json: { results: [[{ label: '50 Known St, Houston, TX', lat: 29.82, lng: -95.36, exact: true }], []], failed: [1] },
  }), { times: 1 })
  await openImport(page)
  await upload(page, ['Name,Address', 'Quick,50 Known St', 'Slow,60 Known St'])
  const status = importer(page).getByRole('status')
  await expect(status).toHaveText('2 lines: 1 to import, 1 not searched')
  await expect(line(page, 3)).toContainText('Search failed')
  await importer(page).getByRole('button', { name: 'Search again' }).click()
  await expect(status).toHaveText('2 lines: 2 to import')
  await expect(importer(page).getByRole('button', { name: 'Search again' })).toHaveCount(0)
  await create(page).click()
  const route = await made(page, request)
  expect(route.destinations.slice(1).map((d) => d.alias).sort()).toEqual(['Quick', 'Slow'])
})
