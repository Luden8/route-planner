// UC-35, UC-45 and UC-54.5–54.6 (sharing a file between drivers, also from several depots, pickups with their drop-offs): the lists routes are assigned to, and sharing a file between drivers.
import type { APIRequestContext, Page } from '@playwright/test'
import { allRoutes, backdoor, choose, dialog, expect, makeRoute, newTag, openEditor, openList, test, visit, type Route } from './fixtures'

const openTeam = async (page: Page) => {
  await visit(page, '/#/team')
  await expect(page.getByRole('heading', { level: 1, name: 'Team and Vehicles' })).toBeVisible()
}
const list = (page: Page, name: string) => page.getByRole('region', { name })
const directory = async (request: APIRequestContext) =>
  (await (await request.get('/api/v1/directory')).json()) as { drivers: string[]; vehicles: { name: string; cube: number; weight: number }[] }

/** A vehicle of this test alone, with a weight limit. */
async function vehicle(request: APIRequestContext, weight: number) {
  const name = `${newTag()}van`
  expect((await request.post('/api/v1/directory/vehicles', { data: { name, weight } })).status()).toBe(201)
  return name
}

test('UC-35.1 the page is reached from the list, and a new driver can be assigned', async ({ page, request }) => {
  const driver = `${newTag()}driver`
  await openList(page)
  await page.getByRole('link', { name: 'Team' }).click()
  await list(page, 'Drivers').getByLabel('New driver').fill(driver)
  await list(page, 'Drivers').getByRole('button', { name: 'Add driver' }).click()
  await expect(list(page, 'Drivers').getByRole('listitem').filter({ hasText: driver })).toBeVisible()
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await choose(page, 'Assign User', driver)
  await expect(page.getByRole('button', { name: driver })).toBeVisible()
})

test('UC-35.2 a name that an unfinished route uses stays, with the reason', async ({ page, request, errors }) => {
  const driver = `${newTag()}driver`
  await request.post('/api/v1/directory/drivers', { data: { name: driver } })
  const route = await makeRoute(request, { stops: 1, driver })
  await openTeam(page)
  const remove = list(page, 'Drivers').getByRole('button', { name: `Remove ${driver}` })
  await remove.click()
  await expect(page.getByRole('alert')).toContainText('Assigned to 1 unfinished routes')
  expect((await directory(request)).drivers).toContain(driver)
  errors.length = 0
  await backdoor(request, route).status('completed')
  await openTeam(page)
  await remove.click()
  await expect(remove).toHaveCount(0)
})

test('UC-35.3 the capacity of a vehicle is changed and Route Info follows', async ({ page, request }) => {
  const van = await vehicle(request, 0)
  await openTeam(page)
  const cube = page.getByLabel(`${van} Cube`)
  await expect(cube).toHaveValue('')
  await cube.fill('40')
  await cube.press('Enter')
  await expect.poll(async () => (await directory(request)).vehicles.find((v) => v.name === van)?.cube).toBe(40)
  const route = await makeRoute(request, { stops: 1, vehicle: van })
  await backdoor(request, route).stop('Stop A', { cube: 20 })
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Toggle route info' }).click()
  const row = page.getByRole('table', { name: 'Vehicle utilization' }).getByRole('row').filter({ hasText: 'Cube' })
  await expect(row.getByRole('cell')).toHaveText(['40', '20', '50%'])
})

test('UC-35.4 vehicles and other names are added and removed, but not twice', async ({ page, errors }) => {
  const name = `${newTag()}x`
  await openTeam(page)
  await page.getByLabel('New vehicle').fill(name)
  await page.getByRole('button', { name: 'Add vehicle' }).click()
  await expect(page.getByRole('rowheader', { name })).toBeVisible()
  await page.getByRole('button', { name: `Remove ${name}` }).click()
  await expect(page.getByRole('rowheader', { name })).toHaveCount(0)
  const crews = list(page, 'Crews')
  for (let i = 0; i < 2; i++) {
    await crews.getByLabel('New crew').fill(name)
    await crews.getByRole('button', { name: 'Add crew' }).click()
  }
  await expect(page.getByRole('alert')).toContainText('There is already one with that name')
  await expect(crews.getByRole('listitem').filter({ hasText: name })).toHaveCount(1)
  errors.length = 0
})

const importer = (page: Page) => dialog(page, 'Import Route')
const upload = (page: Page, lines: string[]) =>
  importer(page).locator('input[type=file]').setInputFiles({ name: 'day.csv', mimeType: 'text/csv', buffer: Buffer.from(lines.join('\n')) })
const FILE = ['Name,Lat,Lng,Weight', 'A,29.80,-95.36,10', 'B,29.81,-95.36,10', 'C,29.82,-95.36,10', 'D,29.83,-95.36,10']

/** The import dialog with a file, set to be split between the given vehicles. */
async function split(page: Page, lines: string[], ...vehicles: string[]) {
  await openList(page)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await upload(page, lines)
  await importer(page).getByRole('radio', { name: 'Split between drivers' }).check()
  const name = `${newTag()}plan`
  await importer(page).getByLabel('Plan Name').fill(name)
  for (const van of vehicles) await importer(page).getByRole('checkbox', { name: van }).check()
  return name
}
const planned = (page: Page) => importer(page).getByRole('region', { name: 'Plan' })
const made = async (request: APIRequestContext, name: string) => (await allRoutes(request)).filter((r) => r.name.startsWith(name))
const act = (page: Page, button: RegExp) => importer(page).getByRole('button', { name: button }).click()

test('UC-45.1 a file is shared between drivers, looked at, then made into routes', async ({ page, request }) => {
  const [one, two] = [await vehicle(request, 100), await vehicle(request, 100)]
  const name = await split(page, FILE, one, two)
  await importer(page).getByLabel(`Driver of ${one}`).selectOption('Driver 0001')
  await importer(page).getByLabel(`Driver of ${two}`).selectOption('Driver 0002')
  await act(page, /^Plan 4 destinations$/)
  await expect(planned(page).getByRole('row')).toHaveCount(3)
  await expect(planned(page).getByRole('row').nth(1)).toContainText('Driver 0001')
  await expect(planned(page).getByRole('row').nth(1)).toContainText('0 / 20 / 0')
  expect(await made(request, name)).toHaveLength(0)
  await act(page, /^Create 2 routes$/)
  await expect(importer(page)).toHaveCount(0)
  const routes = (await made(request, name)).sort((a: Route, b: Route) => a.name.localeCompare(b.name))
  expect(routes.map((r) => [r.name, r.driver, r.vehicle, r.destinations.length])).toEqual([
    [`${name} · Driver 0001`, 'Driver 0001', one, 3],
    [`${name} · Driver 0002`, 'Driver 0002', two, 3],
  ])
  expect(routes[0].destinations.slice(1).map((d) => d.alias)).toEqual(['A', 'C'])
})

test('UC-45.2 what does not fit is listed with the reason and not created', async ({ page, request }) => {
  const small = await vehicle(request, 25)
  const name = await split(page, [...FILE, 'Piano,29.84,-95.36,500'], small)
  await importer(page).getByRole('checkbox', { name: 'Share the work evenly' }).uncheck()
  await act(page, /^Plan 5 destinations$/)
  const left = planned(page).getByRole('alert')
  await expect(left).toContainText('3 destinations did not fit')
  await expect(left).toContainText('Piano: too big for every vehicle')
  await expect(left).toContainText('C: no vehicle has the room or the time left')
  await act(page, /^Create 1 routes$/)
  await expect.poll(async () => (await made(request, name)).map((r) => r.destinations.length)).toEqual([3])
})

test('UC-45.3 a changed choice discards the plan that was looked at', async ({ page, request }) => {
  const [one, two] = [await vehicle(request, 100), await vehicle(request, 100)]
  await split(page, FILE, one)
  await act(page, /^Plan 4 destinations$/)
  await expect(planned(page)).toBeVisible()
  await importer(page).getByRole('checkbox', { name: two }).check()
  await expect(planned(page)).toHaveCount(0)
  await expect(importer(page).getByRole('button', { name: /^Plan 4 destinations$/ })).toBeVisible()
})

test('UC-45.4 without a vehicle nothing can be planned, and the day must end after it starts', async ({ page, request, errors }) => {
  const van = await vehicle(request, 0)
  await split(page, FILE)
  await expect(importer(page).getByRole('button', { name: /^Plan 4 destinations$/ })).toBeDisabled()
  await importer(page).getByRole('checkbox', { name: van }).check()
  await importer(page).getByLabel('Work until').fill('08:00')
  await act(page, /^Plan 4 destinations$/)
  await expect(page.getByRole('alert').filter({ hasText: 'The working day must end after it starts' })).toBeVisible()
  errors.length = 0
})

test('UC-45.5 without the solver the application says so', async ({ page, request, errors }) => {
  await page.route('**/api/v1/plans', (r) => r.fulfill({ status: 503, json: { error: 'The route solver is not running' } }))
  const van = await vehicle(request, 0)
  await split(page, FILE, van)
  await act(page, /^Plan 4 destinations$/)
  await expect(page.getByRole('alert').filter({ hasText: 'The route solver is not running' })).toBeVisible()
  errors.length = 0
})

test('UC-45.6 a file too long for one route can still be split', async ({ page, request }) => {
  const [one, two] = [await vehicle(request, 0), await vehicle(request, 0)]
  const long = ['Lat,Lng', ...Array.from({ length: 201 }, (_, i) => `${29.8 + i / 10000},-95.3`)]
  await openList(page)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await upload(page, long)
  await expect(importer(page).getByRole('alert')).toContainText('Split it between drivers, or split the file.')
  await importer(page).getByRole('radio', { name: 'Split between drivers' }).check()
  await expect(importer(page).getByRole('alert')).toHaveCount(0)
  for (const van of [one, two]) await importer(page).getByRole('checkbox', { name: van }).check()
  await act(page, /^Plan 201 destinations$/)
  await expect(planned(page).getByRole('row')).toHaveCount(3)
})

/** Puts a depot on the plan: found by its address, which a test of its own makes up. */
async function addDepot(page: Page, address: string) {
  const form = importer(page).getByRole('region', { name: 'Depots' })
  await form.getByRole('button', { name: 'Add depot' }).click()
  await form.getByLabel('Search address').fill(address)
  await form.getByLabel('Search address').press('Enter')
  await form.getByRole('list', { name: 'Found addresses' }).getByRole('button').click()
}
// Two stops by the start of new routes, two by the north depot (90 Known St is at latitude 29.86).
const TWO_YARDS = ['Name,Lat,Lng,Weight', 'S1,29.71,-95.36,10', 'S2,29.72,-95.36,10', 'N1,29.90,-95.36,10', 'N2,29.91,-95.36,10']

/** The start of new routes is the test's own for as long as `body` takes. */
async function fromSouth(request: APIRequestContext, body: () => Promise<void>) {
  expect((await request.put('/api/v1/directory/depot', { data: { address: 'South yard', lat: 29.7, lng: -95.36 } })).ok()).toBe(true)
  try {
    await body()
  } finally {
    expect((await request.delete('/api/v1/directory/depot')).ok()).toBe(true)
  }
}

test('UC-45.7 a depot is found by its address and a vehicle can start from it', async ({ page, request }) => {
  const [one, two] = [await vehicle(request, 100), await vehicle(request, 100)]
  await split(page, TWO_YARDS, one, two)
  // Without a depot a vehicle has nowhere else to start.
  await expect(importer(page).getByLabel(`Start of ${one}`)).toHaveCount(0)
  await addDepot(page, '90 Known St')
  const depots = importer(page).getByRole('region', { name: 'Depots' })
  await expect(depots).toContainText('90 Known St, Houston, TX')
  const start = importer(page).getByLabel(`Start of ${two}`)
  await expect(start.locator('option')).toHaveText(['Start of new routes', '90 Known St, Houston, TX'])
  await expect(start).toHaveValue('')
  await start.selectOption({ label: '90 Known St, Houston, TX' })
  await expect(start).toHaveValue('0')
  await depots.getByRole('button', { name: /^Remove depot 90 Known St/ }).click()
  await expect(depots).not.toContainText('90 Known St')
  await expect(importer(page).getByLabel(`Start of ${two}`)).toHaveCount(0)
})

test('UC-45.8 a destination goes to the vehicle whose depot suits it, and the route begins there', async ({ page, request }) => {
  await fromSouth(request, async () => {
    const [one, two] = [await vehicle(request, 100), await vehicle(request, 100)]
    const name = await split(page, TWO_YARDS, one, two)
    await addDepot(page, '90 Known St')
    await importer(page).getByLabel(`Start of ${two}`).selectOption({ label: '90 Known St, Houston, TX' })
    await act(page, /^Plan 4 destinations$/)
    const rows = planned(page).getByRole('row')
    await expect(rows).toHaveCount(3)
    await expect(rows.filter({ hasText: one })).toContainText('South yard')
    await expect(rows.filter({ hasText: two })).toContainText('90 Known St, Houston, TX')
    await act(page, /^Create 2 routes$/)
    await expect(importer(page)).toHaveCount(0)
    const routes = await made(request, name)
    const by = (vehicleName: string) => routes.find((r: Route) => r.vehicle === vehicleName)!
    expect(by(one).destinations.map((d) => d.alias).slice(1)).toEqual(['S1', 'S2'])
    expect(by(two).destinations.map((d) => d.alias).slice(1)).toEqual(['N1', 'N2'])
    expect(by(one).destinations[0]).toMatchObject({ address: 'South yard', isDepot: true })
    expect(by(two).destinations[0]).toMatchObject({ address: '90 Known St, Houston, TX', isDepot: true, lat: 29.86 })
  })
})

test('UC-45.9 a depot taken away sends its vehicles back and discards the plan', async ({ page, request }) => {
  await fromSouth(request, async () => {
    const [one, two] = [await vehicle(request, 100), await vehicle(request, 100)]
    await split(page, TWO_YARDS, one, two)
    await addDepot(page, '90 Known St')
    await addDepot(page, '70 Known St')
    const start = importer(page).getByLabel(`Start of ${two}`)
    await start.selectOption({ label: '70 Known St, Houston, TX' })
    await act(page, /^Plan 4 destinations$/)
    await expect(planned(page)).toBeVisible()
    await importer(page).getByRole('region', { name: 'Depots' }).getByRole('button', { name: /^Remove depot 90 Known St/ }).click()
    await expect(planned(page)).toHaveCount(0)
    // The vehicle keeps its depot, which has moved up the list.
    await expect(start.locator('option:checked')).toHaveText('70 Known St, Houston, TX')
    await importer(page).getByRole('region', { name: 'Depots' }).getByRole('button', { name: /^Remove depot 70 Known St/ }).click()
    await expect(importer(page).getByLabel(`Start of ${two}`)).toHaveCount(0)
    await act(page, /^Plan 4 destinations$/)
    await expect(planned(page).getByRole('row').filter({ hasText: two })).toContainText('South yard')
  })
})

test('UC-45.10 a plan takes ten depots, no more', async ({ page, request }) => {
  const van = await vehicle(request, 100)
  await split(page, TWO_YARDS, van)
  for (let i = 0; i < 10; i++) await addDepot(page, `${10 + i} Known St`)
  await expect(importer(page).getByRole('region', { name: 'Depots' }).getByRole('listitem')).toHaveCount(10)
  await expect(importer(page).getByRole('button', { name: 'Add depot' })).toBeDisabled()
})

// Fetch (far north) is taken to Leave (near the start); Plain stops are not part of a pair.
const WITH_PAIRS = ['Name,Lat,Lng,Weight,Pickup,Dropoff', 'Leave,29.71,-95.36,10,,a', 'P1,29.72,-95.36,10,,', 'Fetch,29.95,-95.36,10,a,', 'P2,29.96,-95.36,10,,']

test('UC-54.5 a pickup and its drop-off go to one vehicle, the pickup first', async ({ page, request }) => {
  const [one, two] = [await vehicle(request, 100), await vehicle(request, 100)]
  const name = await split(page, WITH_PAIRS, one, two)
  await importer(page).getByRole('checkbox', { name: 'Share the work evenly' }).uncheck()
  await act(page, /^Plan 4 destinations$/)
  await expect(planned(page).getByRole('row')).toHaveCount(3)
  await act(page, /^Create 2 routes$/)
  await expect(importer(page)).toHaveCount(0)
  const routes = await made(request, name)
  const together = routes.find((r: Route) => r.destinations.some((d) => d.alias === 'Fetch'))!
  const order = together.destinations.slice(1).map((d) => d.alias)
  expect(order).toContain('Leave')
  expect(order.indexOf('Fetch')).toBeLessThan(order.indexOf('Leave'))
  expect(routes.flatMap((r: Route) => r.destinations.slice(1)).map((d) => d.alias).sort()).toEqual(['Fetch', 'Leave', 'P1', 'P2'])
})

test('UC-54.6 a label without exactly one pickup and one drop-off is refused with the reason', async ({ page, request, errors }) => {
  const van = await vehicle(request, 100)
  await split(page, ['Name,Lat,Lng,Pickup,Dropoff', 'Fetch,29.95,-95.36,lone,', 'Plain,29.72,-95.36,,'], van)
  await act(page, /^Plan 2 destinations$/)
  await expect(page.getByRole('alert').filter({ hasText: 'Pair "lone" needs one pickup and one drop-off' })).toBeVisible()
  await expect(planned(page)).toHaveCount(0)
  errors.length = 0
})
