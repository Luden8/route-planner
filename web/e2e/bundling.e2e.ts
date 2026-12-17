// UC-58: bundling, destinations at one address or point grouped, the first of them with its own time and the others with another.
import type { APIRequestContext, Page } from '@playwright/test'
import { dialog, expect, getRoute, getSchedule, makeRoute, openEditor, openStop, stopRow, test } from './fixtures'

type Route = Awaited<ReturnType<typeof makeRoute>>
const settings = (page: Page) => dialog(page, 'Route Settings')
const AT = { lat: 29.79, lng: -95.36 }

/** Start, then A and B at one address (and, if asked, one point), then C elsewhere. */
async function bundled(request: APIRequestContext, samePoint: boolean) {
  const route = await makeRoute(request, { stops: 0 })
  const add = async (alias: string, address: string, lat: number, lng: number) =>
    expect((await request.post(`/api/v1/routes/${route.id}/stops`, { data: { alias, address, lat, lng } })).status()).toBe(201)
  await add('Stop A', '1 Main Street', AT.lat, AT.lng)
  await add('Stop B', '  1 MAIN  street', samePoint ? AT.lat : AT.lat + 0.01, samePoint ? AT.lng : AT.lng + 0.01)
  await add('Stop C', '9 Side Road', 29.85, -95.3)
  return getRoute(request, route.id)
}

const bundle = async (page: Page, by: string, first: string, next: string) => {
  await page.getByRole('button', { name: 'Route settings' }).click()
  await settings(page).getByLabel('Group nearby destinations').selectOption(by)
  if (by !== 'none') {
    await settings(page).getByLabel('First bundled item, minutes').fill(first)
    await settings(page).getByLabel('Additional bundled items, minutes').fill(next)
  }
  await settings(page).getByRole('button', { name: 'Save' }).click()
  await expect(settings(page)).toHaveCount(0)
}
const stored = (request: APIRequestContext, route: Route) => async () => (await getRoute(request, route.id)).settings
const onSite = async (page: Page, alias: string) => (await openStop(page, alias)).getByLabel('Time On Site')

test('UC-58.1 destinations at one address make a bundle: the first takes one time, the others the next', async ({ page, request }) => {
  const route = await bundled(request, false)
  const before = (await getSchedule(request, route.id)).durationMin
  await openEditor(page, route)
  await expect(stopRow(page, 'Stop A')).not.toContainText('Bundle')
  await bundle(page, 'address', '4', '1')
  await expect.poll(stored(request, route)).toMatchObject({ bundleBy: 'address', bundleFirstSeconds: 240, bundleNextSeconds: 60 })
  await expect(stopRow(page, 'Stop A')).toContainText('Bundle of 2')
  await expect(stopRow(page, 'Stop B')).toContainText('Bundle of 2')
  await expect(stopRow(page, 'Stop C')).not.toContainText('Bundle')
  await expect(await onSite(page, 'Stop A')).toHaveValue('4 min')
  await expect(await onSite(page, 'Stop B')).toHaveValue('1 min')
  await expect(await onSite(page, 'Stop C')).toHaveValue('5 min')
  // The server counts the same: one minute less at the first, four at the second.
  expect((await getSchedule(request, route.id)).durationMin).toBeCloseTo(before - 5)
})

test('UC-58.2 grouping by coordinates takes only destinations at one point', async ({ page, request }) => {
  const route = await bundled(request, false)
  await openEditor(page, route)
  await bundle(page, 'coordinates', '4', '1')
  await expect.poll(stored(request, route)).toMatchObject({ bundleBy: 'coordinates' })
  await expect(page.getByText('Bundle of')).toHaveCount(0)
  await page.getByRole('button', { name: 'Route settings' }).click()
  await settings(page).getByRole('button', { name: 'Cancel' }).click()

  // Moved to the same point, the same two make a bundle.
  const same = await bundled(request, true)
  await openEditor(page, same)
  await bundle(page, 'coordinates', '4', '1')
  await expect(stopRow(page, 'Stop B')).toContainText('Bundle of 2')
  await expect(await onSite(page, 'Stop B')).toHaveValue('1 min')
})

test('UC-58.3 a time of 0 keeps the own time of the destination, and turning bundling off removes the bundles', async ({ page, request }) => {
  const route = await bundled(request, false)
  const before = (await getSchedule(request, route.id)).durationMin
  await openEditor(page, route)
  await bundle(page, 'address', '0', '2')
  await expect(stopRow(page, 'Stop B')).toContainText('Bundle of 2')
  await expect(await onSite(page, 'Stop A')).toHaveValue('5 min')
  await expect(await onSite(page, 'Stop B')).toHaveValue('2 min')
  await bundle(page, 'none', '', '')
  await expect(page.getByText('Bundle of')).toHaveCount(0)
  await expect(await onSite(page, 'Stop B')).toHaveValue('5 min')
  await expect.poll(async () => (await getSchedule(request, route.id)).durationMin).toBeCloseTo(before)
})

test('UC-58.4 the route settings of a profile keep the bundling', async ({ request }) => {
  const route = await makeRoute(request, { stops: 1 })
  const bundling = { bundleBy: 'address', bundleFirstSeconds: 180, bundleNextSeconds: 30 }
  const name = `E2E-${process.pid}-bundling-profile`
  const profile = { name, routePrefix: '', startMinutes: 540, facility: '', driver: '', vehicle: '', settings: { ...route.settings, ...bundling } }
  expect((await request.post('/api/v1/profiles', { data: profile })).status()).toBe(201)
  try {
    const found = ((await (await request.get('/api/v1/directory')).json()) as { profiles: { name: string; settings: object }[] }).profiles.find((p) => p.name === name)
    expect(found?.settings).toMatchObject(bundling)
    // A route made from it works the same way.
    const made = await (await request.post('/api/v1/routes', { data: { name: `${name}-route`, date: route.date, startMinutes: 540, profile: name } })).json()
    expect(made.settings).toMatchObject(bundling)
  } finally {
    await request.delete(`/api/v1/profiles/${encodeURIComponent(name)}`)
  }
})
