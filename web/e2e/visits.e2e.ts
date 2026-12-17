// UC-27–29: time windows, visit statuses and notes.
import type { Page } from '@playwright/test'
import { backdoor, choose, confirm, dialog, expect, getRoute, getSchedule, inDays, makeRoute, openEditor, openList, openStop, row, stopMenu, stopRow, stopsOf, test } from './fixtures'

type Request = Parameters<typeof makeRoute>[0]
const READY = { driver: 'Driver 0001', vehicle: 'Vehicle 0001' }
const stopA = (request: Request, id: string) => async () => (await getRoute(request, id)).destinations[1]
const addWindow = (page: Page) => page.getByRole('button', { name: 'Add time window' }).click()
const saveWindows = (page: Page) => page.getByRole('button', { name: 'Save windows' })
const fill = async (page: Page, n: number, from: string, to: string) => {
  await page.getByLabel(`Window ${n} from`).fill(from)
  await page.getByLabel(`Window ${n} to`).fill(to)
}
const setStatus = (page: Page, status: string) => page.getByRole('region', { name: 'Destination Info' }).getByRole('combobox', { name: /^Status/ }).selectOption(status)
const write = async (page: Page, text: string) => {
  await page.getByRole('textbox', { name: 'New note' }).fill(text)
  await page.getByRole('button', { name: 'Add Note' }).click()
}
const notes = (page: Page) => page.getByRole('list', { name: 'Notes' }).getByRole('listitem')

/** A route open in the editor with the panel of "Stop A". */
async function atStop(page: Page, request: Request, options: Parameters<typeof makeRoute>[1] = { stops: 2 }) {
  const route = await makeRoute(request, options)
  await openEditor(page, route)
  const panel = await openStop(page, 'Stop A')
  return { route, panel }
}

test('UC-27.1 a time window is added, saved and shown in the list', async ({ page, request }) => {
  const { route } = await atStop(page, request)
  await addWindow(page)
  await fill(page, 1, '09:00', '18:00')
  await saveWindows(page).click()
  await expect(stopRow(page, 'Stop A')).toContainText('09:00 AM – 06:00 PM')
  await expect(saveWindows(page)).toHaveCount(0)
  await expect.poll(async () => (await stopA(request, route.id)()).timeWindows).toEqual([{ from: 540, to: 1080 }])
})

test('UC-27.2 at most two windows, and a window is removed', async ({ page, request }) => {
  const { route } = await atStop(page, request)
  await addWindow(page)
  await fill(page, 1, '09:00', '11:00')
  await addWindow(page)
  await expect(page.getByRole('button', { name: 'Add time window' })).toHaveCount(0)
  await fill(page, 2, '13:00', '15:00')
  await saveWindows(page).click()
  await expect.poll(async () => (await stopA(request, route.id)()).timeWindows.length).toBe(2)
  await page.getByRole('button', { name: 'Remove window 1' }).click()
  await saveWindows(page).click()
  await expect.poll(async () => (await stopA(request, route.id)()).timeWindows).toEqual([{ from: 780, to: 900 }])
})

test('UC-27.3 a backwards or overlapping window cannot be saved', async ({ page, request }) => {
  const { route } = await atStop(page, request)
  await addWindow(page)
  await fill(page, 1, '12:00', '11:00')
  await expect(page.getByRole('alert')).toHaveText('A time window must end after it starts')
  await expect(saveWindows(page)).toBeDisabled()
  await fill(page, 1, '09:00', '11:00')
  await addWindow(page)
  await fill(page, 2, '10:00', '12:00')
  await expect(page.getByRole('alert')).toHaveText('Time windows must follow each other without overlapping')
  await expect(saveWindows(page)).toBeDisabled()
  expect((await stopA(request, route.id)()).timeWindows).toEqual([])
})

test('UC-27.4 arriving early means waiting, and the departure moves', async ({ page, request }) => {
  const { panel } = await atStop(page, request)
  await addWindow(page)
  await fill(page, 1, '12:00', '13:00')
  await saveWindows(page).click()
  await expect(stopRow(page, 'Stop A')).toContainText(/Wait \d+ min/)
  await expect(panel.getByLabel('Wait Time')).toHaveValue(/^\d+ min$/)
  await expect(panel.getByLabel('Departure Time')).toHaveValue(/^12:\d\d PM$/)
})

test('UC-27.5 arriving after the window has closed is marked late', async ({ page, request }) => {
  const { panel } = await atStop(page, request)
  await addWindow(page)
  await fill(page, 1, '01:00', '02:00')
  await saveWindows(page).click()
  await expect(stopRow(page, 'Stop A').getByText('Late', { exact: true })).toBeVisible()
  await expect(panel).toContainText('Arrives after the time window has closed.')
})

test('UC-27.6 the windows of a locked route cannot be changed', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await backdoor(request, route).windows('Stop A', [600, 660])
  await backdoor(request, route).lock()
  await openEditor(page, route)
  await openStop(page, 'Stop A')
  await expect(page.getByLabel('Window 1 from')).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Remove window 1' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Add time window' })).toBeDisabled()
})

test('UC-27.7 a window can lie on a later day, and the list says which', async ({ page, request }) => {
  const { route } = await atStop(page, request)
  await addWindow(page)
  await fill(page, 1, '09:00', '12:00')
  await page.getByLabel('Day of window 1 start').selectOption('1')
  await page.getByLabel('Day of window 1 end').selectOption('1')
  await saveWindows(page).click()
  await expect(stopRow(page, 'Stop A')).toContainText('Day 1 09:00 AM – 12:00 PM')
  await expect.poll(async () => (await stopA(request, route.id)()).timeWindows).toEqual([{ from: 1440 + 540, to: 1440 + 720 }])
  // A window may also run from one day into the next.
  await page.getByLabel('Day of window 1 start').selectOption('0')
  await page.getByLabel('Window 1 from').fill('22:00')
  await saveWindows(page).click()
  await expect(stopRow(page, 'Stop A')).toContainText('10:00 PM – Day 1 12:00 PM')
  await expect.poll(async () => (await stopA(request, route.id)()).timeWindows).toEqual([{ from: 1320, to: 1440 + 720 }])
})

test('UC-27.8 arriving the day before a window means waiting through the night; what follows is on the next day', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await backdoor(request, route).windows('Stop A', [1440 + 540, 1440 + 600])
  await openEditor(page, route)
  const panel = await openStop(page, 'Stop A')
  await expect(panel.getByLabel('Wait Time')).toHaveValue(/^1[34]\d\d min$/)
  await expect(panel.getByLabel('Departure Time')).toHaveValue(/^Day 1 09:0\d AM$/)
  await expect(stopRow(page, 'Stop A').getByText('Late', { exact: true })).toHaveCount(0)
  await expect(stopRow(page, 'Stop B')).toContainText(/Day 1 09:\d\d AM/)
  const { arrivals } = await getSchedule(request, route.id)
  expect(arrivals[1]).toBeLessThan(1440)
  expect(arrivals[2]).toBeGreaterThan(1440 + 540)
})

test('UC-27.9 a window beyond the seventh day is refused', async ({ request }) => {
  const route = await makeRoute(request, { stops: 1 })
  const url = `/api/v1/routes/${route.id}/stops/${(await getRoute(request, route.id)).destinations[1].id}`
  const refused = await request.patch(url, { data: { timeWindows: [{ from: 9 * 1440, to: 9 * 1440 + 60 }] } })
  expect(refused.status()).toBe(400)
  const edge = await request.patch(url, { data: { timeWindows: [{ from: 7 * 1440 - 120, to: 7 * 1440 - 1 }] } })
  expect(edge.status()).toBe(200)
})

test('UC-28.1 a visit is reported, shown in the list, and starts a planned route', async ({ page, request }) => {
  const { route } = await atStop(page, request, { stops: 3 })
  for (const [alias, value, label] of [['Stop A', 'done', 'Done'], ['Stop B', 'failed', 'Failed'], ['Stop C', 'skipped', 'Skipped']]) {
    await openStop(page, alias)
    await setStatus(page, value)
    await expect(stopRow(page, alias)).toContainText(label)
  }
  await expect(page.getByRole('button', { name: 'Started', exact: true })).toBeVisible()
  await expect.poll(async () => (await getRoute(request, route.id)).destinations.slice(1).map((d) => d.visitStatus)).toEqual(['done', 'failed', 'skipped'])
})

test('UC-28.2 visits are reported on a dispatched, locked route', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1, ...READY })
  await backdoor(request, route).dispatch()
  await backdoor(request, route).lock()
  await openEditor(page, route)
  await openStop(page, 'Stop A')
  await setStatus(page, 'done')
  await expect(stopRow(page, 'Stop A')).toContainText('Done')
  await expect.poll(() => getRoute(request, route.id)).toMatchObject({ status: 'started', locked: true })
})

test('UC-28.3 a reported stop cannot be removed or moved', async ({ page, request }) => {
  await atStop(page, request)
  await setStatus(page, 'failed')
  await expect(page.locator('ol > li[draggable=true]')).toHaveCount(1)
  await stopRow(page, 'Stop A').click({ button: 'right' })
  const item = (name: string) => page.getByRole('menu').getByRole('button', { name, exact: true })
  await expect(item('Delete Destination')).toHaveAttribute('title', 'Destinations with a visit status cannot be removed')
  for (const name of ['Delete Destination', 'Make Last', 'Insert Into Route']) await expect(item(name)).toBeDisabled()
})

test('UC-28.4 returning a stop to pending reopens a completed route', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await backdoor(request, route).status('completed')
  await openEditor(page, route)
  await openStop(page, 'Stop A')
  await setStatus(page, 'pending')
  await expect(page.getByRole('button', { name: 'Started', exact: true })).toBeVisible()
  await expect.poll(async () => (await getRoute(request, route.id)).status).toBe('started')
})

test('UC-28.5 reports move the progress, the Failed and Skipped columns and the actuals', async ({ page, request }) => {
  const { route } = await atStop(page, request, { stops: 4 })
  await setStatus(page, 'failed')
  await openStop(page, 'Stop B')
  await setStatus(page, 'skipped')
  await choose(page, 'View', 'Route Info')
  const info = page.getByRole('region', { name: 'Route Info' })
  await expect(info).toContainText('Progress50%')
  const actual = info.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Destinations Count' }) }).getByRole('cell')
  await expect(actual).toHaveText(['4', '0', '0%'])

  await openList(page, route.name)
  await expect(row(page, route.name)).toContainText('50%')
  await page.getByRole('button', { name: 'Columns' }).click()
  await page.getByRole('button', { name: 'Failed', exact: true }).click()
  await page.getByRole('button', { name: 'Skipped', exact: true }).click()
  await page.keyboard.press('Escape')
  const cells = await row(page, route.name).getByRole('cell').allTextContents()
  const titles = await page.getByRole('columnheader').allTextContents()
  const under = (title: string) => cells[titles.findIndex((t) => t.startsWith(title))]
  expect([under('Failed'), under('Skipped')]).toEqual(['1', '1'])
})

test('UC-29.1 a note is added with its date and counted in the list', async ({ page, request }) => {
  const { route } = await atStop(page, request)
  await write(page, '  Gate code 42  ')
  await write(page, 'Ring twice')
  await expect(notes(page)).toHaveText([/^Gate code 42\w{3} \d/, /^Ring twice/])
  await expect(stopRow(page, 'Stop A').getByTitle('2 notes')).toBeVisible()
  await expect.poll(async () => (await stopA(request, route.id)()).notes.map((n) => n.text)).toEqual(['Gate code 42', 'Ring twice'])
})

test('UC-29.2 an empty note cannot be added', async ({ page, request }) => {
  await atStop(page, request)
  const add = page.getByRole('button', { name: 'Add Note' })
  await expect(add).toBeDisabled()
  await page.getByRole('textbox', { name: 'New note' }).fill('   ')
  await expect(add).toBeDisabled()
})

test('UC-29.3 a note is deleted after a confirmation, and Cancel keeps it', async ({ page, request }) => {
  const { route } = await atStop(page, request)
  await write(page, 'Temporary')
  await page.getByRole('button', { name: 'Delete note' }).click()
  await expect(dialog(page, 'Delete Note')).toContainText('Delete “Temporary”?')
  await confirm(page, 'Delete Note', 'Cancel')
  await expect(notes(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Delete note' }).click()
  await confirm(page, 'Delete Note', 'Delete')
  await expect(notes(page)).toHaveCount(0)
  await expect.poll(async () => (await stopA(request, route.id)()).notes).toEqual([])
})

test('UC-29.4 notes are written on a locked route', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await backdoor(request, route).lock()
  await openEditor(page, route)
  await openStop(page, 'Stop A')
  await write(page, 'Left at the door')
  await expect(notes(page)).toContainText(['Left at the door'])
  await expect.poll(async () => (await stopA(request, route.id)()).notes.length).toBe(1)
})

test('UC-29.5 a stop moved to another route keeps its notes', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2, date: inDays(43) })
  const target = await makeRoute(request, { stops: 1, date: inDays(43) })
  await backdoor(request, route).note('Stop B', 'Travels along')
  await openEditor(page, route)
  await stopMenu(page, 'Stop B', 'Insert Into Route')
  await confirm(page, 'Insert Into Route', 'Move')
  await expect.poll(() => stopsOf(request, target.id)).toEqual(['Stop A', 'Stop B'])
  expect((await getRoute(request, target.id)).destinations[2].notes.map((n) => n.text)).toEqual(['Travels along'])
})
