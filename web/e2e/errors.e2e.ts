// UC-31: failures and refusals.
import { backdoor, expect, makeRoute, openEditor, openList, openStop, stopRow, test, visit } from './fixtures'

test('UC-31.1 a refused change shows the reason and the data is read again', async ({ page, request, errors }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await openStop(page, 'Stop A')
  // Someone else locks the route while it is open here.
  await backdoor(request, route).lock()
  await page.getByLabel('Alias').fill('Too late')
  await page.getByLabel('Alias').press('Enter')
  await expect(page.getByRole('alert')).toContainText('Not saved: Route is locked')
  await expect(page.getByRole('status')).toContainText('Route is locked.')
  await expect(stopRow(page, 'Stop A')).toBeVisible()
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(errors).toEqual([expect.stringContaining('409')])
  errors.length = 0
})

test('UC-31.2 without the API a message offers to try again', async ({ page, errors }) => {
  await page.route('**/api/v1/routes', (route) => route.abort())
  await visit(page, '/#/routes')
  await expect(page.getByRole('alert')).toContainText('Cannot load routes')
  await page.unroute('**/api/v1/routes')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('table', { name: 'Routes' })).toBeVisible()
  expect(errors.length).toBeGreaterThan(0)
  errors.length = 0
})

test('UC-31.3 loading is announced', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/v1/routes', async (route) => {
    await held
    await route.continue()
  })
  await visit(page, '/#/routes')
  await expect(page.getByText('Loading routes…')).toBeVisible()
  release()
  await expect(page.getByRole('table', { name: 'Routes' })).toBeVisible()
})

test('UC-31.4 a link to a missing route says so and leads back', async ({ page }) => {
  await visit(page, '/#/routes/no-such-route')
  await expect(page.getByText('Route not found.')).toBeVisible()
  await page.getByRole('link', { name: 'Back to routes' }).click()
  await expect(page.getByRole('table', { name: 'Routes' })).toBeVisible()
})

test('UC-31.5 without map tiles there is a message and the pins stay', async ({ page, request, errors }) => {
  const route = await makeRoute(request, { stops: 1 })
  await page.route('https://tiles.openfreemap.org/**', (r) => r.abort())
  await openEditor(page, route)
  await expect(page.getByText('Map tiles could not be loaded.')).toBeVisible()
  await expect(page.locator('.maplibregl-marker')).toHaveCount(2)
  errors.length = 0
})

test('UC-31.6 menu items that do nothing yet are disabled and say so', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  const stub = async (name: string) => {
    const item = page.getByRole('button', { name, exact: true })
    await expect(item).toBeDisabled()
    await expect(item).toHaveAttribute('title', 'Not implemented yet')
  }
  await openEditor(page, route)
  for (const [menu, ...items] of [['File', 'Share'], ['Edit', 'Assign Crew'], ['Insert', 'Break'], ['Route', 'Refresh Directions'], ['Operations', 'Dynamic Insert']]) {
    await page.getByRole('button', { name: menu, exact: true }).click()
    for (const item of items) await stub(item)
    await page.keyboard.press('Escape')
  }

  await openList(page, route.name)
  await page.getByRole('button', { name: `Actions for ${route.name}` }).click()
  for (const item of ['Create Recurring Schedule', 'View Manifest', 'Share']) await stub(item)
  await page.keyboard.press('Escape')
  await page.getByRole('checkbox', { name: `Select ${route.name}` }).check()
  await page.getByRole('button', { name: 'Bulk Actions' }).click()
  for (const item of ['Merge Selected Routes', 'Compare Selected Routes']) await stub(item)
})
