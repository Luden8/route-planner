// UC-05–09: creating routes, acting on them from the list, dispatch and lock.
import type { Page } from '@playwright/test'
import { allRoutes, backdoor, choose, confirm, dialog, expect, found, getRoute, inDays, makeRoute, newTag, openEditor, openList, row, rowMenu, stopsOf, test } from './fixtures'

const READY = { driver: 'Driver 0001', vehicle: 'Vehicle 0001' }
const select = async (page: Page, ...names: string[]) => {
  for (const name of names) await page.getByRole('checkbox', { name: `Select ${name}`, exact: true }).check()
}
const bulk = async (page: Page, item: string) => {
  await page.getByRole('button', { name: 'Bulk Actions' }).click()
  // The rows have buttons of the same names; the menu comes before the table.
  await page.getByRole('button', { name: item, exact: true }).first().click()
}
const planNew = async (page: Page) => {
  await page.getByRole('button', { name: 'Plan New Route' }).click()
  return dialog(page, 'Plan New Route')
}

/** Two routes under one tag, both selected in the list. */
async function pair(page: Page, request: Parameters<typeof makeRoute>[0], first: object = {}, second: object = {}) {
  const tag = newTag()
  const a = await makeRoute(request, { name: `${tag}a`, stops: 2, ...first })
  const b = await makeRoute(request, { name: `${tag}b`, stops: 2, ...second })
  const open = async () => {
    await openList(page, tag)
    await select(page, a.name, b.name)
  }
  return { tag, a, b, open }
}

test('UC-05.1 a new route opens in the editor, planned, with only its start', async ({ page, request }) => {
  const name = `${newTag()}created`
  await openList(page)
  const form = await planNew(page)
  await form.getByLabel('Route Name').fill(name)
  await form.getByLabel('Start Date').fill(inDays(1))
  await form.getByLabel('Start Time').fill('07:45')
  await form.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveCount(1)
  const created = (await allRoutes(request)).find((r) => r.name === name)!
  expect([created.status, created.date, created.startMinutes, created.destinations.length]).toEqual(['planned', inDays(1), 465, 1])
})

test('UC-05.2 a name is required and a blank one becomes New Route', async ({ page, request }) => {
  const count = (await allRoutes(request)).length
  await openList(page)
  const form = await planNew(page)
  await form.getByLabel('Route Name').fill('')
  await form.getByRole('button', { name: 'Create' }).click()
  await expect(form).toBeVisible()
  expect((await allRoutes(request)).length).toBe(count)

  await form.getByLabel('Route Name').fill('   ')
  await form.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'New Route' })).toBeVisible()
})

test('UC-05.3 Cancel and Escape create nothing', async ({ page, request }) => {
  const count = (await allRoutes(request)).length
  await openList(page)
  const form = await planNew(page)
  await form.getByRole('button', { name: 'Cancel' }).click()
  await expect(form).toHaveCount(0)
  await planNew(page)
  await page.keyboard.press('Escape')
  await expect(form).toHaveCount(0)
  await found(page, count)
})

test('UC-06.1 a route is renamed from its menu', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openList(page, route.name)
  await rowMenu(page, route.name, 'Rename')
  await dialog(page, 'Rename Route').getByLabel('Route Name').fill(`${route.name} renamed`)
  await confirm(page, 'Rename Route', 'Save')
  await expect(row(page, `${route.name} renamed`)).toBeVisible()
  await expect.poll(async () => (await getRoute(request, route.id)).name).toBe(`${route.name} renamed`)
})

test('UC-06.2 user, vehicle, facility and contract are assigned from the row menu', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openList(page, route.name)
  for (const [title, label, value] of [['Assign User', 'User', 'Driver 0002'], ['Assign Vehicle', 'Vehicle', 'Vehicle 0002'], ['Assign Facility', 'Facility', 'Facility 0002'], ['Assign Contract', 'Contract', 'Contract 0002']]) {
    await page.getByRole('button', { name: `Actions for ${route.name}` }).click()
    await page.getByRole('button', { name: title, exact: true }).last().click()
    await dialog(page, title).getByLabel(label).selectOption(value)
    await confirm(page, title, 'Save')
  }
  await expect.poll(() => getRoute(request, route.id)).toMatchObject({
    driver: 'Driver 0002', vehicle: 'Vehicle 0002', facility: 'Facility 0002', contract: 'Contract 0002',
  })
})

test('UC-06.3 the start date and time are changed', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openList(page, route.name)
  await rowMenu(page, route.name, 'Change Start Time')
  await dialog(page, 'Change Start Time').getByLabel('Start Date').fill(inDays(3))
  await dialog(page, 'Change Start Time').getByLabel('Start Time').fill('11:30')
  await confirm(page, 'Change Start Time', 'Save')
  await expect(row(page, route.name)).toContainText('11:30 AM')
  await expect.poll(async () => (await getRoute(request, route.id)).date).toBe(inDays(3))
})

test('UC-06.4 a missing user or vehicle is assigned from the cell', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openList(page, route.name)
  await row(page, route.name).getByRole('button', { name: 'Assign User', exact: true }).click()
  await dialog(page, 'Assign User').getByLabel('User').selectOption('Driver 0003')
  await confirm(page, 'Assign User', 'Save')
  await row(page, route.name).getByRole('button', { name: 'Assign Vehicle', exact: true }).click()
  await dialog(page, 'Assign Vehicle').getByLabel('Vehicle').selectOption('Vehicle 0003')
  await confirm(page, 'Assign Vehicle', 'Save')
  await expect(row(page, route.name)).toContainText('Driver 0003')
  await expect(row(page, route.name)).toContainText('Vehicle 0003')
})

test('UC-06.5 a blank new name is not saved', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openList(page, route.name)
  await rowMenu(page, route.name, 'Rename')
  await dialog(page, 'Rename Route').getByLabel('Route Name').fill('   ')
  await confirm(page, 'Rename Route', 'Save')
  await expect(row(page, route.name)).toBeVisible()
  expect((await getRoute(request, route.id)).name).toBe(route.name)
})

test('UC-06.6 a route is opened by its name, by Open and by Edit Route', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  const opened = () => expect(page.getByRole('heading', { level: 1, name: route.name })).toBeVisible()
  await openList(page, route.name)
  await page.getByRole('link', { name: route.name }).click()
  await opened()
  await openList(page, route.name)
  await row(page, route.name).getByRole('button', { name: 'Open', exact: true }).click()
  await opened()
  await openList(page, route.name)
  await rowMenu(page, route.name, 'Edit Route')
  await opened()
})

test('UC-07.1 dispatching from the row dates the route, without locking it or changing its status', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1, ...READY })
  await openList(page, route.name)
  await row(page, route.name).getByRole('button', { name: 'Dispatch', exact: true }).click()
  await expect.poll(async () => (await getRoute(request, route.id)).dispatchedAt).not.toBeNull()
  expect(await getRoute(request, route.id)).toMatchObject({ locked: false, status: 'planned' })
  await expect(row(page, route.name).getByRole('button', { name: 'Lock route' })).toBeVisible()
})

test('UC-07.2 dispatch is unavailable without a user or a vehicle, and says why; a lock does not stop it', async ({ page, request }) => {
  const tag = newTag()
  const cases = {
    'Assign a user first': await makeRoute(request, { name: `${tag}1`, stops: 1, vehicle: READY.vehicle }),
    'Assign a vehicle first': await makeRoute(request, { name: `${tag}2`, stops: 1, driver: READY.driver }),
  }
  const locked = await makeRoute(request, { name: `${tag}3`, stops: 1, ...READY })
  await backdoor(request, locked).lock()
  await openList(page, tag)
  for (const [reason, route] of Object.entries(cases)) {
    const button = row(page, route.name).getByRole('button', { name: 'Dispatch', exact: true })
    await expect(button).toBeDisabled()
    await expect(button).toHaveAttribute('title', reason)
  }
  await row(page, locked.name).getByRole('button', { name: 'Dispatch', exact: true }).click()
  await expect.poll(async () => (await getRoute(request, locked.id)).dispatchedAt).not.toBeNull()
  expect((await getRoute(request, locked.id)).locked).toBe(true)
})

test('UC-07.3 dispatch works from the row menu, the editor header and Operations', async ({ page, request }) => {
  const make = () => makeRoute(request, { stops: 1, ...READY })
  const sent = (id: string) => expect.poll(async () => (await getRoute(request, id)).dispatchedAt).not.toBeNull()
  const menu = await make()
  await openList(page, menu.name)
  await page.getByRole('button', { name: `Actions for ${menu.name}` }).click()
  await page.getByRole('button', { name: 'Dispatch', exact: true }).last().click()
  await sent(menu.id)

  const header = await make()
  await openEditor(page, header)
  await page.getByRole('button', { name: 'Dispatch', exact: true }).click()
  await sent(header.id)

  const operations = await make()
  await openEditor(page, operations)
  await page.getByRole('button', { name: 'Operations', exact: true }).click()
  await page.getByRole('navigation').getByRole('button', { name: 'Dispatch', exact: true }).click()
  await sent(operations.id)
})

test('UC-07.4 the dispatch is cancelled from the row menu and from the editor, leaving the lock', async ({ page, request }) => {
  const back = (id: string, locked: boolean) => expect.poll(() => getRoute(request, id)).toMatchObject({ dispatchedAt: null, locked })
  const listed = await makeRoute(request, { stops: 1, ...READY })
  await backdoor(request, listed).dispatch()
  await openList(page, listed.name)
  await rowMenu(page, listed.name, 'Cancel Dispatch')
  await back(listed.id, false)

  const edited = await makeRoute(request, { stops: 1, ...READY })
  await backdoor(request, edited).dispatch()
  await backdoor(request, edited).lock()
  await openEditor(page, edited)
  await page.getByRole('button', { name: 'Cancel Dispatch' }).click()
  await expect(page.getByRole('button', { name: 'Cancel Dispatch' })).toHaveCount(0)
  await back(edited.id, true)
})

test('UC-07.5 a dispatched route changes its user and vehicle but cannot lose them', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1, ...READY })
  await backdoor(request, route).dispatch()
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Driver 0001' }).click()
  await expect(page.getByRole('button', { name: 'Unassigned', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Driver 0002', exact: true }).click()
  await page.getByRole('button', { name: 'Vehicle 0001' }).click()
  await expect(page.getByRole('button', { name: 'Unassigned', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Vehicle 0002', exact: true }).click()
  await expect.poll(() => getRoute(request, route.id)).toMatchObject({ driver: 'Driver 0002', vehicle: 'Vehicle 0002' })
})

test('UC-08.1 rows are selected one by one or all at once, and cleared', async ({ page, request }) => {
  const { tag, a, b } = await pair(page, request)
  await openList(page, tag)
  await select(page, a.name)
  await expect(page.getByText('1 selected')).toBeVisible()
  await page.getByRole('checkbox', { name: 'Select all' }).check()
  await expect(page.getByText('2 selected')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: `Select ${b.name}` })).toBeChecked()
  await page.getByRole('button', { name: 'Clear Selection' }).click()
  await expect(page.getByRole('checkbox', { name: `Select ${b.name}` })).not.toBeChecked()
  await expect(page.getByText('selected')).toHaveCount(0)
})

test('UC-08.2 actions touch only the selected rows that are visible', async ({ page, request }) => {
  const { a, b, open } = await pair(page, request, {}, { date: inDays(5) })
  await open()
  await expect(page.getByText('2 selected')).toBeVisible()
  // The period filters out one of the two selected rows.
  await page.getByRole('button', { name: /^Start Date:/ }).click()
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await expect(page.getByText('1 selected')).toBeVisible()
  await bulk(page, 'Assign Facility')
  await dialog(page, 'Assign Facility').getByLabel('Facility').selectOption('Facility 0002')
  await confirm(page, 'Assign Facility', 'Save')
  await expect.poll(async () => (await getRoute(request, a.id)).facility).toBe('Facility 0002')
  expect((await getRoute(request, b.id)).facility).toBeNull()
})

test('UC-08.3 bulk dispatch says how many are skipped and why', async ({ page, request }) => {
  const { a, b, open } = await pair(page, request, READY)
  await open()
  await page.getByRole('button', { name: 'Dispatch', exact: true }).first().click()
  const box = dialog(page, 'Dispatch Routes')
  await expect(box).toContainText('Dispatch 1 of 2 routes?')
  await expect(box).toContainText('1 of 2 will be skipped: assign a user first (1)')
  await box.getByRole('button', { name: 'Dispatch', exact: true }).click()
  await expect.poll(async () => (await getRoute(request, a.id)).dispatchedAt).not.toBeNull()
  expect((await getRoute(request, b.id)).dispatchedAt).toBeNull()
})

test('UC-08.4 bulk reschedule moves every selected route', async ({ page, request }) => {
  const { a, b, open } = await pair(page, request)
  await open()
  await page.getByRole('button', { name: 'Reschedule' }).click()
  await dialog(page, 'Change Start Time').getByLabel('Start Date').fill(inDays(2))
  await dialog(page, 'Change Start Time').getByLabel('Start Time').fill('06:15')
  await confirm(page, 'Change Start Time', 'Save')
  for (const id of [a.id, b.id]) await expect.poll(() => getRoute(request, id)).toMatchObject({ date: inDays(2), startMinutes: 375 })
})

test('UC-08.5 bulk assignment of user, vehicle, facility and contract', async ({ page, request }) => {
  const { a, b, open } = await pair(page, request)
  await open()
  const values = { driver: ['Assign User', 'User', 'Driver 0004'], vehicle: ['Assign Vehicle', 'Vehicle', 'Vehicle 0004'], facility: ['Assign Facility', 'Facility', 'Facility 0001'], contract: ['Assign Contract', 'Contract', 'Contract 0001'] }
  for (const [title, label, value] of Object.values(values)) {
    await bulk(page, title)
    await dialog(page, title).getByLabel(label).selectOption(value)
    await confirm(page, title, 'Save')
  }
  const expected = Object.fromEntries(Object.entries(values).map(([key, [, , value]]) => [key, value]))
  for (const id of [a.id, b.id]) await expect.poll(() => getRoute(request, id)).toMatchObject(expected)
})

test('UC-08.6 bulk re-optimization asks first', async ({ page, request }) => {
  const { a, open } = await pair(page, request, { stops: 4 })
  await backdoor(request, a).order('Stop C', 'Stop A', 'Stop D', 'Stop B')
  const before = await stopsOf(request, a.id)
  await open()
  await bulk(page, 'Re-Optimize Routes')
  await expect(dialog(page, 'Re-Optimize Routes')).toContainText('2 of 2 routes')
  await confirm(page, 'Re-Optimize Routes', 'Cancel')
  expect(await stopsOf(request, a.id)).toEqual(before)
  await bulk(page, 'Re-Optimize Routes')
  await confirm(page, 'Re-Optimize Routes', 'Re-Optimize')
  await expect.poll(() => stopsOf(request, a.id)).not.toEqual(before)
})

test('UC-12.9 bulk re-optimization keeps to time windows', async ({ page, request }) => {
  const { a, open } = await pair(page, request, { stops: 4 })
  await backdoor(request, a).settings({ roundTrip: false })
  await backdoor(request, a).windows('Stop D', [540, 560])
  await open()
  await bulk(page, 'Re-Optimize Routes')
  await confirm(page, 'Re-Optimize Routes', 'Re-Optimize')
  await expect.poll(async () => (await stopsOf(request, a.id))[0]).toBe('Stop D')
})

test('UC-08.7 bulk reverse asks first and skips routes with visit reports', async ({ page, request }) => {
  const { a, b, open } = await pair(page, request)
  await backdoor(request, b).visit('Stop A', 'done')
  await open()
  await bulk(page, 'Reverse Routes')
  await expect(dialog(page, 'Reverse Routes')).toContainText('1 of 2 will be skipped: some destinations already have a visit status (1)')
  await confirm(page, 'Reverse Routes', 'Reverse')
  await expect.poll(() => stopsOf(request, a.id)).toEqual(['Stop B', 'Stop A'])
  expect(await stopsOf(request, b.id)).toEqual(['Stop A', 'Stop B'])
})

test('UC-08.8 a bulk copy is clean: planned, open, without reports and notes, with its windows', async ({ page, request }) => {
  const { tag, a, open } = await pair(page, request, READY)
  const api = backdoor(request, a)
  await api.windows('Stop A', [600, 660])
  await api.visit('Stop A', 'done')
  await api.note('Stop A', 'only here')
  await api.dispatch()
  await open()
  await bulk(page, 'Duplicate')
  await page.getByRole('button', { name: 'Clear Selection' }).click()
  await page.getByRole('textbox', { name: 'Search routes' }).fill(tag)
  await found(page, 4)
  const copy = (await allRoutes(request)).find((r) => r.name === `${a.name} (Duplicate)`)!
  expect(copy).toMatchObject({ status: 'planned', locked: false, dispatchedAt: null })
  expect(copy.destinations[1]).toMatchObject({ visitStatus: 'pending', notes: [], timeWindows: [{ from: 600, to: 660 }] })
})

test('UC-08.9 bulk removal asks first and keeps locked routes', async ({ page, request }) => {
  const { a, b, open } = await pair(page, request)
  await backdoor(request, a).lock()
  await open()
  await bulk(page, 'Remove Routes')
  await expect(dialog(page, 'Remove Routes')).toContainText('1 of 2 will be skipped: route is locked (1)')
  await confirm(page, 'Remove Routes', 'Remove')
  await expect(row(page, b.name)).toHaveCount(0)
  await expect(row(page, a.name)).toBeVisible()
  await expect.poll(async () => (await request.get(`/api/v1/routes/${b.id}`)).status()).toBe(404)
})

test('UC-08.10 an action that would skip everything cannot be confirmed', async ({ page, request }) => {
  const { a, b, open } = await pair(page, request)
  await backdoor(request, a).lock()
  await backdoor(request, b).lock()
  await open()
  await bulk(page, 'Remove Routes')
  await expect(dialog(page, 'Remove Routes').getByRole('button', { name: 'Remove' })).toBeDisabled()
})

test('UC-09.1 the lock in the row locks and unlocks', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openList(page, route.name)
  await page.getByRole('button', { name: 'Lock route' }).click()
  await expect.poll(async () => (await getRoute(request, route.id)).locked).toBe(true)
  await page.getByRole('button', { name: 'Unlock route' }).click()
  await expect.poll(async () => (await getRoute(request, route.id)).locked).toBe(false)
})

test('UC-09.2 a locked route cannot be renamed, reassigned, moved or removed, but its facility and contract change', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await backdoor(request, route).lock()
  await openList(page, route.name)
  for (const name of ['Assign User', 'Assign Vehicle']) await expect(row(page, route.name).getByRole('button', { name, exact: true })).toBeDisabled()
  await page.getByRole('button', { name: `Actions for ${route.name}` }).click()
  for (const name of ['Rename', 'Change Start Time', 'Remove Route', 'Insert Address']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeDisabled()
  }
  await page.getByRole('button', { name: 'Assign Contract', exact: true }).click()
  await dialog(page, 'Assign Contract').getByRole('combobox').selectOption('Contract 0002')
  await confirm(page, 'Assign Contract', 'Save')
  await rowMenu(page, route.name, 'Assign Facility')
  await dialog(page, 'Assign Facility').getByRole('combobox').selectOption('Facility 0002')
  await confirm(page, 'Assign Facility', 'Save')
  await expect.poll(() => getRoute(request, route.id)).toMatchObject({ contract: 'Contract 0002', facility: 'Facility 0002', locked: true })
})

test('UC-09.3 the editor of a locked route says so and blocks changes', async ({ page, request }) => {
  const route = await makeRoute(request)
  await backdoor(request, route).lock()
  await openEditor(page, route)
  await expect(page.getByRole('status')).toContainText('Route is locked.')
  await expect(page.getByRole('button', { name: 'Select multiple' })).toBeDisabled()
  await expect(page.locator('ol > li[draggable=true]')).toHaveCount(0)
  for (const [menu, item] of [['Insert', 'Destination (pick on map)'], ['Route', 'Re-Optimize'], ['Route', 'Reverse Route'], ['Route', 'Refresh Directions']]) {
    await page.getByRole('button', { name: menu, exact: true }).click()
    await expect(page.getByRole('button', { name: item, exact: true })).toBeDisabled()
    await page.keyboard.press('Escape')
  }
  await page.getByRole('button', { name: 'Route settings' }).click()
  await expect(dialog(page, 'Route Settings').getByLabel('Route Name')).toBeDisabled()
})

test('UC-09.4 a route is unlocked from the banner, the Edit menu and Route Properties', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  const api = backdoor(request, route)
  const unlocked = () => expect.poll(async () => (await getRoute(request, route.id)).locked).toBe(false)

  await api.lock()
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await unlocked()

  await api.lock()
  await openEditor(page, route)
  await choose(page, 'Edit', 'Unlock Route')
  await unlocked()

  await api.lock()
  await openEditor(page, route)
  await page.getByRole('button', { name: /Planned Duration/ }).click()
  await page.getByText('Locked — unlock').click()
  await unlocked()
})

test('UC-09.5 a locked route still changes status and is duplicated', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await backdoor(request, route).lock()
  await openEditor(page, route)
  await choose(page, 'Planned', 'Started')
  await expect.poll(async () => (await getRoute(request, route.id)).status).toBe('started')
  await choose(page, 'File', 'Duplicate Route')
  await expect.poll(async () => (await allRoutes(request)).filter((r) => r.name === `${route.name} (Duplicate)`).map((r) => r.locked)).toEqual([false])
})
