// UC-57: dynamic service time rules, what a stop takes worked out from what it is.
import type { APIRequestContext, Page } from '@playwright/test'
import { allRoutes, backdoor, choose, dialog, expect, getRoute, makeRoute, newTag, openEditor, openList, test, visit } from './fixtures'

type Rule = { name: string; serviceType: string; customer: string; baseSeconds: number; impactType: string; priority: number; ranges: { min: number; max: number; method: string; impact: number }[] }
const INSTALL: Rule = { name: 'Install', serviceType: 'Install', customer: '', baseSeconds: 600, impactType: 'absolute', priority: 1, ranges: [{ min: 1, max: 0, method: 'per_unit', impact: 60 }] }
const rules = async (request: APIRequestContext) => ((await (await request.get('/api/v1/directory')).json()) as { serviceRules: Rule[] }).serviceRules
const rule = async (request: APIRequestContext, over: Partial<Rule> = {}) => {
  const made = { ...INSTALL, ...over }
  expect((await request.post('/api/v1/service-rules', { data: made })).status()).toBe(201)
  return made
}

// Rules are shared by the whole team and work on every import: each test leaves none.
test.afterEach(async ({ request }) => {
  for (const { name } of await rules(request)) await request.delete(`/api/v1/service-rules/${encodeURIComponent(name)}`)
})

const table = (page: Page) => page.getByRole('region', { name: 'Service rules' })
const row = (page: Page, name: string) => table(page).getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) })
const editor = (page: Page, title = 'Add Service Time Rule') => dialog(page, title)
const openRules = async (page: Page) => {
  await visit(page, '/#/service-rules')
  await expect(page.getByRole('heading', { level: 1, name: 'Dynamic Service Time Rules' })).toBeVisible()
}

test('UC-57.1 a rule is added from the list, with its base time and quantity ranges', async ({ page, request }) => {
  const name = `${newTag()}rule`
  await openList(page)
  await page.getByRole('link', { name: 'Service Rules' }).click()
  await expect(table(page)).toContainText('There are no rules')
  await page.getByRole('button', { name: 'Add Dynamic Service Time Rule' }).click()
  const form = editor(page)
  await form.getByLabel('Rule Name').fill(name)
  await form.getByLabel('Service Type').fill('Install')
  await form.getByLabel('Base Duration, sec').fill('600')
  await form.getByLabel('Priority').fill('3')
  await form.getByRole('button', { name: 'Add Quantity Range' }).click()
  await form.getByLabel('Range 1 min').fill('2')
  await form.getByLabel('Range 1 method').selectOption('threshold')
  await form.getByLabel('Range 1 impact').fill('120')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, name)).toContainText('Install')
  await expect(row(page, name)).toContainText('600 s')
  await expect(row(page, name)).toContainText('2+ pieces: +120 s from 2')
  expect((await rules(request)).find((r) => r.name === name)).toMatchObject({
    serviceType: 'Install', customer: '', baseSeconds: 600, priority: 3, impactType: 'absolute', ranges: [{ min: 2, max: 0, method: 'threshold', impact: 120 }],
  })
})

test('UC-57.2 a rule is changed, renamed and deleted; an unfit one cannot be saved', async ({ page, request }) => {
  const [one, renamed] = [`${newTag()}one`, `${newTag()}renamed`]
  await rule(request, { name: one })
  await openRules(page)
  await page.getByRole('button', { name: `Edit ${one}`, exact: true }).click()
  const form = editor(page, 'Edit Service Time Rule')
  await form.getByLabel('Rule Name').fill(renamed)
  await form.getByLabel('Impact Type').selectOption('relative')
  await form.getByLabel('Range 1 impact').fill('1001')
  await expect(form.getByRole('alert')).toHaveText('A percent is at most 1000')
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled()
  await form.getByLabel('Range 1 impact').fill('50')
  await form.getByLabel('Range 1 max').fill('0')
  await form.getByLabel('Range 1 min').fill('4')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, renamed)).toContainText('4+ pieces: +50% each')
  await expect(table(page).getByRole('rowheader', { name: one, exact: true })).toHaveCount(0)
  expect((await rules(request)).map((r) => r.name)).toEqual([renamed])
  await page.getByRole('button', { name: `Delete ${renamed}`, exact: true }).click()
  await dialog(page, 'Delete Rule').getByRole('button', { name: 'Delete' }).click()
  await expect(table(page)).toContainText('There are no rules')
  expect(await rules(request)).toEqual([])
})

const importer = (page: Page) => dialog(page, 'Import Route')
const FILE = [
  'Name,Lat,Lng,Service Type,Pieces,Customer,Service Time',
  'A,29.80,-95.36,Install,3,,',
  'B,29.81,-95.36,Install,3,,1',
  'C,29.82,-95.36,,,,',
  'D,29.83,-95.36,install,0,Ann,',
]

test('UC-57.3 a file without a service time gets the time of the rule that fits; a stated time and the higher priority are believed', async ({ page, request }) => {
  await rule(request)
  await rule(request, { name: 'Ann installs', customer: 'Ann', baseSeconds: 900, priority: 2, ranges: [] })
  await openList(page)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await importer(page).locator('input[type=file]').setInputFiles({ name: 'day.csv', mimeType: 'text/csv', buffer: Buffer.from(FILE.join('\n')) })
  const name = `${newTag()}rules`
  await importer(page).getByLabel('Route Name').fill(name)
  await importer(page).getByRole('button', { name: /^Create route/ }).click()
  await expect(importer(page)).toHaveCount(0)
  await expect.poll(async () => (await allRoutes(request)).some((r) => r.name === name)).toBe(true)
  const made = (await allRoutes(request)).find((r) => r.name === name)!
  const seconds = (alias: string) => made.destinations.find((d) => d.alias === alias)!.serviceSeconds
  expect([seconds('A'), seconds('B'), seconds('C'), seconds('D')]).toEqual([600 + 3 * 60, 60, 300, 900])
})

test('UC-57.4 Apply Service Time Rules gives a route the times that the rules work out, and leaves reported and unfit stops alone', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 3 })
  await backdoor(request, route).visit('Stop C', 'done')
  const stops = (await getRoute(request, route.id)).destinations
  for (const [i, pieces] of [[1, 2], [2, 4], [3, 5]] as const) {
    const edit = await request.patch(`/api/v1/routes/${route.id}/stops/${stops[i].id}`, { data: { serviceType: i === 2 ? 'Other' : 'Install', pieces } })
    expect(edit.status()).toBe(200)
  }
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Route', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Apply Service Time Rules' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await rule(request)
  await page.reload()
  await choose(page, 'Route', 'Apply Service Time Rules')
  await expect.poll(async () => (await getRoute(request, route.id)).destinations[1].serviceSeconds).toBe(600 + 2 * 60)
  const after = (await getRoute(request, route.id)).destinations
  expect(after[2].serviceSeconds).toBe(300)
  expect(after[3].serviceSeconds).toBe(300)
})

test('UC-57.5 the rules are kept by name, and a rule that makes no sense is refused', async ({ request }) => {
  await rule(request)
  expect((await request.post('/api/v1/service-rules', { data: INSTALL })).status()).toBe(409)
  // What the contract forbids is a bad request, what only the rules forbid is a conflict.
  for (const bad of [{ serviceType: '' }, { baseSeconds: 86401 }, { ranges: [{ min: 1, max: 0, method: 'most', impact: 1 }] }]) {
    expect((await request.post('/api/v1/service-rules', { data: { ...INSTALL, name: 'Bad', ...bad } })).status()).toBe(400)
  }
  expect((await request.post('/api/v1/service-rules', { data: { ...INSTALL, name: 'Bad', ranges: [{ min: 5, max: 2, method: 'flat', impact: 1 }] } })).status()).toBe(409)
  expect((await request.put('/api/v1/service-rules/Nobody', { data: INSTALL })).status()).toBe(404)
  expect((await request.delete('/api/v1/service-rules/Nobody')).status()).toBe(404)
  expect((await request.put('/api/v1/service-rules/Install', { data: { ...INSTALL, baseSeconds: 700 } })).status()).toBe(200)
  expect((await rules(request))[0].baseSeconds).toBe(700)
})
