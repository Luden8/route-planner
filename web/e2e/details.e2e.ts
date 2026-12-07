// UC-14, UC-28, UC-41: what a destination and a route carry, and how full the vehicle is.
import type { Page } from '@playwright/test'
import { backdoor, choose, confirm, dialog, expect, getRoute, getSchedule, makeRoute, newTag, openEditor, openList, openStop, test, type Route } from './fixtures'

const properties = (page: Page) => page.getByRole('region', { name: 'Route Properties' })
const info = (page: Page) => page.getByRole('region', { name: 'Route Info' })
const openProperties = (page: Page) => choose(page, 'View', 'Route Properties')
const enter = async (page: Page, label: string, value: string, panel = page.getByRole('region', { name: 'Destination Info' })) => {
  const field = panel.getByLabel(label, { exact: true })
  await field.fill(value)
  await field.press('Enter')
}
const stopA = async (request: Parameters<typeof getRoute>[0], id: string) => (await getRoute(request, id)).destinations[1]

test('UC-14.7 new coordinates move the destination, and what is not a point is ignored', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  const before = (await getSchedule(request, route.id)).distanceKm
  await openEditor(page, route)
  const panel = await openStop(page, 'Stop A')
  await enter(page, 'Lat & Lng', '29.95, -95.36')
  await expect.poll(async () => (await stopA(request, route.id)).lat).toBe(29.95)
  expect((await getSchedule(request, route.id)).distanceKm).toBeGreaterThan(before)
  await enter(page, 'Lat & Lng', 'north of the river')
  await expect(panel.getByLabel('Lat & Lng')).toHaveValue('29.950000, -95.360000')
})

test('UC-14.8 a reported destination cannot be relocated', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await backdoor(request, route).visit('Stop A', 'done')
  await openEditor(page, route)
  const panel = await openStop(page, 'Stop A')
  await expect(panel.getByLabel('Lat & Lng')).toHaveAttribute('readonly', '')
  await expect(panel.getByLabel('Lat & Lng')).toHaveAttribute('title', 'A reported destination cannot be relocated')
})

test('UC-14.9 service type, service code and the customer are saved', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await openStop(page, 'Stop A')
  await enter(page, 'Service Type', 'Retail')
  await enter(page, 'Service Code', 'R-7')
  await enter(page, 'Name', 'Ann Lee')
  await enter(page, 'Phone', '+1 713 555 0100')
  await enter(page, 'Email', 'ann@example.com')
  await expect.poll(() => stopA(request, route.id)).toMatchObject({ serviceType: 'Retail', serviceCode: 'R-7', customerName: 'Ann Lee', phone: '+1 713 555 0100', email: 'ann@example.com' })
})

test('UC-14.10 custom fields of a destination are added and removed', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  const panel = await openStop(page, 'Stop A')
  await panel.getByLabel('Field name').fill('Gate code')
  await panel.getByLabel('Field value').fill('4711')
  await panel.getByRole('button', { name: 'Add field' }).click()
  await expect.poll(async () => (await stopA(request, route.id)).custom).toEqual([{ name: 'Gate code', value: '4711' }])
  await expect(panel).toContainText('4711')
  await panel.getByRole('button', { name: 'Remove field Gate code' }).click()
  await expect.poll(async () => (await stopA(request, route.id)).custom).toEqual([])
  await expect(panel).toContainText('No custom fields.')
})

test('UC-28.6 reported times show the time on site and feed the actuals', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  const panel = await openStop(page, 'Stop A')
  await expect(panel.getByText('Reported Visit Details')).toHaveCount(0)
  await panel.getByRole('combobox', { name: /^Status/ }).selectOption('done')
  await enter(page, 'Arrived At', '10:00')
  await enter(page, 'Departed At', '10:20')
  await expect.poll(() => stopA(request, route.id)).toMatchObject({ arrivedAt: 600, departedAt: 620 })
  // Twenty minutes where five were planned.
  await expect(panel).toContainText('20 min +15m')
  await page.getByRole('button', { name: 'Toggle route info' }).click()
  const service = info(page).getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Service', exact: true }) })
  await expect(service.getByRole('cell').nth(1)).toHaveText('0.3 h')
  await panel.getByRole('combobox', { name: /^Status/ }).selectOption('pending')
  await expect.poll(() => stopA(request, route.id)).toMatchObject({ arrivedAt: null, departedAt: null })
})

test('UC-28.7 leaving before arriving is refused', async ({ page, request, errors }) => {
  const route = await makeRoute(request, { stops: 1 })
  await backdoor(request, route).visit('Stop A', 'done', { arrivedAt: 600 })
  await openEditor(page, route)
  await openStop(page, 'Stop A')
  await enter(page, 'Departed At', '09:00')
  await expect(page.getByRole('alert')).toContainText('The driver cannot leave before arriving')
  expect((await stopA(request, route.id)).departedAt).toBeNull()
  errors.length = 0
})

test('UC-41.1 customer and crew are assigned from Route Properties and the Edit menu', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await openProperties(page)
  await properties(page).getByRole('button', { name: /^Customer/ }).click()
  await dialog(page, 'Assign Customer').getByRole('combobox').selectOption('Customer 0002')
  await confirm(page, 'Assign Customer', 'Save')
  await expect(properties(page)).toContainText('Customer 0002')
  await choose(page, 'Edit', 'Assign Crew')
  await dialog(page, 'Assign Crew').getByRole('combobox').selectOption('Crew 0001')
  await confirm(page, 'Assign Crew', 'Save')
  await expect.poll(() => getRoute(request, route.id)).toMatchObject({ customer: 'Customer 0002', crew: 'Crew 0001' })
})

test('UC-41.2 equipment types are ticked', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await openProperties(page)
  await properties(page).getByRole('button', { name: /^Equipment/ }).click()
  await dialog(page, 'Equipment Types').getByRole('checkbox', { name: 'Liftgate' }).check()
  await dialog(page, 'Equipment Types').getByRole('checkbox', { name: 'Ladder' }).check()
  await confirm(page, 'Equipment Types', 'Save')
  await expect(properties(page)).toContainText('Liftgate, Ladder')
  await expect.poll(async () => (await getRoute(request, route.id)).equipment).toEqual(['Liftgate', 'Ladder'])
})

test('UC-41.3 route custom data is edited in Route Properties', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await openProperties(page)
  await properties(page).getByLabel('Field name').fill('Region')
  await properties(page).getByLabel('Field value').fill('North')
  await properties(page).getByLabel('Field value').press('Enter')
  await expect.poll(async () => (await getRoute(request, route.id)).custom).toEqual([{ name: 'Region', value: 'North' }])
  await properties(page).getByRole('button', { name: 'Remove field Region' }).click()
  await expect.poll(async () => (await getRoute(request, route.id)).custom).toEqual([])
})

async function pair(request: Parameters<typeof makeRoute>[0]) {
  const tag = newTag()
  const routes: Route[] = []
  for (const n of [1, 2]) routes.push(await makeRoute(request, { name: `${tag}${n}`, stops: 1 }))
  return { tag, routes }
}
const selectAll = async (page: Page, tag: string) => {
  await openList(page, tag)
  await page.getByRole('checkbox', { name: 'Select all' }).check()
}

test('UC-41.4 one custom field is set or removed on many routes at once', async ({ page, request }) => {
  const { tag, routes } = await pair(request)
  await backdoor(request, routes[0]).patch({ custom: [{ name: 'Keep', value: 'me' }] })
  await selectAll(page, tag)
  await choose(page, 'Bulk Actions', 'Manage Custom Data')
  await dialog(page, 'Manage Custom Data').getByLabel('Field Name').fill('Region')
  await dialog(page, 'Manage Custom Data').getByLabel('Value (empty removes the field)').fill('North')
  await confirm(page, 'Manage Custom Data', 'Save')
  await expect.poll(async () => (await getRoute(request, routes[0].id)).custom).toEqual([{ name: 'Keep', value: 'me' }, { name: 'Region', value: 'North' }])
  await expect.poll(async () => (await getRoute(request, routes[1].id)).custom).toEqual([{ name: 'Region', value: 'North' }])

  await choose(page, 'Bulk Actions', 'Manage Custom Data')
  await dialog(page, 'Manage Custom Data').getByLabel('Field Name').fill('Region')
  await confirm(page, 'Manage Custom Data', 'Save')
  await expect.poll(async () => (await getRoute(request, routes[1].id)).custom).toEqual([])
})

test('UC-41.5 Route Info shows the load against the capacity of the vehicle', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Toggle route info' }).click()
  const table = info(page).getByRole('table', { name: 'Vehicle utilization' })
  await expect(table).toContainText('Assign a vehicle to see how full it is.')
  await backdoor(request, route).stop('Stop A', { cube: 120 })
  await backdoor(request, route).patch({ vehicle: 'Vehicle 0004' })
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Toggle route info' }).click()
  const cube = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Cube' }) })
  await expect(cube.getByRole('cell')).toHaveText(['100', '120', '120%'])
  await expect(cube.getByRole('cell').nth(2)).toHaveClass(/text-red-700/)
})

test('UC-41.6 a customer is assigned to many routes and shown in its column', async ({ page, request }) => {
  const { tag, routes } = await pair(request)
  await selectAll(page, tag)
  await choose(page, 'Bulk Actions', 'Assign Customer')
  await dialog(page, 'Assign Customer').getByRole('combobox').selectOption('Customer 0001')
  await confirm(page, 'Assign Customer', 'Save')
  for (const route of routes) await expect.poll(async () => (await getRoute(request, route.id)).customer).toBe('Customer 0001')
  await page.getByRole('button', { name: 'Clear Selection' }).click()
  await page.getByRole('button', { name: 'Columns' }).click()
  await page.getByRole('button', { name: 'Customer', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('columnheader', { name: 'Customer' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Customer 0001' })).toHaveCount(2)
})
