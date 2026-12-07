// UC-21–24: the map, the timeline, the destinations table, plan against actual, export.
import type { Page } from '@playwright/test'
import { allRoutes, backdoor, choose, expect, makeRoute, newTag, openEditor, openList, rowMenu, test, type Route } from './fixtures'

const map = (page: Page) => page.getByRole('region', { name: 'Routes map' })
const timeline = (page: Page) => page.getByRole('region', { name: 'Timeline' })
const pin = (page: Page, route: Route, alias = 'Stop A') => map(page).getByRole('button', { name: `${route.name}: ${alias}`, exact: true })
const pins = (page: Page) => map(page).getByRole('button', { name: /: / })
const toggle = (page: Page, what: 'map' | 'timeline' | 'metrics panel') => page.getByRole('button', { name: `Toggle ${what}`, exact: true }).click()
const eye = (page: Page, route: Route) => page.getByRole('button', { name: new RegExp(`^(Show|Hide) ${route.name} (on|from) map$`) })
const panel = (page: Page) => page.getByRole('complementary', { name: 'Route Metrics' })
const columns = (page: Page) => page.getByRole('dialog', { name: 'Display Columns' })

async function several(request: Parameters<typeof makeRoute>[0], count: number, stops = 2) {
  const tag = newTag()
  const routes: Route[] = []
  for (let i = 0; i < count; i++) routes.push(await makeRoute(request, { name: `${tag}${String(i).padStart(2, '0')}`, stops }))
  return { tag, routes }
}

test('UC-21.1 the map opens with the first three routes of the list', async ({ page, request }) => {
  const { tag, routes } = await several(request, 4, 1)
  await openList(page, tag)
  await toggle(page, 'map')
  // The start and one stop of each of three routes.
  await expect(pins(page)).toHaveCount(6)
  for (const route of routes.slice(0, 3)) await expect(pin(page, route)).toBeVisible()
  await expect(pin(page, routes[3])).toHaveCount(0)
})

test('UC-21.2 the eye adds and removes routes, an empty map says what to do', async ({ page, request }) => {
  const { tag, routes } = await several(request, 1, 1)
  await openList(page, tag)
  await toggle(page, 'map')
  await eye(page, routes[0]).click()
  await expect(pins(page)).toHaveCount(0)
  await expect(map(page).getByText('Turn on the eye of a route to see it here')).toBeVisible()
  await eye(page, routes[0]).click()
  await expect(pin(page, routes[0])).toBeVisible()
})

test('UC-21.3 no more than ten routes are shown at once', async ({ page, request }) => {
  const { tag, routes } = await several(request, 11, 1)
  await openList(page, tag)
  await toggle(page, 'map')
  for (const route of routes.slice(3)) await eye(page, route).click()
  await expect(pins(page)).toHaveCount(20)
  await expect(page.getByRole('button', { name: /^Hide .* from map$/ })).toHaveCount(10)
  await expect(pin(page, routes[10])).toHaveCount(0)
})

test('UC-21.4 View on Map leaves only that route', async ({ page, request }) => {
  const { tag, routes } = await several(request, 11, 1)
  await openList(page, tag)
  await toggle(page, 'map')
  await rowMenu(page, routes[10].name, 'View on Map')
  await expect(pins(page)).toHaveCount(2)
  await expect(pin(page, routes[10])).toBeVisible()
  await toggle(page, 'map')
  await rowMenu(page, routes[4].name, 'View on Map')
  await expect(pins(page)).toHaveCount(2)
  await expect(pin(page, routes[4])).toBeVisible()
})

test('UC-21.5 a pin opens a card that links to the route', async ({ page, request }) => {
  const { tag, routes } = await several(request, 1)
  await openList(page, tag)
  await toggle(page, 'map')
  await pin(page, routes[0], 'Stop B').click()
  await expect(map(page)).toContainText('101 Test St')
  await expect(map(page)).toContainText('Delivery · Pending')
  await map(page).getByRole('button', { name: 'Close' }).click()
  await expect(map(page).getByText('101 Test St')).toHaveCount(0)
  await pin(page, routes[0]).click()
  await map(page).getByRole('link', { name: routes[0].name }).click()
  await expect(page.getByRole('heading', { level: 1, name: routes[0].name })).toBeVisible()
})

test('UC-21.6 lines, arrows and arrival times are switched in the map settings', async ({ page, request }) => {
  const { tag, routes } = await several(request, 1, 3)
  await openList(page, tag)
  await toggle(page, 'map')
  const canvas = map(page).locator('canvas')
  const picture = async () => (await canvas.screenshot()).toString('base64')
  /** The map redraws after a change; wait until it differs. */
  const changes = async (action: () => Promise<void>) => {
    await page.waitForTimeout(700)
    const before = await picture()
    await action()
    await expect.poll(picture).not.toBe(before)
  }
  await page.getByRole('button', { name: 'Map settings' }).click()
  await changes(() => page.getByRole('checkbox', { name: 'Direction arrows' }).uncheck())
  await changes(() => page.getByRole('checkbox', { name: 'Route lines' }).uncheck())
  await expect(pin(page, routes[0])).toHaveText('1')
  await page.getByRole('checkbox', { name: 'ETAs' }).check()
  await expect(pin(page, routes[0])).toHaveText(/^1 · \d\d:\d\d [AP]M$/)
})

test('UC-21.7 the map goes full screen and zooms', async ({ page, request }) => {
  const { tag, routes } = await several(request, 1)
  await openList(page, tag)
  await toggle(page, 'map')
  await page.getByRole('button', { name: 'Full screen' }).click()
  expect(await map(page).boundingBox()).toMatchObject({ x: 0, y: 0, width: 1440, height: 900 })
  await page.getByRole('button', { name: 'Exit full screen' }).click()
  expect((await map(page).boundingBox())!.width).toBeLessThan(1000)

  const gap = async () => Math.abs((await pin(page, routes[0], 'Stop B').boundingBox())!.y - (await pin(page, routes[0]).boundingBox())!.y)
  await page.waitForTimeout(800)
  const before = await gap()
  await map(page).getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(gap).toBeGreaterThan(before * 1.7)
  await map(page).getByRole('button', { name: 'Zoom out' }).click()
  await expect.poll(gap).toBeLessThan(before * 1.2)
})

test('UC-21.8 the timeline has a bar per route with cards on hover', async ({ page, request }) => {
  const { tag, routes } = await several(request, 2)
  await openList(page, tag)
  await toggle(page, 'timeline')
  await expect(timeline(page).getByRole('link')).toHaveCount(2)
  await timeline(page).getByRole('link', { name: new RegExp(routes[0].name) }).hover()
  await expect(page.getByRole('tooltip')).toContainText('Planned Distance')
  await timeline(page).getByRole('button', { name: /^Stop B/ }).first().hover()
  await expect(page.getByRole('tooltip')).toContainText('101 Test St')
  await expect(page.getByRole('tooltip')).toContainText('Service Time')
})

test('UC-21.9 the timeline zooms and a route is removed from it', async ({ page, request }) => {
  const { tag, routes } = await several(request, 1)
  await openList(page, tag)
  await toggle(page, 'timeline')
  const at = async (alias: string) => (await timeline(page).getByRole('button', { name: new RegExp(`^${alias}`) }).boundingBox())!.x
  /** Pixels between two stops: blocks have a minimum width, distances do not. */
  const width = async () => (await at('Stop B')) - (await at('Stop A'))
  const before = await width()
  await timeline(page).getByRole('button', { name: 'Zoom timeline in' }).click()
  await expect.poll(width).toBeGreaterThan(before)
  await timeline(page).getByRole('button', { name: 'Zoom timeline in' }).click()
  await expect(timeline(page).getByRole('button', { name: 'Zoom timeline in' })).toBeDisabled()
  await timeline(page).getByRole('button', { name: `Remove ${routes[0].name} from timeline` }).click()
  await expect(timeline(page)).toContainText('Turn on the eye of a route to see its timeline.')
})

test('UC-21.10 the timeline marks waiting, lateness, failed and skipped stops', async ({ page, request }) => {
  const { tag, routes } = await several(request, 1, 4)
  const api = backdoor(request, routes[0])
  await api.windows('Stop A', [720, 780])
  await api.windows('Stop B', [60, 120])
  await api.visit('Stop C', 'failed')
  await api.visit('Stop D', 'skipped')
  await openList(page, tag)
  await toggle(page, 'timeline')
  const stop = (alias: string) => timeline(page).getByRole('button', { name: new RegExp(`^${alias}`) })
  await expect(timeline(page).getByTitle(/^Wait \d+ min$/)).toHaveCount(1)
  await stop('Stop B').hover()
  await expect(page.getByRole('tooltip')).toContainText('(late)')
  await expect(timeline(page).getByRole('img', { name: 'Stop B: missed time window' })).toBeVisible()
  await expect(timeline(page).getByRole('img', { name: /missed time window/ })).toHaveCount(1)
  await expect(stop('Stop C').locator('svg')).toHaveClass(/lucide-x/)
  await expect(stop('Stop D').locator('svg')).toHaveClass(/lucide-skip-forward/)
})

test('UC-22.1 the destinations of the listed routes replace the routes table and back', async ({ page, request }) => {
  const { tag } = await several(request, 2, 3)
  await openList(page, tag)
  await page.getByRole('button', { name: 'View Destinations' }).click()
  await expect(page.getByRole('table', { name: 'Destinations' }).getByRole('row')).toHaveCount(7)
  await expect(page.getByText('6 destinations in 2 routes')).toBeVisible()
  await page.getByRole('textbox', { name: 'Search routes' }).fill(`${tag}00`)
  await expect(page.getByText('3 destinations in 1 routes')).toBeVisible()
  await page.getByRole('button', { name: 'View Routes' }).click()
  await expect(page.getByRole('table', { name: 'Routes' })).toBeVisible()
})

test('UC-22.2 the destinations table keeps only the visible rows in the DOM', async ({ page, request }) => {
  const total = (await allRoutes(request)).reduce((n, r) => n + r.destinations.length - 1, 0)
  expect(total).toBeGreaterThan(500)
  await openList(page)
  await page.getByRole('button', { name: 'View Destinations' }).click()
  const table = page.getByRole('table', { name: 'Destinations' })
  await expect(table).toHaveAttribute('aria-rowcount', String(total + 1))
  expect(await table.getByRole('row').count()).toBeLessThan(60)
  await table.locator('..').evaluate((e) => e.scrollTo({ top: e.scrollHeight }))
  await expect.poll(() => table.getByRole('row').count()).toBeGreaterThan(5)
})

test('UC-22.3 a destination row shows status, windows, lateness and links to its route', async ({ page, request }) => {
  const { tag, routes } = await several(request, 1)
  await backdoor(request, routes[0]).windows('Stop A', [60, 120])
  await backdoor(request, routes[0]).visit('Stop B', 'skipped')
  await openList(page, tag)
  await page.getByRole('button', { name: 'View Destinations' }).click()
  const line = (alias: string) => page.getByRole('row').filter({ hasText: alias })
  await expect(line('Stop A')).toContainText('01:00 AM – 02:00 AM')
  await expect(line('Stop A').locator('.text-red-700')).toHaveText(/\d\d:\d\d [AP]M/)
  await expect(line('Stop B')).toContainText('Skipped')
  await line('Stop B').getByRole('link').click()
  await expect(page.getByRole('heading', { level: 1, name: routes[0].name })).toBeVisible()
})

test('UC-23.1 the panel covers the visible routes, or the selected ones', async ({ page, request }) => {
  const { tag, routes } = await several(request, 2)
  await openList(page, tag)
  await toggle(page, 'metrics panel')
  await expect(panel(page)).toContainText('2 Routes')
  await page.getByRole('checkbox', { name: `Select ${routes[0].name}` }).check()
  await expect(panel(page)).toContainText('1 Selected Routes')
})

test('UC-23.2 plan, actual and their share, actual only from reported visits', async ({ page, request }) => {
  const { tag, routes } = await several(request, 1, 4)
  await openList(page, tag)
  await toggle(page, 'metrics panel')
  const line = panel(page).getByRole('row').filter({ hasText: 'Destinations Count' })
  await expect(line.getByRole('cell')).toHaveText(['4', '0', '0%'])
  await backdoor(request, routes[0]).visit('Stop A', 'done')
  await openList(page, tag)
  await toggle(page, 'metrics panel')
  await expect(line.getByRole('cell')).toHaveText(['4', '1', '25%'])
})

test('UC-23.3 rows are chosen by search, section, all and reset, and Cancel discards', async ({ page, request }) => {
  const { tag } = await several(request, 1)
  await openList(page, tag)
  await toggle(page, 'metrics panel')
  const open = () => panel(page).getByRole('button', { name: 'Choose columns' }).click()
  const shown = (label: string) => panel(page).getByRole('rowheader', { name: label, exact: true })
  const box = (label: string) => columns(page).getByRole('checkbox', { name: label, exact: true })

  await open()
  await columns(page).getByRole('textbox', { name: 'Search columns' }).fill('cube')
  await box('Cube').uncheck()
  await columns(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(shown('Cube')).toBeVisible()

  await open()
  await box('Cube').uncheck()
  await columns(page).getByRole('button', { name: 'Apply' }).click()
  await expect(shown('Cube')).toHaveCount(0)
  await expect(shown('Weight')).toBeVisible()

  await open()
  await box('Select All').check()
  await box('Select All').uncheck()
  await columns(page).getByRole('button', { name: 'Apply' }).click()
  await expect(panel(page).getByRole('rowheader')).toHaveCount(0)

  await open()
  await columns(page).locator('fieldset').first().getByRole('checkbox').first().check()
  await columns(page).getByRole('button', { name: 'Apply' }).click()
  await expect(panel(page).getByRole('rowheader').first()).toBeVisible()
  await expect(shown('Cube')).toHaveCount(0)

  await open()
  await columns(page).getByRole('button', { name: 'Reset to Default' }).click()
  await columns(page).getByRole('button', { name: 'Apply' }).click()
  await expect(shown('Cube')).toBeVisible()
})

test('UC-23.4 the chosen rows are remembered by the browser', async ({ page, request }) => {
  const { tag } = await several(request, 1)
  await openList(page, tag)
  await toggle(page, 'metrics panel')
  await panel(page).getByRole('button', { name: 'Choose columns' }).click()
  await columns(page).getByRole('checkbox', { name: 'Cube' }).uncheck()
  await columns(page).getByRole('button', { name: 'Apply' }).click()
  await openList(page, tag)
  await toggle(page, 'metrics panel')
  await expect(panel(page).getByRole('rowheader', { name: 'Weight', exact: true })).toBeVisible()
  await expect(panel(page).getByRole('rowheader', { name: 'Cube', exact: true })).toHaveCount(0)
})

async function csv(page: Page, name: string, click: () => Promise<void>) {
  const [download] = await Promise.all([page.waitForEvent('download'), click()])
  expect(download.suggestedFilename()).toBe(`${name}.csv`)
  let text = ''
  for await (const chunk of await download.createReadStream()) text += chunk
  return text.trim().split('\r\n')
}

test('UC-24.1 the list exports the stops in order with their visit data', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  const api = backdoor(request, route)
  await api.windows('Stop A', [600, 660])
  await api.visit('Stop A', 'failed')
  await api.note('Stop A', 'gate closed')
  await openList(page, route.name)
  const lines = await csv(page, route.name, () => rowMenu(page, route.name, 'Export CSV'))
  expect(lines).toHaveLength(4)
  expect(lines[0]).toContain('Time Windows')
  for (const part of ['Stop A', '100 Test St', '10:00 AM – 11:00 AM', 'Failed', 'gate closed']) expect(lines[2]).toContain(part)
  expect(lines[3]).toContain('Stop B')
})

test('UC-24.2 the editor exports the same file', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 2 })
  await openList(page, route.name)
  const fromList = await csv(page, route.name, () => rowMenu(page, route.name, 'Export CSV'))
  await openEditor(page, route)
  expect(await csv(page, route.name, () => choose(page, 'File', 'Export CSV'))).toEqual(fromList)
})

test('UC-24.3 Print opens the print dialog of the browser', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await page.addInitScript(() => {
    window.print = () => document.body.setAttribute('data-printed', 'yes')
  })
  await openEditor(page, route)
  await choose(page, 'File', 'Print')
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes')
})
