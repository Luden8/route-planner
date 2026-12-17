// UC-56: optimization profiles, route settings kept under a name to start routes from.
import type { APIRequestContext, Page } from '@playwright/test'
import { allRoutes, dialog, expect, newTag, openList, test, visit } from './fixtures'

type Profile = { name: string; routePrefix: string; startMinutes: number; settings: Record<string, unknown> }
const SETTINGS = {
  roundTrip: true, autoOptimize: true, lockLast: false, travelSlowdown: 0, serviceSlowdown: 0, travelMode: 'driving', distanceUnit: 'km',
  directionsBias: 'time', avoidHighways: false, avoidTolls: false, avoidZones: [], uTurns: 'allow', leftTurns: 'allow', rightTurns: 'allow',
  serviceOverrideSeconds: 0, flexibleStart: false, startEarliest: 0, startLatest: 0, preTripMinutes: 0, postTripMinutes: 0, bundleBy: 'none', bundleFirstSeconds: 0, bundleNextSeconds: 0, priorityDistance: 0, priorityTravel: 0, priorityWait: 0,
}
const directory = async (request: APIRequestContext) =>
  (await (await request.get('/api/v1/directory')).json()) as { profiles: Profile[]; defaultProfile: string }
const profile = async (request: APIRequestContext, name: string, over: Record<string, unknown> = {}, start = 540, routePrefix = '') =>
  expect(
    (await request.post('/api/v1/profiles', { data: { name, routePrefix, startMinutes: start, facility: '', driver: '', vehicle: '', settings: { ...SETTINGS, ...over } } })).status(),
  ).toBe(201)

// Profiles are shared by the whole team, and a default one is offered by every import: each test leaves none.
test.afterEach(async ({ request }) => {
  const { profiles, defaultProfile } = await directory(request)
  for (const { name } of [...profiles.filter((p) => p.name !== defaultProfile), ...profiles.filter((p) => p.name === defaultProfile)]) {
    await request.delete(`/api/v1/profiles/${encodeURIComponent(name)}`)
  }
})

const table = (page: Page) => page.getByRole('region', { name: 'Profiles' })
const row = (page: Page, name: string) => table(page).getByRole('row').filter({ has: page.getByRole('rowheader', { name: new RegExp(`^${name}`) }) })
const editor = (page: Page) => dialog(page, 'Profile Settings')
const openProfiles = async (page: Page) => {
  await visit(page, '/#/profiles')
  await expect(page.getByRole('heading', { level: 1, name: 'Optimization Profiles' })).toBeVisible()
}

test('UC-56.1 a profile is made from the list, with its settings; the first one is the default', async ({ page, request }) => {
  const name = `${newTag()}profile`
  await openList(page)
  await page.getByRole('link', { name: 'Profiles' }).click()
  await expect(table(page)).toContainText('There are no profiles')
  await page.getByRole('button', { name: 'Create New Profile' }).click()
  await editor(page).getByLabel('Profile Name').fill(name)
  await editor(page).getByLabel('Route Name Prefix').fill('AM')
  await editor(page).getByLabel('Route Start Time').fill('07:30')
  await editor(page).getByLabel('Pre-trip time, minutes').fill('15')
  await editor(page).getByRole('radio', { name: 'End route at any address' }).check()
  await editor(page).getByRole('button', { name: 'Save' }).click()
  await expect(row(page, name)).toContainText('Default')
  await expect(row(page, name)).toContainText('AM')
  await expect(row(page, name)).toContainText('7:30')
  await expect(row(page, name)).toContainText('Any address')
  const stored = (await directory(request)).profiles.find((p) => p.name === name)
  expect(stored).toMatchObject({ routePrefix: 'AM', startMinutes: 450, settings: { roundTrip: false, preTripMinutes: 15 } })
  expect((await directory(request)).defaultProfile).toBe(name)
})

test('UC-56.2 a profile is changed and renamed, and another one is made the default', async ({ page, request }) => {
  const [one, two] = [`${newTag()}one`, `${newTag()}two`]
  await profile(request, one)
  await profile(request, two)
  await openProfiles(page)
  await expect(row(page, one)).toContainText('Default')
  await expect(row(page, two)).not.toContainText('Default')
  await page.getByRole('button', { name: `Edit ${two}` }).click()
  await editor(page).getByLabel('Profile Name').fill(`${two}b`)
  await editor(page).getByLabel('Route Start Time').fill('06:00')
  await editor(page).getByRole('button', { name: 'Save' }).click()
  await expect(row(page, `${two}b`)).toContainText('6:00')
  await page.getByRole('button', { name: `Set ${two}b as default` }).click()
  await expect(row(page, `${two}b`)).toContainText('Default')
  await expect(row(page, one)).not.toContainText('Default')
  expect((await directory(request)).defaultProfile).toBe(`${two}b`)
})

test('UC-56.3 a profile can be duplicated', async ({ page, request }) => {
  const name = `${newTag()}profile`
  await profile(request, name, { preTripMinutes: 25 }, 600, 'PM')
  await openProfiles(page)
  await page.getByRole("button", { name: `Duplicate ${name}`, exact: true }).click()
  await expect(row(page, `${name} copy`)).toBeVisible()
  await page.getByRole("button", { name: `Duplicate ${name}`, exact: true }).click()
  await expect(row(page, `${name} copy 2`)).toBeVisible()
  const copy = (await directory(request)).profiles.find((p) => p.name === `${name} copy`)
  expect(copy).toMatchObject({ routePrefix: 'PM', startMinutes: 600, settings: { preTripMinutes: 25 } })
})

test('UC-56.4 the default profile cannot be deleted while there are others; any other can, and the last one', async ({ page, request }) => {
  const [one, two] = [`${newTag()}one`, `${newTag()}two`]
  await profile(request, one)
  await profile(request, two)
  await openProfiles(page)
  await expect(page.getByRole('button', { name: `Delete ${one}` })).toBeDisabled()
  await page.getByRole('button', { name: `Delete ${two}` }).click()
  await dialog(page, 'Delete Profile').getByRole('button', { name: 'Delete' }).click()
  await expect(row(page, two)).toHaveCount(0)
  // Now the default is the only one, and it may go.
  await page.getByRole('button', { name: `Delete ${one}` }).click()
  await dialog(page, 'Delete Profile').getByRole('button', { name: 'Delete' }).click()
  await expect(table(page)).toContainText('There are no profiles')
  expect(await directory(request)).toMatchObject({ profiles: [], defaultProfile: '' })
})

const importer = (page: Page) => dialog(page, 'Import Route')
const upload = (page: Page, lines: string[]) =>
  importer(page).locator('input[type=file]').setInputFiles({ name: 'day.csv', mimeType: 'text/csv', buffer: Buffer.from(lines.join('\n')) })
const FILE = ['Name,Lat,Lng,Weight', 'A,29.80,-95.36,10', 'B,29.81,-95.36,10']

async function importing(page: Page) {
  await openList(page)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await upload(page, FILE)
}

test('UC-56.5 an import offers the default profile, takes its time and settings, and the route keeps a copy', async ({ page, request }) => {
  const [early, plain] = [`${newTag()}early`, `${newTag()}plain`]
  await profile(request, early, { roundTrip: false, preTripMinutes: 20, autoOptimize: false }, 7 * 60 + 15, 'AM')
  await profile(request, plain)
  await importing(page)
  const choice = importer(page).getByLabel('Optimization Profile')
  await expect(choice).toHaveValue(early)
  await expect(importer(page).getByLabel('Start Time')).toHaveValue('07:15')
  const name = `${newTag()}file`
  await importer(page).getByLabel('Route Name').fill(name)
  await expect(importer(page).getByRole('checkbox', { name: /Optimize the order/ })).not.toBeChecked()
  await importer(page).getByRole('button', { name: /^Create route/ }).click()
  await expect(importer(page)).toHaveCount(0)
  await expect.poll(async () => (await allRoutes(request)).some((r) => r.name === `AM ${name}`)).toBe(true)
  const made = (await allRoutes(request)).find((r) => r.name === `AM ${name}`)!
  expect(made).toMatchObject({ startMinutes: 7 * 60 + 15, settings: { roundTrip: false, preTripMinutes: 20, autoOptimize: false } })
  expect(made.destinations.slice(1).map((d) => d.alias)).toEqual(['A', 'B'])

  // Changing the profile later leaves the route as it was.
  const stored = (await directory(request)).profiles.find((p) => p.name === early)!
  await request.put(`/api/v1/profiles/${encodeURIComponent(early)}`, { data: { ...stored, facility: '', driver: '', vehicle: '', settings: { ...stored.settings, preTripMinutes: 50 } } })
  expect((await allRoutes(request)).find((r) => r.id === made.id)?.settings).toMatchObject({ preTripMinutes: 20 })
})

test('UC-56.6 another profile, or none, can be picked in the import', async ({ page, request }) => {
  const [early, late] = [`${newTag()}early`, `${newTag()}late`]
  await profile(request, early, {}, 7 * 60)
  await profile(request, late, { roundTrip: false }, 18 * 60)
  await importing(page)
  await importer(page).getByLabel('Optimization Profile').selectOption(late)
  await expect(importer(page).getByLabel('Start Time')).toHaveValue('18:00')
  const name = `${newTag()}file`
  await importer(page).getByLabel('Route Name').fill(name)
  await importer(page).getByRole('button', { name: /^Create route/ }).click()
  await expect(importer(page)).toHaveCount(0)
  await expect.poll(async () => (await allRoutes(request)).find((r) => r.name === name)?.settings.roundTrip).toBe(false)

  await importing(page)
  await importer(page).getByLabel('Optimization Profile').selectOption('')
  const plain = `${newTag()}plain`
  await importer(page).getByLabel('Route Name').fill(plain)
  await importer(page).getByRole('button', { name: /^Create route/ }).click()
  await expect(importer(page)).toHaveCount(0)
  await expect.poll(async () => (await allRoutes(request)).find((r) => r.name === plain)?.settings.roundTrip).toBe(true)
})

test('UC-56.7 the routes of a split between drivers start from the profile too', async ({ page, request }) => {
  const name = `${newTag()}profile`
  await profile(request, name, { preTripMinutes: 35 })
  const van = `${newTag()}van`
  expect((await request.post('/api/v1/directory/vehicles', { data: { name: van, weight: 100 } })).status()).toBe(201)
  await importing(page)
  await importer(page).getByRole('radio', { name: 'Split between drivers' }).check()
  const plan = `${newTag()}plan`
  await importer(page).getByLabel('Plan Name').fill(plan)
  await importer(page).getByRole('checkbox', { name: van }).check()
  await importer(page).getByRole('button', { name: /^Plan 2 destinations$/ }).click()
  await importer(page).getByRole('button', { name: /^Create 1 routes$/ }).click()
  await expect(importer(page)).toHaveCount(0)
  await expect.poll(async () => (await allRoutes(request)).filter((r) => r.name.startsWith(plan)).length).toBe(1)
  expect((await allRoutes(request)).find((r) => r.name.startsWith(plan))?.settings.preTripMinutes).toBe(35)
})

test('UC-56.8 a route can be made from a profile that is named in the request, and an unknown name is refused', async ({ request }) => {
  const name = `${newTag()}profile`
  await profile(request, name, { preTripMinutes: 10 }, 540, 'Night')
  const made = await request.post('/api/v1/routes', { data: { name: 'Run', date: '2026-12-20', startMinutes: 480, profile: name } })
  expect(made.status()).toBe(201)
  expect(await made.json()).toMatchObject({ name: 'Night Run', settings: { preTripMinutes: 10 } })
  expect((await request.post('/api/v1/routes', { data: { name: 'Run', date: '2026-12-20', startMinutes: 480, profile: 'Nobody' } })).status()).toBe(404)
})

const planNew = async (page: Page) => {
  await openList(page)
  await page.getByRole('button', { name: 'Plan New Route' }).click()
  return dialog(page, 'Plan New Route')
}

test('UC-56.9 Plan New Route offers the default profile, takes its time and settings, and puts its prefix before the name', async ({ page, request }) => {
  const early = `${newTag()}early`
  await profile(request, early, { roundTrip: false, preTripMinutes: 20 }, 6 * 60 + 30, 'AM')
  const form = await planNew(page)
  await expect(form.getByLabel('Optimization Profile')).toHaveValue(early)
  await expect(form.getByLabel('Start Time')).toHaveValue('06:30')
  const name = `${newTag()}new`
  await form.getByLabel('Route Name').fill(name)
  await form.getByRole('button', { name: 'Create' }).click()
  await expect.poll(async () => (await allRoutes(request)).some((r) => r.name === `AM ${name}`)).toBe(true)
  const made = (await allRoutes(request)).find((r) => r.name === `AM ${name}`)!
  expect(made).toMatchObject({ startMinutes: 6 * 60 + 30, settings: { roundTrip: false, preTripMinutes: 20 } })
  expect(made.destinations).toHaveLength(1)
})

test('UC-56.10 Plan New Route can take another profile, or none', async ({ page, request }) => {
  const [early, late] = [`${newTag()}early`, `${newTag()}late`]
  await profile(request, early, {}, 7 * 60)
  await profile(request, late, { roundTrip: false }, 18 * 60)
  let form = await planNew(page)
  await form.getByLabel('Optimization Profile').selectOption(late)
  await expect(form.getByLabel('Start Time')).toHaveValue('18:00')
  const name = `${newTag()}late`
  await form.getByLabel('Route Name').fill(name)
  await form.getByRole('button', { name: 'Create' }).click()
  await expect.poll(async () => (await allRoutes(request)).find((r) => r.name === name)?.settings.roundTrip).toBe(false)

  form = await planNew(page)
  await form.getByLabel('Optimization Profile').selectOption('')
  const plain = `${newTag()}plain`
  await form.getByLabel('Route Name').fill(plain)
  await form.getByRole('button', { name: 'Create' }).click()
  await expect.poll(async () => (await allRoutes(request)).find((r) => r.name === plain)?.settings.roundTrip).toBe(true)
})
