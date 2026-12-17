// UC-16–20, UC-25 and UC-26: settings, status, summary, assignments, destination actions, undo.
import type { Page } from '@playwright/test'
import { allRoutes, backdoor, choose, confirm, dialog, expect, getRoute, getSchedule, inDays, listed, makeRoute, openEditor, openList, openStop, row, rowMenu, stopMenu, stopRow, stopsOf, test } from './fixtures'

const READY = { driver: 'Driver 0001', vehicle: 'Vehicle 0001' }
const ABCD = ['Stop A', 'Stop B', 'Stop C', 'Stop D']
const ZIGZAG = ['Stop C', 'Stop A', 'Stop D', 'Stop B']
type Request = Parameters<typeof makeRoute>[0]

const order = (request: Request, id: string, expected: string[]) => expect.poll(() => stopsOf(request, id)).toEqual(expected)
const statuses = (request: Request, id: string) => async () => (await getRoute(request, id)).destinations.slice(1).map((d) => d.visitStatus)
const settings = (page: Page) => dialog(page, 'Route Settings')
const save = (page: Page) => settings(page).getByRole('button', { name: 'Save' }).click()
const flip = (page: Page, name: string) => settings(page).getByRole('switch', { name }).click()
const saved = (request: Request, id: string) => async () => (await getRoute(request, id)).settings
const info = (page: Page) => page.getByRole('region', { name: 'Route Info' })
const metric = (page: Page, label: string) =>
  info(page).getByRole('row').filter({ has: page.getByRole('rowheader', { name: label, exact: true }) }).getByRole('cell')
const properties = (page: Page) => page.getByRole('region', { name: 'Route Properties' })
const duration = (request: Request, id: string) => async () => (await getSchedule(request, id)).durationMin
const openSettings = async (page: Page, request: Request, options: Parameters<typeof makeRoute>[1] = { stops: 2 }) => {
  const route = await makeRoute(request, options)
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Route settings' }).click()
  return route
}
const editMenu = async (page: Page, item: string) => {
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByRole('navigation').getByRole('button', { name: item, exact: true }).click()
}
const menuItem = (page: Page, name: string) => page.getByRole('menu').getByRole('button', { name, exact: true })
const undo = (page: Page) => page.getByRole('button', { name: 'Undo reorder' })
const redo = (page: Page) => page.getByRole('button', { name: 'Redo reorder' })

const endAt = (page: Page, end: 'any address' | 'departure address (round trip)' | 'last address') =>
  settings(page).getByRole('radio', { name: `End route at ${end}` })

test('UC-16.1 settings open from the map and from Edit and are saved', async ({ page, request }) => {
  const route = await openSettings(page, request)
  await endAt(page, 'any address').check()
  await save(page)
  await expect(settings(page)).toHaveCount(0)
  await expect.poll(saved(request, route.id)).toMatchObject({ roundTrip: false })
  await editMenu(page, 'Open Route Settings')
  await expect(endAt(page, 'any address')).toBeChecked()
})

test('UC-16.2 Cancel, the cross and Escape discard', async ({ page, request }) => {
  const route = await openSettings(page, request)
  const discard = [
    () => settings(page).getByRole('button', { name: 'Cancel' }).click(),
    () => settings(page).getByRole('button', { name: 'Close' }).click(),
    () => page.keyboard.press('Escape'),
  ]
  for (const [i, close] of discard.entries()) {
    if (i) await page.getByRole('button', { name: 'Route settings' }).click()
    await endAt(page, 'any address').check()
    await close()
    await expect(settings(page)).toHaveCount(0)
  }
  expect((await getRoute(request, route.id)).settings.roundTrip).toBe(true)
})

test('UC-16.3 name, user, vehicle, facility, date and time are changed in settings', async ({ page, request }) => {
  const route = await openSettings(page, request)
  await settings(page).getByLabel('Route Name').first().fill(`${route.name} set`)
  await settings(page).getByRole('combobox', { name: 'User' }).selectOption('Driver 0004')
  await settings(page).getByRole('combobox', { name: 'Vehicle' }).selectOption('Vehicle 0004')
  await settings(page).getByRole('combobox', { name: 'Facility' }).selectOption('Facility 0002')
  await settings(page).getByLabel('Route Start Date').fill(inDays(4))
  await settings(page).getByLabel('Route Start Time').fill('13:20')
  await save(page)
  await expect(page.getByRole('heading', { level: 1, name: `${route.name} set` })).toBeVisible()
  await expect.poll(() => getRoute(request, route.id)).toMatchObject({
    driver: 'Driver 0004', vehicle: 'Vehicle 0004', facility: 'Facility 0002', date: inDays(4), startMinutes: 800,
  })
})

test('UC-16.4 the stops are reordered only by the save that switches optimization on', async ({ page, request }) => {
  const route = await makeRoute(request)
  await backdoor(request, route).order(...ZIGZAG)
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Route settings' }).click()
  await endAt(page, 'any address').check()
  await save(page)
  await expect.poll(saved(request, route.id)).toMatchObject({ roundTrip: false })
  expect(await stopsOf(request, route.id)).toEqual(ZIGZAG)

  await page.getByRole('button', { name: 'Route settings' }).click()
  await flip(page, 'Enable Optimization')
  await save(page)
  await expect.poll(async () => (await stopsOf(request, route.id)).join()).not.toBe(ZIGZAG.join())
})

test('UC-16.5 a round trip adds the way back to the distance', async ({ page, request }) => {
  const route = await openSettings(page, request)
  const round = (await getSchedule(request, route.id)).distanceKm
  await endAt(page, 'any address').check()
  await save(page)
  await expect.poll(async () => (await getSchedule(request, route.id)).distanceKm).toBeLessThan(round * 0.8)
})

test('UC-16.6 ending at the last address keeps the last stop in place', async ({ page, request }) => {
  await openSettings(page, request, { stops: 3 })
  await endAt(page, 'last address').check()
  await save(page)
  await expect(page.locator('ol > li[draggable=true]')).toHaveCount(2)
})

test('UC-16.7 travel mode and slowdowns change the planned duration', async ({ page, request }) => {
  const route = await openSettings(page, request)
  let before = await duration(request, route.id)()
  const longer = async () => {
    await save(page)
    await expect.poll(duration(request, route.id)).toBeGreaterThan(before)
    before = await duration(request, route.id)()
    await page.getByRole('button', { name: 'Route settings' }).click()
  }
  await settings(page).getByLabel('Travel Mode').selectOption('walking')
  await longer()
  await settings(page).getByRole('slider', { name: 'Travel Time Slowdown' }).fill('50')
  await longer()
  await settings(page).getByRole('slider', { name: 'Service Time Slowdown' }).fill('100')
  await longer()
})

test('UC-16.8 one service time is set for every stop but the start', async ({ page, request }) => {
  const route = await openSettings(page, request)
  await flip(page, 'Override service time')
  await settings(page).getByLabel('Service Time, minutes').fill('20')
  await save(page)
  await expect.poll(saved(request, route.id)).toMatchObject({ serviceOverrideSeconds: 1200 })
  const panel = await openStop(page, 'Stop A')
  await expect(panel.getByLabel('Time On Site')).toHaveValue('20 min')
  await expect(panel).toContainText('The route overrides service time')
  const { arrivals, departures } = await getSchedule(request, route.id)
  expect(departures[0]).toBe(arrivals[0])
})

test('UC-16.21 the fine-tuning sliders decide whether re-optimization saves kilometres or waiting', async ({ page, request }) => {
  // Stop A is on the way to Stop B but opens only at noon: going to B first spends part of the wait driving.
  const route = await makeRoute(request, { stops: 2 })
  const api = backdoor(request, route)
  await api.settings({ roundTrip: false })
  await api.windows('Stop A', [720, 780])
  await openEditor(page, route)
  const tune = async (distance: string, travel: string, wait: string) => {
    await page.getByRole('button', { name: 'Route settings' }).click()
    await settings(page).getByRole('slider', { name: 'Prioritize Distance' }).fill(distance)
    await settings(page).getByRole('slider', { name: 'Prioritize Travel Time' }).fill(travel)
    await settings(page).getByRole('slider', { name: 'Prioritize Wait Time' }).fill(wait)
    await save(page)
    await expect(settings(page)).toHaveCount(0)
    await choose(page, 'Route', 'Re-Optimize')
  }
  await tune('100', '0', '0')
  await expect.poll(saved(request, route.id)).toMatchObject({ priorityDistance: 100, priorityTravel: 0, priorityWait: 0 })
  await order(request, route.id, ['Stop A', 'Stop B'])
  await tune('0', '0', '100')
  await expect.poll(saved(request, route.id)).toMatchObject({ priorityDistance: 0, priorityWait: 100 })
  await order(request, route.id, ['Stop B', 'Stop A'])
})

const startOf = (request: Request, id: string) => async () => (await getRoute(request, id)).startMinutes

test('UC-16.13 a flexible start time keeps its range, filled in from the start time', async ({ page, request }) => {
  const route = await openSettings(page, request)
  await flip(page, 'Flexible Start Time')
  await expect(settings(page).getByLabel('Earliest Route Start Time')).toHaveValue('09:00')
  await expect(settings(page).getByLabel('Latest Route Start Time')).toHaveValue('11:00')
  await settings(page).getByLabel('Earliest Route Start Time').fill('08:00')
  await settings(page).getByLabel('Latest Route Start Time').fill('12:00')
  await save(page)
  await expect.poll(saved(request, route.id)).toMatchObject({ flexibleStart: true, startEarliest: 480, startLatest: 720 })
  await page.getByRole('button', { name: 'Route settings' }).click()
  await expect(settings(page).getByLabel('Earliest Route Start Time')).toHaveValue('08:00')
  await flip(page, 'Flexible Start Time')
  await expect(settings(page).getByLabel('Earliest Route Start Time')).toHaveCount(0)
})

test('UC-16.14 re-optimize moves a flexible start so nobody waits for a window to open', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  const api = backdoor(request, route)
  await api.windows('Stop A', [600, 660])
  await api.settings({ roundTrip: false, flexibleStart: true, startEarliest: 480, startLatest: 720 })
  const waiting = (await getSchedule(request, route.id)).durationMin
  await openEditor(page, route)
  await choose(page, 'Route', 'Re-Optimize')
  // The window opens at 10:00 and the first stop is a few minutes away.
  await expect.poll(startOf(request, route.id)).toBeGreaterThan(590)
  expect(await startOf(request, route.id)()).toBeLessThanOrEqual(600)
  expect((await getSchedule(request, route.id)).durationMin).toBeLessThan(waiting - 20)
  await expect(stopRow(page, 'Stop A').getByText('Late', { exact: true })).toHaveCount(0)
})

test('UC-16.15 a flexible start never makes a stop late when it can be avoided', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2, startMinutes: 12 * 60 })
  const api = backdoor(request, route)
  await api.windows('Stop A', [480, 500])
  await api.settings({ roundTrip: false, flexibleStart: true, startEarliest: 420, startLatest: 720 })
  await openEditor(page, route)
  await expect(stopRow(page, 'Stop A').getByText('Late', { exact: true })).toBeVisible()
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(startOf(request, route.id)).toBeLessThan(500)
  await expect(stopRow(page, 'Stop A').getByText('Late', { exact: true })).toHaveCount(0)
})

test('UC-16.16 without time windows a flexible start is the earliest', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await backdoor(request, route).settings({ flexibleStart: true, startEarliest: 450, startLatest: 720 })
  await openEditor(page, route)
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(startOf(request, route.id)).toBe(450)
})

test('UC-16.17 a range that runs backwards cannot be saved', async ({ page, request }) => {
  const route = await openSettings(page, request)
  await flip(page, 'Flexible Start Time')
  await settings(page).getByLabel('Latest Route Start Time').fill('08:00')
  await expect(settings(page)).toContainText('The earliest start must not be later than the latest')
  await expect(settings(page).getByRole('button', { name: 'Save' })).toBeDisabled()
  await settings(page).getByLabel('Latest Route Start Time').fill('09:30')
  await save(page)
  await expect.poll(saved(request, route.id)).toMatchObject({ flexibleStart: true, startEarliest: 540, startLatest: 570 })
})

test('UC-16.18 with the flexible start off the start time stays as it is', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  const api = backdoor(request, route)
  await api.windows('Stop A', [600, 660])
  await api.settings({ flexibleStart: false, startEarliest: 450, startLatest: 720 })
  const before = (await getSchedule(request, route.id)).durationMin
  await openEditor(page, route)
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(async () => (await getSchedule(request, route.id)).durationMin).toBeLessThan(before)
  expect(await startOf(request, route.id)()).toBe(540)
})

test('UC-16.19 pre-trip and post-trip time shift the stops and lengthen the route', async ({ page, request }) => {
  const route = await openSettings(page, request)
  const before = await getSchedule(request, route.id)
  await settings(page).getByLabel('Pre-trip time, minutes').fill('9999')
  await expect(settings(page).getByLabel('Pre-trip time, minutes')).toHaveValue('720')
  await settings(page).getByLabel('Pre-trip time, minutes').fill('30')
  await settings(page).getByLabel('Post-trip time, minutes').fill('15')
  await save(page)
  await expect.poll(saved(request, route.id)).toMatchObject({ preTripMinutes: 30, postTripMinutes: 15 })
  const after = await getSchedule(request, route.id)
  expect(after.arrivals[0]).toBe(before.arrivals[0])
  expect(after.arrivals[1]).toBe(before.arrivals[1] + 30)
  expect(after.durationMin).toBeCloseTo(before.durationMin + 45)
  await page.getByRole('button', { name: 'Route settings' }).click()
  await expect(settings(page).getByLabel('Post-trip time, minutes')).toHaveValue('15')
})

test('UC-16.20 pre-trip time can make a stop late', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  const api = backdoor(request, route)
  await api.windows('Stop A', [540, 560])
  await openEditor(page, route)
  await expect(stopRow(page, 'Stop A').getByText('Late', { exact: true })).toHaveCount(0)
  await api.settings({ preTripMinutes: 30 })
  await page.reload()
  await expect(stopRow(page, 'Stop A').getByText('Late', { exact: true })).toBeVisible()
})

test('UC-16.9 the distance unit is used in Route Info', async ({ page, request }) => {
  await openSettings(page, request)
  await settings(page).getByLabel('Distance Unit').selectOption('mi')
  await save(page)
  await choose(page, 'View', 'Route Info')
  await expect(metric(page, 'Distance').first()).toHaveText(/ mi$/)
})

test('UC-16.10 driving restrictions are saved, with a note that they have no effect yet', async ({ page, request }) => {
  const route = await openSettings(page, request)
  await expect(settings(page)).toContainText('The rest is only saved for now.')
  const before = await duration(request, route.id)()
  await settings(page).getByLabel('Directions', { exact: true }).selectOption('distance')
  await flip(page, 'Avoid Highways')
  await flip(page, 'Avoid Tolls')
  await settings(page).getByLabel('U-turns').selectOption('forbid')
  await save(page)
  await expect.poll(saved(request, route.id)).toMatchObject({ directionsBias: 'distance', avoidHighways: true, avoidTolls: true, uTurns: 'forbid' })
  expect(await duration(request, route.id)()).toBe(before)
})

test('UC-16.11 on a locked route settings are read only and cannot be saved', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await backdoor(request, route).lock()
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Route settings' }).click()
  await expect(endAt(page, 'any address')).toBeDisabled()
  await expect(settings(page).getByRole('button', { name: 'Save' })).toBeDisabled()
  await expect(settings(page).getByRole('status')).toHaveText('Route is locked')
})

test('UC-16.12 a dispatched route cannot lose its user or vehicle in settings', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1, ...READY })
  await backdoor(request, route).dispatch()
  await backdoor(request, route).lock(false)
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Route settings' }).click()
  for (const [name, empty] of [['User', 'No user'], ['Vehicle', 'No vehicle']]) {
    await expect(settings(page).getByRole('combobox', { name }).getByRole('option', { name: empty })).toBeDisabled()
  }
})

test('UC-17.1 Completed marks pending stops done and keeps failed and skipped', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 3 })
  await backdoor(request, route).visit('Stop B', 'failed')
  await backdoor(request, route).visit('Stop C', 'skipped')
  await openEditor(page, route)
  await choose(page, 'Started', 'Completed')
  await expect.poll(statuses(request, route.id)).toEqual(['done', 'failed', 'skipped'])
  await expect(stopRow(page, 'Stop A')).toContainText('Done')
})

test('UC-17.2 Started and Paused keep the visit marks', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await backdoor(request, route).visit('Stop A', 'done')
  await openEditor(page, route)
  await choose(page, 'Started', 'Paused')
  await expect.poll(async () => (await getRoute(request, route.id)).status).toBe('paused')
  await choose(page, 'Paused', 'Started')
  await expect.poll(async () => (await getRoute(request, route.id)).status).toBe('started')
  expect(await statuses(request, route.id)()).toEqual(['done', 'pending'])
})

test('UC-17.3 Planned asks before clearing the marks, and Cancel keeps them', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await backdoor(request, route).visit('Stop A', 'done')
  await openEditor(page, route)
  await choose(page, 'Started', 'Planned')
  await expect(dialog(page, 'Clear Visit Statuses')).toContainText('clears the visit status of 1 destinations')
  await confirm(page, 'Clear Visit Statuses', 'Cancel')
  expect(await statuses(request, route.id)()).toEqual(['done', 'pending'])
  await choose(page, 'Started', 'Planned')
  await confirm(page, 'Clear Visit Statuses', 'Change Status')
  await expect.poll(statuses(request, route.id)).toEqual(['pending', 'pending'])
  await expect.poll(async () => (await getRoute(request, route.id)).status).toBe('planned')
})

test('UC-17.4 Planned without marks changes at once', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await backdoor(request, route).status('paused')
  await openEditor(page, route)
  await choose(page, 'Paused', 'Planned')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect.poll(async () => (await getRoute(request, route.id)).status).toBe('planned')
})

test('UC-18.1 Route Properties open from the route row and from View', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await page.getByRole('button', { name: /Planned Duration/ }).click()
  await expect(properties(page)).toContainText(route.name)
  await properties(page).getByRole('button', { name: 'Close panel' }).click()
  await expect(properties(page)).toHaveCount(0)
  await choose(page, 'View', 'Route Properties')
  await expect(properties(page)).toBeVisible()
})

test('UC-18.2 properties rename, reschedule, assign, change status and lock', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await page.getByRole('button', { name: /Planned Duration/ }).click()
  const edit = async (button: string, title: string, fill: () => Promise<unknown>) => {
    await properties(page).getByRole('button', { name: button, exact: true }).click()
    await fill()
    await confirm(page, title, 'Save')
  }
  await edit('Route Name', 'Rename Route', () => dialog(page, 'Rename Route').getByLabel('Route Name').fill(`${route.name} props`))
  await edit('Scheduled For', 'Change Start Time', () => dialog(page, 'Change Start Time').getByLabel('Start Time').fill('15:00'))
  await edit('User', 'Assign User', () => dialog(page, 'Assign User').getByLabel('User').selectOption('Driver 0001'))
  await edit('Vehicle', 'Assign Vehicle', () => dialog(page, 'Assign Vehicle').getByLabel('Vehicle').selectOption('Vehicle 0001'))
  await edit('Facility', 'Assign Facility', () => dialog(page, 'Assign Facility').getByLabel('Facility').selectOption('Facility 0001'))
  await edit('Contract', 'Assign Contract', () => dialog(page, 'Assign Contract').getByLabel('Contract').selectOption('Contract 0001'))
  await properties(page).getByRole('button', { name: 'Planned' }).click()
  await page.getByRole('button', { name: 'Paused', exact: true }).click()
  await properties(page).getByText('Unlocked — lock').click()
  await expect.poll(() => getRoute(request, route.id)).toMatchObject({
    name: `${route.name} props`, startMinutes: 900, driver: 'Driver 0001', vehicle: 'Vehicle 0001', facility: 'Facility 0001', contract: 'Contract 0001', status: 'paused', locked: true,
  })
})

test('UC-18.3 on a locked route properties are disabled except facility, customer and contract; the lock opens', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await backdoor(request, route).lock()
  await openEditor(page, route)
  await page.getByRole('button', { name: /Planned Duration/ }).click()
  const field = (name: string) => properties(page).getByRole('button', { name, exact: true })
  for (const name of ['Route Name', 'Scheduled For', 'User', 'Vehicle']) await expect(field(name)).toBeDisabled()
  for (const name of ['Facility', 'Customer', 'Contract']) await expect(field(name)).toBeEnabled()
  await properties(page).getByText('Locked — unlock').click()
  await expect(field('User')).toBeEnabled()
})

test('UC-18.4 Route Info shows the run and plan against actual', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 4 })
  await backdoor(request, route).visit('Stop A', 'done')
  await openEditor(page, route)
  await choose(page, 'View', 'Route Info')
  for (const text of ['Route Status', 'Route Start Time', 'Predicted End Time']) await expect(info(page)).toContainText(text)
  await expect(info(page)).toContainText('Progress25%')
  await expect(metric(page, 'Destinations Count')).toHaveText(['4', '1', '25%'])
  for (const label of ['Distance', 'Travel', 'Revenue', 'Weight']) await expect(metric(page, label)).toHaveCount(3)
})

test('UC-18.5 Route Info rows are chosen with the gear', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await choose(page, 'View', 'Route Info')
  await info(page).getByRole('button', { name: 'Choose columns' }).click()
  await dialog(page, 'Display Columns').getByRole('checkbox', { name: 'Cube' }).uncheck()
  await dialog(page, 'Display Columns').getByRole('button', { name: 'Apply' }).click()
  await expect(info(page).getByRole('rowheader', { name: 'Cube', exact: true })).toHaveCount(0)
  await expect(info(page).getByRole('rowheader', { name: 'Weight', exact: true })).toBeVisible()
})

test('UC-18.6 Route Info opens from View and the edge arrow and closes with the cross', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await choose(page, 'View', 'Route Info')
  await info(page).getByRole('button', { name: 'Close panel' }).click()
  await expect(info(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Toggle route info' }).click()
  await expect(info(page)).toBeVisible()
  await choose(page, 'View', 'Route Info')
  await expect(info(page)).toHaveCount(0)
})

test('UC-18.7 an end after midnight is marked as the next day', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2, startMinutes: 23 * 60 + 55 })
  await openEditor(page, route)
  await choose(page, 'View', 'Route Info')
  await expect(info(page)).toContainText(/\+1d 12:\d\d AM/)
})

test('UC-19.1 header buttons assign at once and Unassigned clears', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await choose(page, 'Assign User', 'Driver 0003')
  await choose(page, 'Assign Vehicle', 'Vehicle 0003')
  await choose(page, 'Assign Facility', 'Facility 0002')
  await choose(page, 'Assign Contract', 'Contract 0002')
  await expect.poll(() => getRoute(request, route.id)).toMatchObject({
    driver: 'Driver 0003', vehicle: 'Vehicle 0003', facility: 'Facility 0002', contract: 'Contract 0002',
  })
  await choose(page, 'Driver 0003', 'Unassigned')
  await expect.poll(async () => (await getRoute(request, route.id)).driver).toBeNull()
})

test('UC-19.2 the Edit menu assigns and reschedules', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  const assign = async (item: string, title: string, label: string, value: string) => {
    await editMenu(page, item)
    await dialog(page, title).getByLabel(label).selectOption(value)
    await confirm(page, title, 'Save')
  }
  await assign('Assign User', 'Assign User', 'User', 'Driver 0001')
  await assign('Assign Vehicle', 'Assign Vehicle', 'Vehicle', 'Vehicle 0001')
  await assign('Assign Facility', 'Assign Facility', 'Facility', 'Facility 0001')
  await assign('Assign Contract', 'Assign Contract', 'Contract', 'Contract 0001')
  await editMenu(page, 'Reschedule')
  await dialog(page, 'Change Start Time').getByLabel('Start Date').fill(inDays(6))
  await confirm(page, 'Change Start Time', 'Save')
  await expect.poll(() => getRoute(request, route.id)).toMatchObject({
    driver: 'Driver 0001', vehicle: 'Vehicle 0001', facility: 'Facility 0001', contract: 'Contract 0001', date: inDays(6),
  })
})

test('UC-19.3 the header shows time zone, schedule and dispatch, and the date reschedules', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1, ...READY })
  await openEditor(page, route)
  const header = page.locator('header').first()
  await expect(header).toContainText(/Time Zone.*C[SD]T/)
  await expect(header).toContainText('Scheduled for')
  await header.getByRole('button', { name: /Scheduled for/ }).click()
  await dialog(page, 'Change Start Time').getByLabel('Start Time').fill('16:45')
  await confirm(page, 'Change Start Time', 'Save')
  await expect(header).toContainText('04:45 PM')
  await header.getByRole('button', { name: 'Dispatch', exact: true }).click()
  await expect(header).toContainText('Dispatched')
  await choose(page, 'Planned', 'Started')
  await expect(header).toContainText('Started at')
})

test('UC-20.1 a route is duplicated from the editor and the list opens', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await openEditor(page, route)
  await choose(page, 'File', 'Duplicate Route')
  await expect(page.getByRole('table', { name: 'Routes' })).toBeVisible()
  const copy = async () => (await allRoutes(request)).find((r) => r.name === `${route.name} (Duplicate)`)?.destinations.map((d) => d.alias)
  await expect.poll(copy).toEqual(['Start', 'Stop A', 'Stop B'])
})

test('UC-20.2 a route is duplicated from its row menu', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openList(page, route.name)
  await rowMenu(page, route.name, 'Duplicate')
  await expect(row(page, `${route.name} (Duplicate)`)).toBeVisible()
})

test('UC-20.3 a route is deleted from the editor after a confirmation', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await editMenu(page, 'Delete This Route')
  await expect(dialog(page, 'Delete Route')).toContainText('This cannot be undone.')
  await confirm(page, 'Delete Route', 'Delete')
  await expect(page.getByRole('table', { name: 'Routes' })).toBeVisible()
  await expect.poll(async () => (await request.get(`/api/v1/routes/${route.id}`)).status()).toBe(404)
})

test('UC-20.4 a route is removed from its row menu, and Cancel keeps it', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openList(page, route.name)
  await rowMenu(page, route.name, 'Remove Route')
  await confirm(page, 'Remove Routes', 'Cancel')
  await expect(row(page, route.name)).toBeVisible()
  await rowMenu(page, route.name, 'Remove Route')
  await confirm(page, 'Remove Routes', 'Remove')
  await expect(row(page, route.name)).toHaveCount(0)
  await expect.poll(async () => (await request.get(`/api/v1/routes/${route.id}`)).status()).toBe(404)
})

test('UC-25.1 the menu of a stop opens by right click and by its button, and closes by Escape', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await stopRow(page, 'Stop A').click({ button: 'right' })
  await expect(page.getByRole('menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await stopRow(page, 'Stop A').hover()
  await page.getByRole('button', { name: 'Actions for Stop A' }).click()
  await expect(page.getByRole('menu')).toBeVisible()
})

test('UC-25.2 a stop is made first, last or moved to a number within range', async ({ page, request }) => {
  const route = await makeRoute(request)
  await openEditor(page, route)
  await stopMenu(page, 'Stop C', 'Make First')
  await order(request, route.id, ['Stop C', 'Stop A', 'Stop B', 'Stop D'])
  await stopMenu(page, 'Stop C', 'Make Last')
  await order(request, route.id, ['Stop A', 'Stop B', 'Stop D', 'Stop C'])
  await stopMenu(page, 'Stop C', 'Move to Sequence No.')
  const box = dialog(page, 'Move to Sequence No.')
  for (const bad of ['0', '5', '1.5']) {
    await box.getByRole('spinbutton').fill(bad)
    await expect(box.getByRole('button', { name: 'Move' })).toBeDisabled()
  }
  await box.getByRole('spinbutton').fill('3')
  await box.getByRole('button', { name: 'Move' }).click()
  await order(request, route.id, ABCD)
})

test('UC-25.3 Make Start swaps places with the start, which keeps its name and service time', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  const old = (await getRoute(request, route.id)).destinations
  await openEditor(page, route)
  await stopMenu(page, 'Stop B', 'Make Start')
  await expect.poll(async () => (await getRoute(request, route.id)).destinations.map((d) => [d.isDepot, d.alias, d.address, d.serviceSeconds]))
    .toEqual([
      [true, 'Start', old[2].address, old[0].serviceSeconds],
      [false, 'Stop B', old[0].address, old[2].serviceSeconds],
      [false, 'Stop A', old[1].address, old[1].serviceSeconds],
    ])
})

test('UC-25.4 Make Start is unavailable with reported stops or time windows', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await backdoor(request, route).windows('Stop A', [600, 660])
  await openEditor(page, route)
  await stopRow(page, 'Stop A').click({ button: 'right' })
  await expect(menuItem(page, 'Make Start')).toHaveAttribute('title', 'A destination with time windows cannot be the start')
  await expect(menuItem(page, 'Make Start')).toBeDisabled()
  await page.keyboard.press('Escape')

  await backdoor(request, route).visit('Stop A', 'done')
  await openEditor(page, route)
  await stopRow(page, 'Stop B').click({ button: 'right' })
  await expect(menuItem(page, 'Make Start')).toHaveAttribute('title', 'Some destinations already have a visit status')
})

test('UC-25.5 a duplicated stop keeps its data and notes, not its visit', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await backdoor(request, route).visit('Stop A', 'done')
  await backdoor(request, route).note('Stop A', 'ring twice')
  await openEditor(page, route)
  await stopMenu(page, 'Stop A', 'Duplicate This Destination')
  await order(request, route.id, ['Stop A', 'Stop A', 'Stop B'])
  const [, original, copy] = (await getRoute(request, route.id)).destinations
  expect([original.visitStatus, original.notes.length, copy.visitStatus, copy.notes.length]).toEqual(['done', 1, 'pending', 1])
  expect(copy.address).toBe(original.address)
})

test('UC-25.6 a stop is moved to another open route of the day, nearest first', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 4, date: inDays(40) })
  const far = await makeRoute(request, { stops: 1, date: inDays(40) })
  const near = await makeRoute(request, { stops: 4, date: inDays(40) })
  const locked = await makeRoute(request, { stops: 1, date: inDays(40) })
  await backdoor(request, locked).lock()
  await openEditor(page, route)
  await stopMenu(page, 'Stop D', 'Insert Into Route')
  const box = dialog(page, 'Insert Into Route')
  await expect(box.getByRole('option')).toHaveText([new RegExp(`^${near.name} · 0\\.0 km`), new RegExp(`^${far.name} · `)])
  await box.getByRole('combobox').selectOption(far.id)
  await box.getByRole('button', { name: 'Move' }).click()
  await order(request, route.id, ['Stop A', 'Stop B', 'Stop C'])
  await order(request, far.id, ['Stop A', 'Stop D'])
})

test('UC-25.7 Insert Into Best Route ranks by what the stop adds and puts it at the best place', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 4, date: inDays(41) })
  await makeRoute(request, { stops: 1, date: inDays(41) })
  const near = await makeRoute(request, { stops: 4, date: inDays(41) })
  await openEditor(page, route)
  await stopMenu(page, 'Stop D', 'Insert Into Best Route')
  const box = dialog(page, 'Insert Into Best Route')
  await expect(box.getByRole('radio')).toHaveCount(2)
  // The route that already passes the place adds only the service time.
  await expect(box.getByRole('radio').first()).toBeChecked()
  await expect(box.locator('label').first()).toContainText(near.name)
  await expect(box.locator('label').first()).toContainText(/\+\d+ min \(\+\d+%\), \+0\.0 km/)
  await confirm(page, 'Insert Into Best Route', 'Move')
  await expect.poll(async () => (await stopsOf(request, near.id)).length).toBe(5)
  // Next to the stop at the same place, not at the end.
  const aliases = await stopsOf(request, near.id)
  expect(Math.abs(aliases.indexOf('Stop D') - aliases.lastIndexOf('Stop D'))).toBe(1)
  await order(request, route.id, ['Stop A', 'Stop B', 'Stop C'])
})

test('UC-25.8 without another open route that day the move is explained and impossible', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1, date: inDays(42) })
  await openEditor(page, route)
  await stopMenu(page, 'Stop A', 'Insert Into Route')
  await expect(dialog(page, 'Insert Into Route')).toContainText('No other unlocked route on')
  await expect(dialog(page, 'Insert Into Route').getByRole('button', { name: 'Move' })).toBeDisabled()
})

test('UC-25.9 the details of a stop are copied to the clipboard', async ({ page, context, request }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await stopMenu(page, 'Stop A', 'Copy Details to Clipboard')
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  for (const text of ['Stop A', '100 Test St', 'Delivery']) expect(copied).toContain(text)
})

test('UC-25.10 a locked route only copies, and the start is never deleted, moved or duplicated', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await openEditor(page, route)
  await stopRow(page, 'Start').click({ button: 'right' })
  for (const name of ['Delete Destination', 'Make Start', 'Make First', 'Duplicate This Destination', 'Insert Into Route']) await expect(menuItem(page, name)).toBeDisabled()
  await page.keyboard.press('Escape')

  await backdoor(request, route).lock()
  await openEditor(page, route)
  await stopRow(page, 'Stop A').click({ button: 'right' })
  await expect(page.getByRole('menu').locator('button:enabled')).toHaveText(['Copy Details to Clipboard'])
})

test('UC-26.1 moving a stop is undone and redone', async ({ page, request }) => {
  const route = await makeRoute(request)
  await openEditor(page, route)
  await expect(undo(page)).toBeDisabled()
  await expect(redo(page)).toBeDisabled()
  await stopMenu(page, 'Stop D', 'Make First')
  await order(request, route.id, ['Stop D', 'Stop A', 'Stop B', 'Stop C'])
  await undo(page).click()
  await order(request, route.id, ABCD)
  await redo(page).click()
  await order(request, route.id, ['Stop D', 'Stop A', 'Stop B', 'Stop C'])
})

test('UC-26.2 re-optimize and reverse are undone', async ({ page, request }) => {
  const route = await makeRoute(request)
  await backdoor(request, route).order(...ZIGZAG)
  await openEditor(page, route)
  await choose(page, 'Route', 'Reverse Route')
  await order(request, route.id, [...ZIGZAG].reverse())
  await undo(page).click()
  await order(request, route.id, ZIGZAG)
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(async () => (await stopsOf(request, route.id)).join()).not.toBe(ZIGZAG.join())
  await undo(page).click()
  await order(request, route.id, ZIGZAG)
})

test('UC-26.3 after a stop is added or removed the old order is out of reach', async ({ page, request }) => {
  const route = await makeRoute(request)
  await openEditor(page, route)
  await stopMenu(page, 'Stop D', 'Make First')
  await expect(undo(page)).toBeEnabled()
  await stopMenu(page, 'Stop A', 'Delete Destination')
  await confirm(page, 'Remove Destinations', 'Remove')
  await expect(undo(page)).toBeDisabled()

  await stopMenu(page, 'Stop C', 'Make First')
  await expect(undo(page)).toBeEnabled()
  await stopMenu(page, 'Stop B', 'Duplicate This Destination')
  await expect(undo(page)).toBeDisabled()
  expect(await listed(page)).toHaveLength(5)
})

test('UC-26.4 on a locked route undo and redo are unavailable', async ({ page, request }) => {
  const route = await makeRoute(request)
  await openEditor(page, route)
  await stopMenu(page, 'Stop D', 'Make First')
  await expect(undo(page)).toBeEnabled()
  await choose(page, 'Edit', 'Lock Route')
  await expect(undo(page)).toBeDisabled()
  await expect(redo(page)).toBeDisabled()
})
