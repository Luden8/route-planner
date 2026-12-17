// UC-10–15: the destinations of one route.
import type { Page } from '@playwright/test'
import { backdoor, choose, confirm, dialog, expect, getRoute, getSchedule, listed, makeRoute, openEditor, openList, openStop, stopMenu, stopRow, stopsOf, test } from './fixtures'

const ABCD = ['Stop A', 'Stop B', 'Stop C', 'Stop D']
const ZIGZAG = ['Stop C', 'Stop A', 'Stop D', 'Stop B']
const order = (request: Parameters<typeof makeRoute>[0], id: string, expected: string[]) => expect.poll(() => stopsOf(request, id)).toEqual(expected)
const pin = (page: Page, alias: string) => page.locator('.maplibregl-marker').getByRole('button', { name: alias, exact: true })
const move = async (page: Page, alias: string, way: 'up' | 'down') => {
  await stopRow(page, alias).hover()
  await page.getByRole('button', { name: `Move ${alias} ${way}` }).click()
}
const draggable = (page: Page) => page.locator('ol > li[draggable=true] span.font-semibold.truncate').allTextContents()
const insert = async (page: Page) => {
  await choose(page, 'Insert', 'Destination (pick on map)')
  await page.locator('canvas').click({ position: { x: 300, y: 300 } })
  return dialog(page, 'Insert Destination')
}
const commit = async (page: Page, label: string, value: string) => {
  await page.getByLabel(label, { exact: true }).fill(value)
  await page.getByLabel(label, { exact: true }).press('Enter')
}
const stop = (request: Parameters<typeof makeRoute>[0], id: string, at = 1) => async () => (await getRoute(request, id)).destinations[at]

test('UC-10.1 the list shows the start and the stops in order with arrival, type and status', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 3 })
  await openEditor(page, route)
  expect(await listed(page)).toEqual(['Start', 'Stop A', 'Stop B', 'Stop C'])
  await expect(stopRow(page, 'Start')).toContainText('09:00 AM')
  for (const text of ['Delivery', 'Pending', '100 Test St']) await expect(stopRow(page, 'Stop A')).toContainText(text)
  await expect(stopRow(page, 'Stop A')).toContainText(/\d\d:\d\d [AP]M/)
  await expect(page.getByRole('button', { name: /3 Destinations • Planned Duration: \d/ })).toBeVisible()
})

test('UC-10.2 a stop is opened from the list and from its pin', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 3 })
  await openEditor(page, route)
  const panel = await openStop(page, 'Stop B')
  await panel.getByRole('button', { name: 'Close panel' }).click()
  await expect(panel).toHaveCount(0)
  await pin(page, 'Stop C').click()
  await expect(panel.getByLabel('Alias')).toHaveValue('Stop C')
})

test('UC-10.3 stops are searched by alias and address', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 3 })
  await openEditor(page, route)
  const search = page.getByRole('textbox', { name: 'Search destinations' })
  await search.fill('102 test')
  expect(await listed(page)).toEqual(['Stop C'])
  await search.fill('stop b')
  expect(await listed(page)).toEqual(['Stop B'])
})

test('UC-10.4 the map zooms and fits the route again', async ({ page, request }) => {
  const route = await makeRoute(request)
  await openEditor(page, route)
  const gap = async () => Math.abs((await pin(page, 'Stop D').boundingBox())!.y - (await pin(page, 'Start').boundingBox())!.y)
  await page.waitForTimeout(800)
  const fitted = await gap()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(gap).toBeGreaterThan(fitted * 1.7)
  await page.getByRole('button', { name: 'Fit route' }).click()
  await expect.poll(async () => Math.abs((await gap()) - fitted)).toBeLessThan(3)
  await page.getByRole('button', { name: 'Zoom out' }).click()
  await expect.poll(gap).toBeLessThan(fitted * 0.7)
  await choose(page, 'View', 'Fit Route on Map')
  await expect.poll(async () => Math.abs((await gap()) - fitted)).toBeLessThan(3)
})

test('UC-10.5 the destination list is hidden and shown from View', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await choose(page, 'View', 'Destination List')
  await expect(page.getByRole('listitem')).toHaveCount(0)
  await choose(page, 'View', 'Destination List')
  await expect(page.getByRole('listitem')).toHaveCount(2)
})

test('UC-10.6 the arrow in the header goes back to the routes', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openList(page, route.name)
  await page.getByRole('link', { name: route.name }).click()
  await page.getByRole('link', { name: 'Back to routes' }).click()
  await expect(page.getByRole('table', { name: 'Routes' })).toBeVisible()
})

test('UC-11.1 stops are moved up and down with the buttons', async ({ page, request }) => {
  const route = await makeRoute(request)
  await openEditor(page, route)
  await move(page, 'Stop C', 'up')
  await order(request, route.id, ['Stop A', 'Stop C', 'Stop B', 'Stop D'])
  await move(page, 'Stop A', 'down')
  await order(request, route.id, ['Stop C', 'Stop A', 'Stop B', 'Stop D'])
})

test('UC-11.2 stops are moved by dragging', async ({ page, request }) => {
  const route = await makeRoute(request)
  await openEditor(page, route)
  await stopRow(page, 'Stop D').dragTo(stopRow(page, 'Stop A'))
  await order(request, route.id, ['Stop D', 'Stop A', 'Stop B', 'Stop C'])
})

test('UC-11.3 arrival times follow the new order at once', async ({ page, request }) => {
  const route = await makeRoute(request)
  await openEditor(page, route)
  const arrival = () => stopRow(page, 'Stop D').locator('span.shrink-0.text-xs').first().textContent()
  const before = await arrival()
  await stopRow(page, 'Stop D').dragTo(stopRow(page, 'Stop A'))
  await expect.poll(arrival).not.toBe(before)
})

test('UC-11.4 the start cannot be moved', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await openEditor(page, route)
  expect(await draggable(page)).toEqual(['Stop A', 'Stop B'])
  await stopRow(page, 'Start').hover()
  await expect(page.getByRole('button', { name: /^Move Start/ })).toHaveCount(0)
  await stopRow(page, 'Start').click({ button: 'right' })
  for (const name of ['Make First', 'Make Last', 'Move to Sequence No.']) await expect(page.getByRole('menu').getByRole('button', { name })).toBeDisabled()
  await page.keyboard.press('Escape')
  await stopRow(page, 'Stop B').dragTo(stopRow(page, 'Start'))
  expect(await listed(page)).toEqual(['Start', 'Stop A', 'Stop B'])
})

test('UC-11.5 a locked last destination stays last', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 3 })
  await backdoor(request, route).settings({ lockLast: true })
  await openEditor(page, route)
  expect(await draggable(page)).toEqual(['Stop A', 'Stop B'])
  await stopRow(page, 'Stop B').hover()
  await expect(page.getByRole('button', { name: 'Move Stop B down' })).toBeDisabled()
})

test('UC-11.6 nothing up to the last reported stop moves', async ({ page, request }) => {
  const route = await makeRoute(request)
  await backdoor(request, route).visit('Stop B', 'done')
  await openEditor(page, route)
  expect(await draggable(page)).toEqual(['Stop C', 'Stop D'])
  await stopRow(page, 'Stop A').click({ button: 'right' })
  await expect(page.getByRole('menu').getByRole('button', { name: 'Make Last' })).toBeDisabled()
})

test('UC-11.7 nothing moves while searching or selecting several', async ({ page, request }) => {
  const route = await makeRoute(request)
  await openEditor(page, route)
  await page.getByRole('textbox', { name: 'Search destinations' }).fill('stop')
  expect(await draggable(page)).toEqual([])
  await page.getByRole('textbox', { name: 'Search destinations' }).fill('')
  await page.getByRole('button', { name: 'Select multiple' }).click()
  expect(await draggable(page)).toEqual([])
  await expect(page.getByRole('button', { name: /^Move Stop/ })).toHaveCount(0)
})

test('UC-12.1 re-optimize shortens the route', async ({ page, request }) => {
  const route = await makeRoute(request)
  await backdoor(request, route).order(...ZIGZAG)
  const before = (await getSchedule(request, route.id)).distanceKm
  await openEditor(page, route)
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(async () => (await getSchedule(request, route.id)).distanceKm).toBeLessThan(before)
})

test('UC-12.2 the route is reversed', async ({ page, request }) => {
  const route = await makeRoute(request)
  await openEditor(page, route)
  await choose(page, 'Route', 'Reverse Route')
  await order(request, route.id, [...ABCD].reverse())
})

test('UC-12.3 re-optimize and reverse leave a locked last destination', async ({ page, request }) => {
  const route = await makeRoute(request)
  const api = backdoor(request, route)
  await api.order(...ZIGZAG)
  await api.settings({ lockLast: true })
  await openEditor(page, route)
  await choose(page, 'Route', 'Reverse Route')
  await order(request, route.id, ['Stop D', 'Stop A', 'Stop C', 'Stop B'])
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(async () => (await stopsOf(request, route.id)).join()).not.toBe('Stop D,Stop A,Stop C,Stop B')
  expect((await stopsOf(request, route.id)).at(-1)).toBe('Stop B')
})

test('UC-12.4 a route with reported stops cannot be reversed', async ({ page, request }) => {
  const route = await makeRoute(request)
  await backdoor(request, route).visit('Stop A', 'done')
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Route', exact: true }).click()
  const item = page.getByRole('button', { name: 'Reverse Route' })
  await expect(item).toBeDisabled()
  await expect(item).toHaveAttribute('title', 'Some destinations already have a visit status')
})

test('UC-12.5 re-optimize reorders only what follows the reported stops', async ({ page, request }) => {
  const route = await makeRoute(request)
  const api = backdoor(request, route)
  await api.order(...ZIGZAG)
  await api.visit('Stop C', 'done')
  await openEditor(page, route)
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(async () => (await stopsOf(request, route.id)).join()).not.toBe(ZIGZAG.join())
  expect((await stopsOf(request, route.id))[0]).toBe('Stop C')
})

/** Four stops on the way north, one way, so the shortest order is A, B, C, D. */
const oneWay = async (request: Parameters<typeof makeRoute>[0]) => {
  const route = await makeRoute(request)
  const api = backdoor(request, route)
  await api.settings({ roundTrip: false })
  return { route, api }
}
const late = (page: Page, alias: string) => stopRow(page, alias).getByText('Late', { exact: true })

test('UC-12.6 re-optimize goes the longer way to be on time', async ({ page, request }) => {
  const { route, api } = await oneWay(request)
  await api.windows('Stop D', [540, 560])
  const before = (await getSchedule(request, route.id)).distanceKm
  await openEditor(page, route)
  await expect(late(page, 'Stop D')).toBeVisible()
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(async () => (await listed(page))[1]).toBe('Stop D')
  await expect(late(page, 'Stop D')).toHaveCount(0)
  expect((await getSchedule(request, route.id)).distanceKm).toBeGreaterThan(before)
})

test('UC-12.7 a window that cannot be met does not spoil one that can', async ({ page, request }) => {
  const { route, api } = await oneWay(request)
  await api.windows('Stop C', [540, 556])
  await api.windows('Stop D', [540, 541])
  await openEditor(page, route)
  await expect(late(page, 'Stop C')).toBeVisible()
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(async () => (await listed(page)).slice(1, 3)).toEqual(['Stop C', 'Stop D'])
  await expect(late(page, 'Stop C')).toHaveCount(0)
  await expect(late(page, 'Stop D')).toBeVisible()
})

test('UC-12.8 a stop that opens late goes to the end', async ({ page, request }) => {
  const { route, api } = await oneWay(request)
  await api.windows('Stop A', [840, 900])
  const before = (await getSchedule(request, route.id)).durationMin
  await openEditor(page, route)
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(async () => (await listed(page)).at(-1)).toBe('Stop A')
  expect((await getSchedule(request, route.id)).durationMin).toBeLessThan(before)
})

test('UC-12.10 a stop with a lower priority number comes first, a window still wins', async ({ page, request }) => {
  const { route, api } = await oneWay(request)
  await openEditor(page, route)
  await openStop(page, 'Stop D')
  await commit(page, 'Priority (0 = top)', '0')
  await expect.poll(async () => (await stop(request, route.id, 4)()).priority).toBe(0)
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(async () => (await listed(page)).slice(1, 3)).toEqual(['Stop D', 'Stop C'])
  await expect(stopRow(page, 'Stop D')).toBeVisible()
  expect(await listed(page)).toEqual(['Start', 'Stop D', 'Stop C', 'Stop B', 'Stop A'])

  await api.windows('Stop A', [540, 541])
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(async () => (await listed(page))[1]).toBe('Stop A')
  expect((await listed(page))[2]).toBe('Stop D')
})

test('UC-13.7 automatic optimization keeps to time windows', async ({ page, request }) => {
  const { route, api } = await oneWay(request)
  await api.settings({ autoOptimize: true })
  await api.windows('Stop D', [540, 560])
  await openEditor(page, route)
  expect((await listed(page))[1]).toBe('Stop A')
  await (await insert(page)).getByRole('button', { name: 'Insert' }).click()
  await expect.poll(async () => (await listed(page))[1]).toBe('Stop D')
})

test('UC-13.1 a destination is added by clicking the map', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  const form = await insert(page)
  await form.getByLabel('Alias').fill('Added on map')
  await form.getByLabel('Address').fill('1 New Road')
  await form.getByRole('button', { name: 'Insert' }).click()
  await expect(stopRow(page, 'Added on map')).toContainText('1 New Road')
  await expect(page.getByRole('region', { name: 'Destination Info' }).getByLabel('Alias')).toHaveValue('Added on map')
  await order(request, route.id, ['Stop A', 'Added on map'])
})

test('UC-13.2 without an address the coordinates are used and the name is numbered', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  const form = await insert(page)
  await expect(form.getByLabel('Alias')).toHaveValue('Destination 2')
  const point = await form.getByLabel('Lat & Lng').inputValue()
  await form.getByRole('button', { name: 'Insert' }).click()
  await expect(stopRow(page, 'Destination 2')).toContainText(point)
})

test('UC-13.3 picking the point and the dialog can be cancelled', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  const hint = page.getByText('Click the map to place the new destination')
  await choose(page, 'Insert', 'Destination (pick on map)')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(hint).toHaveCount(0)
  await page.locator('canvas').click({ position: { x: 300, y: 300 } })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const form = await insert(page)
  await form.getByRole('button', { name: 'Cancel' }).click()
  await expect(form).toHaveCount(0)
  await order(request, route.id, ['Stop A'])
})

test('UC-13.4 with optimization on, the stops are reordered around the new one', async ({ page, request }) => {
  const route = await makeRoute(request)
  const api = backdoor(request, route)
  await api.settings({ autoOptimize: true })
  await api.order(...ZIGZAG)
  await openEditor(page, route)
  const form = await insert(page)
  await form.getByRole('button', { name: 'Insert' }).click()
  await expect(stopRow(page, 'Destination 5')).toBeVisible()
  await expect.poll(async () => (await stopsOf(request, route.id)).filter((a) => a !== 'Destination 5').join()).not.toBe(ZIGZAG.join())
})

test('UC-13.5 a new destination goes before a locked last one', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await backdoor(request, route).settings({ lockLast: true })
  await openEditor(page, route)
  await (await insert(page)).getByRole('button', { name: 'Insert' }).click()
  await order(request, route.id, ['Stop A', 'Destination 3', 'Stop B'])
})

test('UC-13.6 adding to a completed route starts it again', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await backdoor(request, route).status('completed')
  await openEditor(page, route)
  await (await insert(page)).getByRole('button', { name: 'Insert' }).click()
  await expect(page.getByRole('button', { name: 'Started', exact: true })).toBeVisible()
  await expect.poll(async () => (await getRoute(request, route.id)).status).toBe('started')
})

test('UC-14.1 alias and address are saved on Enter and on leaving the field', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await openStop(page, 'Stop A')
  await commit(page, 'Alias', 'Warehouse')
  await page.getByLabel('Address').fill('7 Dock Lane')
  await page.getByLabel('Alias').click()
  await expect(stopRow(page, 'Warehouse')).toContainText('7 Dock Lane')
  await expect.poll(stop(request, route.id)).toMatchObject({ alias: 'Warehouse', address: '7 Dock Lane' })
})

test('UC-14.2 type and service time are changed and the departure follows', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  const panel = await openStop(page, 'Stop A')
  const departure = await panel.getByLabel('Departure Time').inputValue()
  await panel.getByLabel('Service Category').selectOption('PICKUP')
  await commit(page, 'Service Time, min', '42')
  await expect(panel.getByLabel('Time On Site')).toHaveValue('42 min')
  await expect(panel.getByLabel('Departure Time')).not.toHaveValue(departure)
  await expect(stopRow(page, 'Stop A')).toContainText('Pickup')
  await expect.poll(stop(request, route.id)).toMatchObject({ stopType: 'PICKUP', serviceSeconds: 2520 })
})

test('UC-14.3 order data is saved, negatives become zero and priority is whole', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await openStop(page, 'Stop A')
  for (const [label, value] of [['Tracking No', 'T1'], ['Order ID', 'O1'], ['Invoice No', 'I1'], ['Reference No', 'R1'], ['Revenue, $', '120'], ['Cost, $', '-5'], ['Cube', '2.5'], ['Pieces', '3'], ['Weight', '40'], ['Priority (0 = top)', '2.6']]) {
    await commit(page, label, value)
  }
  await expect(page.getByLabel('Cost, $')).toHaveValue('0')
  await expect.poll(stop(request, route.id)).toMatchObject({
    trackingNumber: 'T1', orderNo: 'O1', invoiceNo: 'I1', referenceNo: 'R1', revenue: 120, cost: 0, cube: 2.5, pieces: 3, weight: 40, priority: 3,
  })
})

test('UC-14.4 Show All hides the order block', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  const panel = await openStop(page, 'Stop A')
  await panel.getByRole('switch', { name: 'Show all fields' }).click()
  await expect(panel.getByLabel('Order ID')).toHaveCount(0)
  await panel.getByRole('switch', { name: 'Show all fields' }).click()
  await expect(panel.getByLabel('Order ID')).toBeVisible()
})

test('UC-14.5 the start has no order, time windows or visit', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  const panel = await openStop(page, 'Start')
  await expect(panel.getByLabel('Address')).toBeVisible()
  for (const heading of ['Order', 'Time Windows', 'Planned Visit Details']) await expect(panel.locator('summary', { hasText: heading })).toHaveCount(0)
})

test('UC-14.6 on a locked route the data is read only', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await backdoor(request, route).lock()
  await openEditor(page, route)
  const panel = await openStop(page, 'Stop A')
  for (const label of ['Alias', 'Address', 'Service Time, min', 'Order ID']) await expect(panel.getByLabel(label, { exact: true })).toBeDisabled()
  await expect(panel.getByRole('combobox', { name: /^Service Category/ })).toBeDisabled()
})

test('UC-15.1 selected destinations are removed after a confirmation', async ({ page, request }) => {
  const route = await makeRoute(request)
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Select multiple' }).click()
  await page.getByRole('checkbox', { name: 'Select Stop B' }).check()
  await page.getByRole('checkbox', { name: 'Select Stop D' }).check()
  await expect(page.getByText('2 selected')).toBeVisible()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(dialog(page, 'Remove Destinations')).toContainText('Remove 2 destinations?')
  await confirm(page, 'Remove Destinations', 'Remove')
  await order(request, route.id, ['Stop A', 'Stop C'])
})

test('UC-15.2 cancelling the confirmation removes nothing', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Select multiple' }).click()
  await page.getByRole('checkbox', { name: 'Select Stop A' }).check()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await confirm(page, 'Remove Destinations', 'Cancel')
  expect(await listed(page)).toEqual(['Start', 'Stop A', 'Stop B'])
  await order(request, route.id, ['Stop A', 'Stop B'])
})

test('UC-15.3 neither the start nor a reported stop can be selected', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await backdoor(request, route).visit('Stop A', 'failed')
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Select multiple' }).click()
  await expect(page.getByRole('checkbox', { name: 'Select Start' })).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: 'Select Stop A' })).toBeDisabled()
  await expect(page.getByRole('checkbox', { name: 'Select Stop B' })).toBeEnabled()
})

test('UC-15.4 one destination is removed from its menu', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await openEditor(page, route)
  await stopMenu(page, 'Stop A', 'Delete Destination')
  await confirm(page, 'Remove Destinations', 'Remove')
  await order(request, route.id, ['Stop B'])
})

const typeAddress = async (page: Page, address: string) => {
  await page.getByLabel('Address').fill(address)
  await page.getByLabel('Address').press('Enter')
  return page.getByRole('status', { name: 'Point on the map' })
}

test('UC-14.11 a new address moves the point, and it can be moved back', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  const before = await stop(request, route.id)()
  await openEditor(page, route)
  await openStop(page, 'Stop A')
  const said = await typeAddress(page, '80 Known St')
  await expect(said).toContainText('Point moved to 80 Known St, Houston, TX.')
  await expect(page.getByLabel('Lat & Lng')).toHaveValue('29.850000, -95.360000')
  await expect.poll(stop(request, route.id)).toMatchObject({ address: '80 Known St', lat: expect.closeTo(29.85, 5), lng: -95.36 })
  await said.getByRole('button', { name: 'Move back' }).click()
  await expect.poll(stop(request, route.id)).toMatchObject({ address: '80 Known St', lat: before.lat, lng: before.lng })
})

test('UC-14.12 in doubt the point stays until a place is chosen', async ({ page, request, errors }) => {
  const route = await makeRoute(request, { stops: 1 })
  const { lat, lng } = await stop(request, route.id)()
  await openEditor(page, route)
  await openStop(page, 'Stop A')
  let said = await typeAddress(page, '5 Vague Rd')
  await expect(said).toContainText('The point has not moved.')
  await expect(said.getByRole('listitem')).toContainText('approximate')
  said = await typeAddress(page, '1 Nowhere Ln')
  await expect(said).toContainText('Address not found: the point has not moved.')
  said = await typeAddress(page, '12 Twin Ave')
  await expect(said.getByRole('listitem')).toHaveCount(2)
  await expect.poll(stop(request, route.id)).toMatchObject({ address: '12 Twin Ave', lat, lng })
  await said.getByRole('button', { name: '12 Twin Ave, Pasadena, TX' }).click()
  await expect.poll(stop(request, route.id)).toMatchObject({ lng: -95.21 })

  await page.route('**/api/v1/geocode?*', (r) => r.fulfill({ status: 503, json: { error: 'Address search is not running' } }))
  said = await typeAddress(page, '13 Twin Ave')
  await expect(said).toContainText('Address search is not running: the point has not moved.')
  errors.length = 0
})

test('UC-14.13 a reported destination keeps its point under a new address', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  const { lat, lng } = await stop(request, route.id)()
  await backdoor(request, route).visit('Stop A', 'done')
  await openEditor(page, route)
  await openStop(page, 'Stop A')
  await expect(await typeAddress(page, '80 Known St')).toContainText('A reported destination keeps its point.')
  await expect.poll(stop(request, route.id)).toMatchObject({ address: '80 Known St', lat, lng })
})

const ids = async (request: Parameters<typeof makeRoute>[0], id: string) => (await getRoute(request, id)).destinations.map((d) => d.id)

test('UC-12.11 reverse entire route makes the last stop the start and the start the last stop', async ({ page, request }) => {
  const route = await makeRoute(request)
  await backdoor(request, route).settings({ roundTrip: false })
  const before = await ids(request, route.id)
  await openEditor(page, route)
  await choose(page, 'Route', 'Reverse Entire Route')
  await expect.poll(() => ids(request, route.id)).toEqual([...before].reverse())
  const after = await getRoute(request, route.id)
  expect(after.destinations.map((d) => d.isDepot)).toEqual([true, false, false, false, false])
  expect(await listed(page)).toEqual(['Start', 'Stop C', 'Stop B', 'Stop A', 'Stop D'])
})

test('UC-12.12 a round trip turns only its stops', async ({ page, request }) => {
  const route = await makeRoute(request)
  const before = await ids(request, route.id)
  await openEditor(page, route)
  await choose(page, 'Route', 'Reverse Entire Route')
  await expect.poll(() => ids(request, route.id)).toEqual([before[0], ...before.slice(1).reverse()])
})

test('UC-12.13 reverse entire route is off when the last stop is locked or a stop was reported', async ({ page, request }) => {
  const route = await makeRoute(request)
  const api = backdoor(request, route)
  await api.settings({ roundTrip: false, lockLast: true })
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Route', exact: true }).click()
  const item = page.getByRole('button', { name: 'Reverse Entire Route' })
  await expect(item).toBeDisabled()
  await expect(item).toHaveAttribute('title', 'The last destination is locked: unlock it to turn the whole route around')
  await page.keyboard.press('Escape')
  await api.settings({ lockLast: false })
  await api.visit('Stop A', 'done')
  await page.reload()
  await page.getByRole('button', { name: 'Route', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Reverse Entire Route' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Reverse Entire Route' })).toHaveAttribute('title', 'Some destinations already have a visit status')
})
