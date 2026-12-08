// UC-49: where new routes start.
import type { APIRequestContext, Page } from '@playwright/test'
import { expect, getRoute, makeRoute, test, visit } from './fixtures'

const section = (page: Page) => page.getByRole('region', { name: 'Start of new routes' })
const NOT_SET = 'Not set: new routes start at a demonstration point'
// One database serves every test: whoever sets a start of their own puts it back.
const reset = async (request: APIRequestContext) => expect((await request.delete('/api/v1/directory/depot')).ok()).toBe(true)
test.afterEach(({ request }) => reset(request))

const openTeam = async (page: Page) => {
  await visit(page, '/#/team')
  await expect(section(page)).toBeVisible()
}

test('UC-49.1 the start is found by its address on the Team page', async ({ page }) => {
  await openTeam(page)
  const box = section(page)
  await expect(box).toContainText(NOT_SET)
  await box.getByRole('button', { name: 'Set address' }).click()
  await box.getByLabel('Search address').fill('40 Known St')
  await box.getByLabel('Search address').press('Enter')
  await box.getByRole('list', { name: 'Found addresses' }).getByRole('button').click()
  await expect(box).toContainText('40 Known St, Houston, TX (29.81000, -95.36000)')
  await openTeam(page)
  await expect(box).toContainText('40 Known St, Houston, TX')
})

test('UC-49.2 new routes start there, those already made do not move', async ({ request }) => {
  const old = await makeRoute(request, { stops: 1 })
  const set = await request.put('/api/v1/directory/depot', { data: { address: 'Our yard', lat: 29.9, lng: -95.5 } })
  expect(set.ok()).toBe(true)
  const made = await makeRoute(request, { stops: 1 })
  expect(made.destinations[0]).toMatchObject({ address: 'Our yard', lat: 29.9, lng: -95.5, isDepot: true })
  expect((await getRoute(request, old.id)).destinations[0]).toEqual(old.destinations[0])
  // A list shared between vehicles starts there too.
  const vehicle = `Yard van ${made.id}`
  expect((await request.post('/api/v1/directory/vehicles', { data: { name: vehicle } })).ok()).toBe(true)
  const plan = await request.post('/api/v1/plans', {
    data: { name: 'From the yard', date: made.date, startMinutes: 540, endMinutes: 1020, vehicles: [{ vehicle }], stops: [{ alias: 'A', address: 'B', lat: 29.8, lng: -95.4 }] },
  })
  expect(plan.ok(), await plan.text()).toBe(true)
  const { created } = (await plan.json()) as { created: { destinations: { address: string }[] }[] }
  expect(created[0].destinations[0].address).toBe('Our yard')
})

test('UC-49.3 coordinates do instead of an address, and Reset brings the demonstration point back', async ({ page, request }) => {
  await openTeam(page)
  const box = section(page)
  await box.getByRole('button', { name: 'Set address' }).click()
  await expect(box.getByRole('button', { name: 'Use' })).toBeDisabled()
  await box.getByLabel('Or its coordinates').fill('29.9, -95.5')
  await box.getByRole('button', { name: 'Use' }).click()
  await expect(box).toContainText('29.9, -95.5 (29.90000, -95.50000)')
  await box.getByRole('button', { name: 'Reset' }).click()
  await expect(box).toContainText(NOT_SET)
  expect((await makeRoute(request, { stops: 0 })).destinations[0].address).toBe('315 N Main St, Houston, TX 77002')
})
