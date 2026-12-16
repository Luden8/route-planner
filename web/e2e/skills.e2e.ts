// UC-55: skills of drivers, attributes of vehicles, and what stops ask for.
import type { APIRequestContext, Page } from '@playwright/test'
import { allRoutes, dialog, expect, getRoute, makeRoute, newTag, openEditor, openList, openStop, test, visit, type Route } from './fixtures'

const directory = async (request: APIRequestContext) =>
  (await (await request.get('/api/v1/directory')).json()) as { driverSkills: Record<string, string[]>; vehicles: { name: string; weight: number; attributes: string[] }[] }
const driverOf = async (request: APIRequestContext) => {
  const name = `${newTag()}driver`
  expect((await request.post('/api/v1/directory/drivers', { data: { name } })).status()).toBe(201)
  return name
}
const vanOf = async (request: APIRequestContext) => {
  const name = `${newTag()}van`
  expect((await request.post('/api/v1/directory/vehicles', { data: { name, weight: 100 } })).status()).toBe(201)
  return name
}
const skill = async (request: APIRequestContext, kind: 'drivers' | 'vehicles', name: string, skills: string[]) =>
  expect((await request.put(`/api/v1/directory/${kind}/${encodeURIComponent(name)}/skills`, { data: { skills } })).status()).toBe(200)

const importer = (page: Page) => dialog(page, 'Import Route')

test('UC-55.1 skills of a driver and attributes of a vehicle are typed between commas and kept', async ({ page, request }) => {
  const [driver, van] = [await driverOf(request), await vanOf(request)]
  await visit(page, '/#/team')
  const skills = page.getByLabel(`${driver} skills`)
  await skills.fill(' Hazmat, night ,HAZMAT,, ')
  await skills.press('Enter')
  await expect.poll(async () => (await directory(request)).driverSkills[driver]).toEqual(['Hazmat', 'night'])
  const attributes = page.getByLabel(`${van} attributes`)
  await attributes.fill('Fridge')
  await attributes.press('Enter')
  await expect.poll(async () => (await directory(request)).vehicles.find((v) => v.name === van)?.attributes).toEqual(['Fridge'])
  await expect(skills).toHaveValue('Hazmat, night')

  // Emptying the field takes them away; a change of capacity leaves the attributes alone.
  await skills.fill('')
  await skills.press('Enter')
  await expect.poll(async () => (await directory(request)).driverSkills[driver]).toBeUndefined()
  const weight = page.getByLabel(`${van} Weight`)
  await weight.fill('250')
  await weight.press('Enter')
  await expect.poll(async () => (await directory(request)).vehicles.find((v) => v.name === van)?.weight).toBe(250)
  expect((await directory(request)).vehicles.find((v) => v.name === van)?.attributes).toEqual(['Fridge'])
})

test('UC-55.2 a stop is given the skills it asks for', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  const panel = await openStop(page, 'Stop A')
  const asked = panel.getByLabel('Required Skills')
  await asked.fill(' Fridge , fridge, Hazmat')
  await asked.press('Enter')
  await expect.poll(async () => (await getRoute(request, route.id)).destinations[1].skills).toEqual(['Fridge', 'Hazmat'])
  await expect(asked).toHaveValue('Fridge, Hazmat')
})

const FILE = [
  'Name,Lat,Lng,Weight,Required Skills',
  // B comes first: without the skills it would go to the first vehicle, which has none.
  'B,29.81,-95.36,10,"fridge, HAZMAT"',
  'A,29.80,-95.36,10,',
  'C,29.82,-95.36,10,crane',
]
const upload = (page: Page, lines: string[]) =>
  importer(page).locator('input[type=file]').setInputFiles({ name: 'day.csv', mimeType: 'text/csv', buffer: Buffer.from(lines.join('\n')) })

test('UC-55.3 the column Required Skills of a file gives the stops what they ask for', async ({ page, request }) => {
  await openList(page)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await upload(page, FILE)
  const name = `${newTag()}file`
  await importer(page).getByLabel('Route Name').fill(name)
  await importer(page).getByRole('button', { name: /^Create/ }).click()
  await expect(importer(page)).toHaveCount(0)
  await expect.poll(async () => (await allRoutes(request)).find((r) => r.name === name)?.destinations.length).toBe(4)
  const stops = (await allRoutes(request)).find((r) => r.name === name)!.destinations.slice(1)
  // The import puts the stops in the order of the shortest way, so they are read by name.
  expect(stops.map((d) => [d.alias, d.skills]).sort()).toEqual([['A', []], ['B', ['fridge', 'HAZMAT']], ['C', ['crane']]])
})

/** The file is split between two vehicles; the driver of the second has Hazmat and the second has a fridge. */
async function split(page: Page, request: APIRequestContext) {
  const [driver, one, two] = [await driverOf(request), await vanOf(request), await vanOf(request)]
  await skill(request, 'drivers', driver, ['Hazmat'])
  await skill(request, 'vehicles', two, ['Fridge'])
  await openList(page)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await upload(page, FILE)
  await importer(page).getByRole('radio', { name: 'Split between drivers' }).check()
  const name = `${newTag()}plan`
  await importer(page).getByLabel('Plan Name').fill(name)
  for (const van of [one, two]) await importer(page).getByRole('checkbox', { name: van }).check()
  await importer(page).getByLabel(`Driver of ${two}`).selectOption(driver)
  await importer(page).getByRole('checkbox', { name: 'Share the work evenly' }).uncheck()
  return { name, one, two }
}
const made = async (request: APIRequestContext, name: string) => (await allRoutes(request)).filter((r) => r.name.startsWith(name))

test('UC-55.4 a stop goes only to a vehicle that has, with its driver, everything it asks for', async ({ page, request }) => {
  const { name, one, two } = await split(page, request)
  await importer(page).getByRole('button', { name: /^Plan 3 destinations$/ }).click()
  await expect(importer(page).getByRole('region', { name: 'Plan' }).getByRole('row')).toHaveCount(3)
  await importer(page).getByRole('button', { name: /^Create 2 routes$/ }).click()
  await expect(importer(page)).toHaveCount(0)
  const routes = await made(request, name)
  const stops = (route: Route | undefined) => route?.destinations.slice(1).map((d) => d.alias)
  // B asks for a fridge and for Hazmat, in any case: only the second vehicle with its driver has both.
  expect(stops(routes.find((r) => r.vehicle === two))).toContain('B')
  expect(stops(routes.find((r) => r.vehicle === one))).not.toContain('B')
})

test('UC-55.5 a stop that nobody can serve is listed with the skills it asks for', async ({ page, request }) => {
  const { name } = await split(page, request)
  await importer(page).getByRole('button', { name: /^Plan 3 destinations$/ }).click()
  const left = importer(page).getByRole('region', { name: 'Plan' }).getByRole('alert')
  await expect(left).toContainText('1 destinations did not fit')
  await expect(left).toContainText('C: no driver and vehicle together have: crane')
  await importer(page).getByRole('button', { name: /^Create 2 routes$/ }).click()
  await expect(importer(page)).toHaveCount(0)
  expect((await made(request, name)).flatMap((r) => r.destinations.map((d) => d.alias))).not.toContain('C')
})

test('UC-55.6 a change of capacity keeps the attributes, and a removed driver takes the skills along', async ({ request }) => {
  const [driver, van] = [await driverOf(request), await vanOf(request)]
  await skill(request, 'drivers', driver, ['Night'])
  await skill(request, 'vehicles', van, ['Fridge'])
  expect((await request.put(`/api/v1/directory/vehicles/${van}`, { data: { name: van, weight: 300 } })).status()).toBe(200)
  const kept = (await directory(request)).vehicles.find((v) => v.name === van)
  expect([kept?.weight, kept?.attributes]).toEqual([300, ['Fridge']])
  expect((await request.delete(`/api/v1/directory/drivers/${driver}`)).status()).toBe(200)
  expect((await directory(request)).driverSkills[driver]).toBeUndefined()
})
