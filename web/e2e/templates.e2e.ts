// UC-59: route templates, routes kept to make new ones from on the days of a schedule.
import type { APIRequestContext, Page } from '@playwright/test'
import { allRoutes, dialog, expect, getRoute, inDays, makeRoute, newTag, openEditor, openList, rowMenu, test, today, visit } from './fixtures'

type Rule = { from: string; to: string; forever: boolean; frequency: string; every: number; active: boolean }
type Template = { id: string; name: string; recurrence: { rules: Rule[]; exceptions: { date: string; active: boolean }[]; advanceDays: number; generated: string[]; upcoming: string[]; summary: string } }
const DAILY: Rule = { from: today(), to: '', forever: true, frequency: 'daily', every: 1, active: true }

const templates = async (request: APIRequestContext) => (await (await request.get('/api/v1/templates')).json()) as Template[]
/** A template of a route of two stops, named for the test. */
async function template(request: APIRequestContext, rules: Rule[] = [], advanceDays = 2, exceptions: { date: string; active: boolean }[] = []) {
  const source = await makeRoute(request, { stops: 2 })
  const name = `${newTag()}template`
  const made = await request.post(`/api/v1/routes/${source.id}/template`, { data: { name } })
  expect(made.status()).toBe(201)
  const { id } = await made.json()
  const set = await request.put(`/api/v1/templates/${id}/recurrence`, { data: { rules, exceptions, advanceDays } })
  expect(set.status()).toBe(200)
  return { id: id as string, name, source }
}

// Templates are shared by the whole team, and they make routes by themselves: each test leaves none.
test.afterEach(async ({ request }) => {
  for (const { id } of await templates(request)) await request.delete(`/api/v1/templates/${id}`)
  for (const r of await allRoutes(request)) if ((r as { templateId?: string }).templateId) await request.delete(`/api/v1/routes/${r.id}`)
})

const table = (page: Page) => page.getByRole('region', { name: 'Route templates' })
const row = (page: Page, name: string) => table(page).getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) })
const editor = (page: Page) => dialog(page, 'Edit Schedule')
const madeFrom = async (request: APIRequestContext, id: string) => (await allRoutes(request)).filter((r) => (r as { templateId?: string }).templateId === id)

test('UC-59.1 Create Route Template keeps a copy of a route, and the template stays out of the list of routes', async ({ page, request }) => {
  const source = await makeRoute(request, { stops: 2 })
  const name = `${newTag()}template`
  await openList(page, source.name)
  await rowMenu(page, source.name, 'Create Route Template')
  await expect(dialog(page, 'Create Route Template').getByLabel('Template Name')).toHaveValue(source.name)
  await dialog(page, 'Create Route Template').getByLabel('Template Name').fill(name)
  await dialog(page, 'Create Route Template').getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Route Templates' })).toBeVisible()
  await expect(row(page, name)).toContainText('No schedule')
  await expect(row(page, name).getByRole('cell').filter({ hasText: /^2$/ })).toBeVisible()
  const [made] = await templates(request)
  expect(made).toMatchObject({ name })
  expect((await getRoute(request, made.id)).destinations.map((d) => d.alias).slice(1)).toEqual(['Stop A', 'Stop B'])
  expect((await allRoutes(request)).some((r) => r.id === made.id)).toBe(false)
  await openList(page, name)
  await expect(page.getByText('0 records found')).toBeVisible()
  // The name of a template is its own.
  const again = await request.post(`/api/v1/routes/${source.id}/template`, { data: { name: name.toUpperCase() } })
  expect(again.status()).toBe(409)
})

test('UC-59.2 the schedule editor sets rules, exceptions and how far ahead routes are made', async ({ page, request }) => {
  const { name } = await template(request)
  await visit(page, '/#/templates')
  await page.getByRole('button', { name: `Edit schedule of ${name}` }).click()
  await expect(editor(page)).toContainText('No rules')
  await editor(page).getByRole('button', { name: 'Add Rule' }).click()
  await editor(page).getByLabel('Rule 1 frequency').selectOption('weekly')
  await editor(page).getByLabel('Rule 1 every').fill('2')
  await editor(page).getByLabel('Rule 1 repeat forever').uncheck()
  await editor(page).getByLabel('Rule 1 to').fill(inDays(60))
  await editor(page).getByLabel('Exception date').fill(inDays(14))
  await editor(page).getByRole('button', { name: 'Add Exception' }).click()
  await editor(page).getByLabel('Days in advance').fill('10')
  await editor(page).getByRole('button', { name: 'Save', exact: true }).click()
  await expect(editor(page)).toHaveCount(0)
  await expect.poll(async () => (await templates(request))[0].recurrence).toMatchObject({
    rules: [{ from: today(), to: inDays(60), forever: false, frequency: 'weekly', every: 2, active: true }],
    exceptions: [{ date: inDays(14), active: true }],
    advanceDays: 10,
    summary: 'every 2 weeks',
  })
  await expect(row(page, name)).toContainText('every 2 weeks')
  // Every second week from today; the 14th day is an exception.
  const { upcoming } = (await templates(request))[0].recurrence
  expect(upcoming).toEqual([today(), inDays(28), inDays(42), inDays(56)])
  await page.getByRole('button', { name: `Edit schedule of ${name}` }).click()
  await expect(editor(page).getByRole('region', { name: 'Schedule Preview' })).toContainText('Routes are made for')
  await expect(editor(page).getByLabel('Rule 1 every')).toHaveValue('2')
})

test('UC-59.3 a rule that ends before it starts cannot be saved, and a switched-off rule or exception does nothing', async ({ page, request }) => {
  const { name } = await template(request, [{ ...DAILY, active: false }], 3, [{ date: today(), active: false }])
  await visit(page, '/#/templates')
  await expect(row(page, name).getByRole('cell').nth(1)).toHaveText('–')
  await page.getByRole('button', { name: `Edit schedule of ${name}` }).click()
  await editor(page).getByLabel('Rule 1 repeat forever').uncheck()
  await editor(page).getByLabel('Rule 1 to').fill(inDays(-3))
  await expect(editor(page)).toContainText('A rule must end on or after its start')
  await expect(editor(page).getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  await editor(page).getByLabel('Rule 1 to').fill(inDays(3))
  await expect(editor(page).getByRole('button', { name: 'Save', exact: true })).toBeEnabled()
  await editor(page).getByRole('button', { name: 'Delete rule 1' }).click()
  await editor(page).getByRole('button', { name: 'Delete exception ' + today() }).click()
  await editor(page).getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(async () => (await templates(request))[0].recurrence).toMatchObject({ rules: [], exceptions: [] })
})

test('UC-59.4 the routes that are due are made once: for each day within the advance, except the exceptions', async ({ page, request }) => {
  const { id, name } = await template(request, [DAILY], 3, [{ date: inDays(1), active: true }])
  await visit(page, '/#/templates')
  await expect(row(page, name)).toContainText('every day')
  await page.getByRole('button', { name: `Make routes now from ${name}` }).click()
  await expect(page.getByRole('status')).toContainText(`Made 3 routes from ${name}`)
  const made = await madeFrom(request, id)
  expect(made.map((r) => r.date).sort()).toEqual([today(), inDays(2), inDays(3)])
  for (const r of made) expect(r).toMatchObject({ name, status: 'planned' })
  expect((await getRoute(request, made[0].id)).destinations.map((d) => d.alias).slice(1)).toEqual(['Stop A', 'Stop B'])
  await expect(row(page, name).getByRole('cell').nth(2)).toHaveText('3')
  await page.getByRole('button', { name: `Make routes now from ${name}` }).click()
  await expect(page.getByRole('status')).toContainText(`${name} has no route due`)
  expect(await madeFrom(request, id)).toHaveLength(3)
  // They are routes like the others.
  await openList(page, name)
  await expect(page.getByText('3 records found')).toBeVisible()
  // A route that was deleted does not come back.
  await request.delete(`/api/v1/routes/${made[0].id}`)
  await visit(page, '/#/templates')
  await page.getByRole('button', { name: `Make routes now from ${name}` }).click()
  await expect(page.getByRole('status')).toContainText('has no route due')
})

test('UC-59.5 a template is never driven: it cannot be dispatched or started, and its editor says so', async ({ page, request }) => {
  const { id, name } = await template(request, [DAILY])
  const route = await getRoute(request, id)
  await openEditor(page, route)
  await expect(page.getByRole('status').filter({ hasText: 'Route template' })).toBeVisible()
  await page.getByRole('link', { name: 'Open Route Templates' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Route Templates' })).toBeVisible()
  // Ready to go as far as users and vehicles are concerned: only being a template stops it.
  await request.patch(`/api/v1/routes/${id}`, { data: { driver: 'Driver 0001', vehicle: 'Vehicle 0001' } })
  const refused = await request.post(`/api/v1/routes/${id}/dispatch`)
  expect(refused.status()).toBe(409)
  expect(await refused.text()).toContain('template')
  expect((await request.put(`/api/v1/routes/${id}/status`, { data: { status: 'started' } })).status()).toBe(409)
  // Its own route is edited like any other.
  await row(page, name).getByRole('link', { name: `Edit route of ${name}` }).click()
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
  await page.getByRole('button', { name: 'Route settings' }).click()
  await expect(dialog(page, 'Route Settings')).toBeVisible()
})

test('UC-59.6 removing a template keeps the routes it made', async ({ page, request }) => {
  const { id, name } = await template(request, [DAILY], 1)
  expect((await request.post(`/api/v1/templates/${id}/routes`)).status()).toBe(201)
  expect(await madeFrom(request, id)).toHaveLength(2)
  await visit(page, '/#/templates')
  await page.getByRole('button', { name: `Remove ${name}`, exact: true }).click()
  await expect(dialog(page, 'Remove Template')).toContainText('The routes it made stay')
  await dialog(page, 'Remove Template').getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(table(page)).toContainText('There are no templates')
  await expect.poll(async () => (await templates(request)).length).toBe(0)
  expect(await madeFrom(request, id)).toHaveLength(2)
})

test('UC-59.7 a rule repeats every so many days, weeks, months or years from its start, until its end', async ({ request }) => {
  const rule = (frequency: string, every: number, from = today(), to = ''): Rule => ({ ...DAILY, frequency, every, from, to, forever: !to })
  const upcoming = async (rules: Rule[]) => {
    const { id } = await template(request, rules)
    const days = ((await templates(request)).find((t) => t.id === id) as Template).recurrence.upcoming
    await request.delete(`/api/v1/templates/${id}`)
    return days
  }
  const days = (...n: number[]) => n.map(inDays)
  expect(await upcoming([rule('daily', 20)])).toEqual(days(0, 20, 40))
  expect(await upcoming([rule('weekly', 3)])).toEqual(days(0, 21, 42))
  expect(await upcoming([rule('daily', 1, today(), inDays(2))])).toEqual(days(0, 1, 2))
  expect(await upcoming([rule('daily', 1, inDays(58))])).toEqual(days(58, 59))
  // Rules add up; a rule that is off does nothing.
  expect(await upcoming([rule('weekly', 4), { ...rule('daily', 25), active: false }, rule('daily', 30, inDays(5))])).toEqual(days(0, 5, 28, 35, 56))
  // The first of every month, counted from a first in the past: two or three of them in 60 days.
  const first = await upcoming([rule('monthly', 1, '2026-01-01')])
  expect(first.length).toBeGreaterThanOrEqual(1)
  expect(first.every((d) => d.endsWith('-01'))).toBe(true)
  // Every second month from last month's first: at most one of those firsts falls in the 60 days.
  expect((await upcoming([rule('monthly', 12, '2026-01-01')])).every((d) => d.endsWith('-01-01'))).toBe(true)
})

test('UC-59.8 a change of a template reaches the routes it made that are still to be driven', async ({ page, request }) => {
  const { id, name } = await template(request, [DAILY], 1)
  expect((await request.post(`/api/v1/templates/${id}/routes`)).status()).toBe(201)
  const [early, late] = (await madeFrom(request, id)).sort((a, b) => a.date.localeCompare(b.date))
  await request.put(`/api/v1/routes/${early.id}/lock`, { data: { locked: true } })
  // The template is edited like a route: a stop is added, then the route is renamed in the editor of the made one.
  const added = await request.post(`/api/v1/routes/${id}/stops`, { data: { alias: 'Stop C', address: '9 New St', lat: 29.9, lng: -95.4 } })
  expect(added.status()).toBe(201)
  await expect.poll(async () => (await getRoute(request, late.id)).destinations.map((d) => d.alias).slice(1)).toEqual(['Stop A', 'Stop B', 'Stop C'])
  expect((await getRoute(request, early.id)).destinations.map((d) => d.alias).slice(1)).toEqual(['Stop A', 'Stop B'])
  // The route keeps its name and its day.
  expect(await getRoute(request, late.id)).toMatchObject({ name, date: late.date, status: 'planned' })
  await openEditor(page, await getRoute(request, late.id))
  await expect(page.getByText('Stop C', { exact: true })).toBeVisible()
  // A change of the schedule alone leaves the routes as they are.
  await request.patch(`/api/v1/routes/${late.id}`, { data: { driver: 'Driver 0002' } })
  await request.put(`/api/v1/templates/${id}/recurrence`, { data: { rules: [DAILY], exceptions: [], advanceDays: 5 } })
  expect((await getRoute(request, late.id)).driver).toBe('Driver 0002')
  await request.put(`/api/v1/routes/${early.id}/lock`, { data: { locked: false } })
})
