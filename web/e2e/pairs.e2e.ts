// UC-54: pickups and drop-offs.
import type { Page } from '@playwright/test'
import { allRoutes, backdoor, choose, dialog, expect, getRoute, listed, makeRoute, newTag, openEditor, openList, openStop, stopRow, test } from './fixtures'

const commit = async (page: Page, label: string, value: string) => {
  await page.getByLabel(label, { exact: true }).fill(value)
  await page.getByLabel(label, { exact: true }).press('Enter')
}

/** Four stops on the way north, one way, so the shortest order is A, B, C, D; D is picked up and taken to A. */
async function farPickup(request: Parameters<typeof makeRoute>[0]) {
  const route = await makeRoute(request)
  const api = backdoor(request, route)
  await api.settings({ roundTrip: false })
  await api.stop('Stop D', { stopType: 'PICKUP', pair: 'job-1' })
  await api.stop('Stop A', { stopType: 'DELIVERY', pair: 'job-1' })
  return { route, api }
}
const stopsOf = async (request: Parameters<typeof makeRoute>[0], id: string) => (await getRoute(request, id)).destinations.slice(1).map((d) => d.alias)

test('UC-54.1 a pickup and its drop-off are tied by the label in Pair, which the list shows', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await openEditor(page, route)
  await openStop(page, 'Stop A')
  await page.getByLabel('Service Category').selectOption('PICKUP')
  await commit(page, 'Pair', '  order 7 ')
  await expect(stopRow(page, 'Stop A')).toContainText('Pair order 7')
  await openStop(page, 'Stop B')
  await commit(page, 'Pair', 'order 7')
  await expect(stopRow(page, 'Stop B')).toContainText('Pair order 7')
  // The list shows the change before the server has answered, so the server is waited for.
  await expect
    .poll(async () => (await getRoute(request, route.id)).destinations.slice(1))
    .toMatchObject([{ stopType: 'PICKUP', pair: 'order 7' }, { stopType: 'DELIVERY', pair: 'order 7' }])
  // The label is cleared by emptying the field.
  await commit(page, 'Pair', '')
  await expect(stopRow(page, 'Stop B')).not.toContainText('Pair')
})

test('UC-54.2 re-optimizing takes the pickup first, whatever is nearer, earlier or more important', async ({ page, request }) => {
  const { route, api } = await farPickup(request)
  await openEditor(page, route)
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(() => stopsOf(request, route.id)).toHaveLength(4)
  const order = await stopsOf(request, route.id)
  expect(order.indexOf('Stop D')).toBeLessThan(order.indexOf('Stop A'))

  // A window that closes at once and a top priority on the drop-off do not change that.
  await api.stop('Stop A', { priority: 0, timeWindows: [{ from: 540, to: 541 }] })
  await choose(page, 'Route', 'Re-Optimize')
  await expect.poll(async () => (await stopsOf(request, route.id)).join()).not.toBe(order.join())
  const again = await stopsOf(request, route.id)
  expect(again.indexOf('Stop D')).toBeLessThan(again.indexOf('Stop A'))
})

test('UC-54.3 a drop-off put ahead of its pickup is allowed but marked', async ({ page, request }) => {
  const { route, api } = await farPickup(request)
  await api.order('Stop A', 'Stop B', 'Stop C', 'Stop D')
  await openEditor(page, route)
  expect(await listed(page)).toEqual(['Start', 'Stop A', 'Stop B', 'Stop C', 'Stop D'])
  await expect(stopRow(page, 'Stop A')).toContainText('Before its pickup')
  await expect(page.getByText('Before its pickup')).toHaveCount(1)
  await api.order('Stop B', 'Stop C', 'Stop D', 'Stop A')
  await page.reload()
  await expect(page.getByText('Before its pickup')).toHaveCount(0)
})

test('UC-54.4 columns Pickup and Dropoff of a file make pairs, and the route takes the pickup first', async ({ page, request }) => {
  await openList(page)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  const importer = dialog(page, 'Import Route')
  const file = [
    'Name,Lat,Lng,Pickup,Dropoff',
    'Leave,29.77,-95.36,,Stop_1',
    'Plain,29.80,-95.36,,',
    'Fetch,29.91,-95.36,Stop_1,',
    'Both,29.85,-95.36,x,y',
  ]
  await importer.locator('input[type=file]').setInputFiles({ name: 'pairs.csv', mimeType: 'text/csv', buffer: Buffer.from(file.join('\n')) })
  await expect(importer.getByText('Left out: pickup and drop-off in one line')).toBeVisible()
  const name = `${newTag()}pairs`
  await importer.getByLabel('Route Name').fill(name)
  await importer.getByRole('button', { name: /^Create route with 4 destinations$/ }).click()
  await expect(importer).toHaveCount(0)
  const [made] = (await allRoutes(request)).filter((r) => r.name === name)
  const stops = made.destinations.slice(1)
  expect(stops.map((d) => [d.alias, d.stopType, d.pair])).toEqual(
    expect.arrayContaining([['Fetch', 'PICKUP', 'Stop_1'], ['Leave', 'DELIVERY', 'Stop_1']]),
  )
  const order = stops.map((d) => d.alias)
  expect(order.indexOf('Fetch')).toBeLessThan(order.indexOf('Leave'))
  expect(stops.find((d) => d.alias === 'Both')!.pair).toBe('')
})
