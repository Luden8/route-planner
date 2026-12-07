// UC-46: a driver on the road, as seen by the dispatcher.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { API, PASSWORD } from './auth'
import { backdoor, expect, getRoute, makeRoute, openEditor, stopRow, test } from './fixtures'

const marker = 'Driver position'

test('UC-46.1 with the path shown, new positions and visits appear by themselves', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2, driver: 'Driver 0001' })
  const driver = backdoor(request, route)
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Tracking' }).click()
  await page.getByRole('checkbox', { name: 'Tracking Path' }).check()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: marker })).toHaveCount(0)
  await driver.track([{ second: 33000, lat: 29.775, lng: -95.36, speedKmh: 30 }])
  await expect(page.getByRole('button', { name: marker })).toBeVisible()
  await driver.visit('Stop A', 'done')
  await expect(stopRow(page, 'Stop A')).toContainText('Done')
  await expect(page.getByRole('button', { name: 'Started', exact: true })).toBeVisible()
})

test('UC-46.2 the emulator drives a route to its end, reporting positions and visits', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 3 })
  execFileSync('go', ['run', './cmd/drive', '-api', API, '-password', PASSWORD, '-route', route.id, '-speed', '1000000'], {
    cwd: fileURLToPath(new URL('../../server', import.meta.url)),
    timeout: 60_000,
  })
  const done = await getRoute(request, route.id)
  expect(done.status).toBe('completed')
  for (const d of done.destinations.slice(1)) {
    expect(d.visitStatus).toBe('done')
    expect(d.departedAt!).toBeGreaterThan(d.arrivedAt!)
  }
  const { points } = (await (await request.get(`/api/v1/routes/${route.id}/tracking`)).json()) as { points: { second: number }[] }
  expect(points.length).toBeGreaterThan(5)
  await openEditor(page, done)
  await expect(page.getByRole('button', { name: 'Completed', exact: true })).toBeVisible()
})
