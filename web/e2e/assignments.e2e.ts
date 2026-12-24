// UC-62: the assignment dashboard, who or what each route is given to, day by day.
import type { APIRequestContext, Locator, Page } from '@playwright/test'
import { allRoutes, backdoor, dialog, expect, frame, getRoute, inDays, makeRoute, newTag, test, visit } from './fixtures'

const FAR = 400 // days ahead: routes there are no other test's, and Auto Assign touches nothing else

async function newDriver(request: APIRequestContext) {
  const name = `${newTag()}driver`
  expect((await request.post('/api/v1/directory/drivers', { data: { name } })).status()).toBe(201)
  return name
}

const board = (page: Page) => page.getByRole('region', { name: 'Assignments' })
const rowOf = (page: Page, name: string) => board(page).getByRole('row', { name, exact: true })
const chip = (page: Page, name: string) => board(page).getByRole('listitem', { name, exact: true })
/** The list of a long cell scrolls to a route; the browser reports that scroll a frame later, which closes a menu just opened. */
const drag = async (page: Page, name: string, to: Locator) => {
  await chip(page, name).scrollIntoViewIfNeeded()
  await frame(page)
  await chip(page, name).dragTo(to)
}
const open = async (page: Page, search?: string) => {
  await visit(page, '/#/assignments')
  await expect(page.getByRole('heading', { level: 1, name: 'Assignment Dashboard' })).toBeVisible()
  if (search) await page.getByLabel('Search').fill(search)
}
const show = async (page: Page, from: string, to: string) => {
  await page.getByLabel('From', { exact: true }).fill(from)
  await page.getByLabel('To', { exact: true }).fill(to)
  await page.getByRole('button', { name: 'Apply' }).click()
}

test('UC-62.1 the dashboard has a column for each of seven days from today and the routes without a user at the bottom', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  const later = await makeRoute(request, { stops: 1, date: inDays(3) })
  const beyond = await makeRoute(request, { stops: 1, date: inDays(9) })
  await visit(page, '/#/routes')
  await page.getByRole('link', { name: 'Assignments' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Assignment Dashboard' })).toBeVisible()
  await expect(board(page).getByRole('columnheader')).toHaveCount(8)
  await expect(board(page).getByRole('columnheader', { name: /\d/ }).first()).toHaveAttribute('aria-current', 'date')
  await expect(board(page).locator('th[aria-current="date"]')).toHaveCount(1)
  await expect(page.getByRole('tab', { name: 'Users' })).toHaveAttribute('aria-selected', 'true')
  await expect(rowOf(page, 'Unassigned').getByRole('listitem', { name: route.name })).toBeVisible()
  await expect(rowOf(page, 'Unassigned').getByRole('listitem', { name: later.name })).toBeVisible()
  await expect(chip(page, beyond.name)).toHaveCount(0)

  await show(page, inDays(9), inDays(10))
  await expect(board(page).getByRole('columnheader')).toHaveCount(3)
  await expect(chip(page, beyond.name)).toBeVisible()
  await expect(chip(page, route.name)).toHaveCount(0)
  await page.getByLabel('To', { exact: true }).fill(inDays(17))
  await expect(page.getByRole('alert')).toHaveText('Choose from one to 7 days')
  await expect(page.getByRole('button', { name: 'Apply' })).toBeDisabled()
})

test('UC-62.2 dragging a route onto a user asks first, then gives it; Cancel leaves it', async ({ page, request }) => {
  const driver = await newDriver(request)
  const route = await makeRoute(request, { stops: 1 })
  await open(page, driver)
  await drag(page, route.name, rowOf(page, driver))
  await expect(dialog(page, 'Assign Route')).toContainText(`Give ${route.name} to ${driver}?`)
  await dialog(page, 'Assign Route').getByRole('button', { name: 'Cancel' }).click()
  expect((await getRoute(request, route.id)).driver).toBeNull()

  await drag(page, route.name, rowOf(page, driver))
  await dialog(page, 'Assign Route').getByRole('button', { name: 'Assign', exact: true }).click()
  await expect(rowOf(page, driver).getByRole('listitem', { name: route.name })).toBeVisible()
  await expect(rowOf(page, 'Unassigned').getByRole('listitem', { name: route.name })).toHaveCount(0)
  await expect.poll(async () => (await getRoute(request, route.id)).driver).toBe(driver)

  // Dropped on Unassigned, it is taken off again.
  await drag(page, route.name, rowOf(page, 'Unassigned'))
  await expect(dialog(page, 'Assign Route')).toContainText('Take the user off')
  await dialog(page, 'Assign Route').getByRole('button', { name: 'Unassign' }).click()
  await expect.poll(async () => (await getRoute(request, route.id)).driver).toBeNull()
})

test('UC-62.3 Vehicles and Facilities are rows too, and a position is clicked to choose a route of its day', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  const other = await makeRoute(request, { stops: 1, date: inDays(1) })
  await open(page)
  await page.getByRole('tab', { name: 'Vehicles' }).click()
  await expect(board(page).getByRole('columnheader', { name: 'Vehicles' })).toBeVisible()
  await page.getByLabel('Search').fill('Vehicle 0002')
  await page.getByRole('button', { name: new RegExp(`^Assign a route to Vehicle 0002 on`) }).first().click()
  const picker = dialog(page, 'Assign Route to Vehicle 0002')
  await expect(picker.getByRole('option', { name: other.name })).toHaveCount(0) // the first day is today
  await picker.getByLabel('Route').selectOption({ label: route.name })
  await picker.getByRole('button', { name: 'Assign', exact: true }).click()
  await expect.poll(async () => (await getRoute(request, route.id)).vehicle).toBe('Vehicle 0002')
  await expect(rowOf(page, 'Vehicle 0002').getByRole('listitem', { name: route.name })).toBeVisible()

  await page.getByRole('tab', { name: 'Facilities' }).click()
  await page.getByLabel('Search').fill('')
  const facility = (await (await request.get('/api/v1/directory')).json()).facilities[0] as string
  await drag(page, other.name, rowOf(page, facility))
  await dialog(page, 'Assign Route').getByRole('button', { name: 'Assign', exact: true }).click()
  await expect.poll(async () => (await getRoute(request, other.id)).facility).toBe(facility)
  await expect.poll(async () => (await getRoute(request, route.id)).facility).toBeNull()
})

test('UC-62.4 a locked route cannot be given to a user, a dispatched one cannot be left without, a facility can still be set', async ({ page, request }) => {
  const driver = await newDriver(request)
  const locked = await makeRoute(request, { stops: 1 })
  await backdoor(request, locked).lock()
  const sent = await makeRoute(request, { stops: 1, driver: 'Driver 0001', vehicle: 'Vehicle 0001' })
  await backdoor(request, sent).dispatch()
  await open(page, driver)
  await drag(page, locked.name, rowOf(page, driver))
  await expect(dialog(page, 'Assign Route').getByRole('alert')).toHaveText('Route is locked')
  await expect(dialog(page, 'Assign Route').getByRole('button', { name: 'Assign', exact: true })).toBeDisabled()
  await dialog(page, 'Assign Route').getByRole('button', { name: 'Cancel' }).click()

  await page.getByLabel('Search').fill('Driver 0001')
  await drag(page, sent.name, rowOf(page, 'Unassigned'))
  await expect(dialog(page, 'Assign Route').getByRole('alert')).toHaveText('A dispatched route needs a user')
  await dialog(page, 'Assign Route').getByRole('button', { name: 'Cancel' }).click()
  expect((await getRoute(request, sent.id)).driver).toBe('Driver 0001')

  await page.getByRole('tab', { name: 'Facilities' }).click()
  const facility = (await (await request.get('/api/v1/directory')).json()).facilities[0] as string
  await page.getByLabel('Search').fill('')
  await drag(page, locked.name, rowOf(page, facility))
  await dialog(page, 'Assign Route').getByRole('button', { name: 'Assign', exact: true }).click()
  await expect.poll(async () => (await getRoute(request, locked.id)).facility).toBe(facility)
})

test('UC-62.5 the menu of a route on the dashboard has its actions', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await open(page)
  await chip(page, route.name).scrollIntoViewIfNeeded()
  await frame(page)
  await page.getByRole('button', { name: `Actions of ${route.name}` }).click()
  for (const item of ['Edit Route', 'Rename', 'Assign User', 'Assign Vehicle', 'Dispatch']) await expect(page.getByRole('button', { name: item, exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Rename', exact: true }).click()
  const renamed = `${route.name} renamed`
  await dialog(page, 'Rename Route').getByRole('textbox').fill(renamed)
  await dialog(page, 'Rename Route').getByRole('button', { name: 'Save' }).click()
  await expect(chip(page, renamed)).toBeVisible()
  await chip(page, renamed).getByRole('button', { name: renamed, exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`#/routes/${route.id}`))
})

test('UC-62.6 Auto Assign shows who would get which route, and gives them evenly', async ({ page, request }) => {
  const made = [
    await makeRoute(request, { stops: 1, date: inDays(FAR), startMinutes: 480 }),
    await makeRoute(request, { stops: 1, date: inDays(FAR), startMinutes: 540 }),
    await makeRoute(request, { stops: 1, date: inDays(FAR), startMinutes: 600 }),
  ]
  const names = ((await (await request.get('/api/v1/directory')).json()).drivers as string[])
  await open(page)
  await show(page, inDays(FAR), inDays(FAR))
  await page.getByRole('button', { name: 'Auto Assign' }).click()
  const panel = dialog(page, 'Auto Assignment')
  await expect(panel.getByRole('columnheader')).toHaveText(['Route', 'Date', 'Status', 'User'])
  for (const [i, route] of made.entries()) await expect(panel.getByRole('row', { name: new RegExp(route.name) })).toContainText(names[i])
  await panel.getByRole('button', { name: 'Assign', exact: true }).click()
  for (const [i, route] of made.entries()) await expect.poll(async () => (await getRoute(request, route.id)).driver).toBe(names[i])
  await page.getByRole('button', { name: 'Auto Assign' }).click()
  await expect(dialog(page, 'Auto Assignment')).toContainText('Nothing to assign')
  await expect(dialog(page, 'Auto Assignment').getByRole('button', { name: 'Assign', exact: true })).toBeDisabled()
})

test.afterEach(async ({ request }) => {
  for (const r of await allRoutes(request)) if (r.date >= inDays(FAR)) await request.delete(`/api/v1/routes/${r.id}`)
})
