// UC-01–04: looking at the list of routes.
import type { Page } from '@playwright/test'
import { allRoutes, backdoor, choose, expect, found, frame, inDays, makeRoute, names, newTag, openList, row, rows, test, type Route } from './fixtures'

const headers = (page: Page) => page.locator('[data-group-header]')
const total = (page: Page) => page.locator('[data-total]')
const block = (page: Page, title: string) => page.getByText(title, { exact: true }).locator('..').locator('..')
const percent = (part: number, whole: number) => `${whole ? Math.round((part / whole) * 100) : 0}%`
const stops = (routes: Route[]) => routes.flatMap((r) => r.destinations.filter((d) => !d.isDepot))
const search = (page: Page, text: string) => page.getByRole('textbox', { name: 'Search routes' }).fill(text)
const scroller = (page: Page) => page.getByRole('table', { name: 'Routes' }).locator('..')

const openFilters = (page: Page) => page.getByRole('button', { name: /^Filters/ }).click()
const section = (page: Page, title: string) => page.locator('summary', { hasText: new RegExp(`^${title}$`) })
const apply = (page: Page) => page.getByRole('button', { name: 'Apply', exact: true }).click()
const check = (page: Page, option: string) => page.getByRole('checkbox', { name: option, exact: true }).check()

const period = async (page: Page, preset: string) => {
  await page.getByRole('button', { name: /^(Start|Created|Dispatched) Date:/ }).click()
  await page.getByRole('button', { name: preset, exact: true }).click()
}

/** Three routes under one tag, in different states. */
async function three(request: Parameters<typeof makeRoute>[0]) {
  const tag = newTag()
  const alpha = await makeRoute(request, { name: `${tag}alpha`, stops: 3, driver: 'Driver 0001', vehicle: 'Vehicle 0001', facility: 'Facility 0001', contract: 'Contract 0001' })
  const beta = await makeRoute(request, { name: `${tag}beta`, stops: 1, driver: 'Driver 0002', vehicle: 'Vehicle 0002', date: inDays(1) })
  const gamma = await makeRoute(request, { name: `${tag}gamma`, stops: 2, date: inDays(-1) })
  await backdoor(request, alpha).status('completed')
  return { tag, alpha, beta, gamma }
}

test('UC-01.1 the list opens in Dispatch Mode, all time, grouped by date, newest first', async ({ page, request }) => {
  const dates = [...new Set((await allRoutes(request)).map((r) => r.date))].sort().reverse()
  await openList(page)
  await expect(page.getByRole('button', { name: 'Dispatch Mode', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Start Date: All time/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Group by: Start Date/ })).toBeVisible()
  await expect(headers(page).first()).toHaveAttribute('data-group-header', dates[0])
})

test('UC-01.2 the strip shows completion, visits by status and planned and actual time', async ({ page, request }) => {
  const routes = await allRoutes(request)
  const all = stops(routes)
  await openList(page)
  await expect(block(page, 'Routes completed')).toContainText(percent(routes.filter((r) => r.status === 'completed').length, routes.length))
  await expect(block(page, 'Destinations done')).toContainText(percent(all.filter((d) => d.visitStatus === 'done').length, all.length))
  await expect(block(page, 'Destinations done')).toContainText(`Failed${all.filter((d) => d.visitStatus === 'failed').length}`)
  for (const label of ['Travel', 'Service', 'Wait']) await expect(block(page, 'Planned Time')).toContainText(label)
  await expect(block(page, 'Actual Time')).toContainText('% of planned')
})

test('UC-01.3 the metrics and the Total row follow what is listed', async ({ page, request }) => {
  const { tag } = await three(request)
  await openList(page, tag)
  await expect(block(page, 'Routes completed')).toContainText('33%')
  await expect(block(page, 'Destinations done')).toContainText('6 in total')
  await expect(total(page)).toContainText('3 routes')
  await expect(total(page)).toContainText('6')
})

test('UC-01.4 the metrics strip is hidden and brought back', async ({ page }) => {
  await openList(page)
  const toggle = page.getByRole('button', { name: 'Toggle metrics', exact: true })
  await toggle.click()
  await expect(page.getByText('Routes completed')).toBeHidden()
  await toggle.click()
  await expect(page.getByText('Routes completed')).toBeVisible()
})

test('UC-01.5 the footer counts the records and averages per route', async ({ page, request }) => {
  const { tag } = await three(request)
  await openList(page, tag)
  await found(page, 3)
  await expect(page.getByRole('button', { name: 'Average Destinations Per Route: 2.00' })).toBeVisible()
  await choose(page, /^Average Destinations/, 'Average Distance Per Route')
  await expect(page.getByRole('button', { name: /^Average Distance Per Route: [\d.]+ km/ })).toBeVisible()
  await choose(page, /^Average Distance/, 'Average Duration Per Route')
  await expect(page.getByRole('button', { name: /^Average Duration Per Route: \d/ })).toBeVisible()
})

test('UC-02.1 All lists every route without groups', async ({ page, request }) => {
  const count = (await allRoutes(request)).length
  await openList(page)
  await choose(page, 'Dispatch Mode', 'All')
  await expect(headers(page)).toHaveCount(0)
  await found(page, count)
})

test('UC-02.2 Recently Created puts the newest route first', async ({ page, request }) => {
  const { tag } = await three(request)
  await openList(page, tag)
  await choose(page, 'Dispatch Mode', 'Recently Created')
  await expect(headers(page)).toHaveCount(0)
  // Created in the same minute or one after another; ties fall back to the name.
  const routes = (await allRoutes(request)).filter((r) => r.name.startsWith(tag))
  const expected = routes.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.name.localeCompare(b.name)).map((r) => r.name)
  await expect.poll(() => names(page)).toEqual(expected)
})

test('UC-02.3 Dispatch Mode groups by start date again', async ({ page }) => {
  await openList(page)
  await choose(page, 'Dispatch Mode', 'All')
  await choose(page, 'All', 'Dispatch Mode')
  await expect(headers(page).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /^Group by: Start Date/ })).toBeVisible()
})

test('UC-02.4 Exception Management lists unfinished routes with their first problem', async ({ page, request }) => {
  const tag = newTag()
  const full = { driver: 'Driver 0001', vehicle: 'Vehicle 0001', stops: 1 }
  const make = (name: string, options: object) => makeRoute(request, { ...full, name: tag + name, ...options })
  await make('overdue', { date: inDays(-1), driver: null })
  await make('nodriver', { driver: null, vehicle: null })
  await make('novehicle', { vehicle: null })
  const failed = await make('failed', {})
  await backdoor(request, failed).visit('Stop A', 'failed')
  const late = await make('late', { startMinutes: 600 })
  await backdoor(request, late).windows('Stop A', [60, 120])
  await make('healthy', {})
  const done = await make('done', { date: inDays(-1) })
  await backdoor(request, done).status('completed')

  await openList(page, tag)
  await choose(page, 'Dispatch Mode', 'Exception Management')
  await found(page, 5)
  const reasons = { overdue: 'Overdue', nodriver: 'No driver', novehicle: 'No vehicle', failed: 'Failed destination', late: 'Missed time window' }
  for (const [name, reason] of Object.entries(reasons)) await expect(row(page, tag + name)).toContainText(reason)
})

test('UC-03.1 a route is found by its name', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openList(page, route.name.toLowerCase())
  await found(page, 1)
  await expect(row(page, route.name)).toBeVisible()
})

test('UC-03.2 routes are found by user and by vehicle', async ({ page, request }) => {
  const routes = await allRoutes(request)
  const has = (text: string) => routes.filter((r) => [r.name, r.driver, r.vehicle].some((v) => v?.includes(text))).length
  await openList(page, 'driver 0001')
  await found(page, has('Driver 0001'))
  await search(page, 'Vehicle 0002')
  await found(page, has('Vehicle 0002'))
})

test('UC-03.3 nothing found shows an empty state', async ({ page }) => {
  await openList(page, 'no such route')
  await expect(page.getByText('No routes match these conditions.')).toBeVisible()
  await found(page, 0)
})

test('UC-03.4 filtering by status counts the conditions on the button', async ({ page, request }) => {
  const { tag, alpha } = await three(request)
  await openList(page, tag)
  await openFilters(page)
  await section(page, 'Status').click()
  await check(page, 'Completed')
  await apply(page)
  await expect.poll(() => names(page)).toEqual([alpha.name])
  await expect(page.getByRole('button', { name: /^Filters/ })).toHaveText(/Filters1/)
})

test('UC-03.5 user, vehicle, facility and contract filters, with Unassigned', async ({ page, request }) => {
  const { tag, alpha, beta, gamma } = await three(request)
  await openList(page, tag)
  await openFilters(page)
  await section(page, 'User').click()
  await check(page, 'Driver 0001')
  await check(page, 'Unassigned')
  await apply(page)
  await found(page, 2)
  await expect(row(page, beta.name)).toHaveCount(0)

  await openFilters(page)
  await section(page, 'Facility').click()
  await page.locator('details', { has: section(page, 'Facility') }).getByRole('checkbox', { name: 'Unassigned' }).check()
  await apply(page)
  await expect.poll(() => names(page)).toEqual([gamma.name])

  await openFilters(page)
  await page.getByRole('button', { name: 'Reset' }).click()
  for (const [title, option] of [['Vehicle', 'Vehicle 0001'], ['Contract', 'Contract 0001']]) {
    await openFilters(page)
    await section(page, title).click()
    await check(page, option)
    await apply(page)
  }
  await expect.poll(() => names(page)).toEqual([alpha.name])
})

test('UC-03.6 filtering by planned duration and distance', async ({ page, request }) => {
  const tag = newTag()
  const near = await makeRoute(request, { name: `${tag}near`, stops: 1 })
  const far = await makeRoute(request, { name: `${tag}far`, stops: 8 })
  const [a, b] = [(await (await request.get(`/api/v1/routes/${near.id}/schedule`)).json()), (await (await request.get(`/api/v1/routes/${far.id}/schedule`)).json())]
  await openList(page, tag)

  await openFilters(page)
  await section(page, 'Planned Total Distance \\(km\\)').click()
  await page.getByLabel('Planned Total Distance (km), min').fill(String(Math.ceil(a.distanceKm) + 1))
  await apply(page)
  await expect.poll(() => names(page)).toEqual([far.name])

  await openFilters(page)
  await page.getByRole('button', { name: 'Reset' }).click()
  await openFilters(page)
  await section(page, 'Planned Total Route Duration \\(h\\)').click()
  await page.getByLabel('Planned Total Route Duration (h), max').fill(((a.durationMin + b.durationMin) / 120).toFixed(2))
  await apply(page)
  await expect.poll(() => names(page)).toEqual([near.name])
})

test('UC-03.7 the filters themselves are searched', async ({ page }) => {
  await openList(page)
  await openFilters(page)
  await page.getByRole('textbox', { name: 'Search filters' }).fill('contr')
  await expect(page.locator('summary')).toHaveText(['Contract'])
})

test('UC-03.8 Reset clears every filter and closing without Apply changes nothing', async ({ page, request }) => {
  const { tag } = await three(request)
  await openList(page, tag)
  await openFilters(page)
  await section(page, 'Status').click()
  await check(page, 'Completed')
  await page.keyboard.press('Escape')
  await found(page, 3)

  await openFilters(page)
  await section(page, 'Status').click()
  await expect(page.getByRole('checkbox', { name: 'Completed' })).not.toBeChecked()
  await check(page, 'Completed')
  await apply(page)
  await found(page, 1)
  await openFilters(page)
  await page.getByRole('button', { name: 'Reset' }).click()
  await found(page, 3)
})

test('UC-03.9 ready periods narrow by start date, weeks from Monday', async ({ page, request }) => {
  const dates = (await allRoutes(request)).map((r) => r.date)
  const now = new Date()
  const monday = -((now.getDay() + 6) % 7)
  const month = (offset: number) => {
    const first = new Date(now.getFullYear(), now.getMonth() + offset, 1)
    return `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}`
  }
  const between = (from: number, to: number) => (d: string) => d >= inDays(from) && d <= inDays(to)
  const presets: Record<string, (date: string) => boolean> = {
    Yesterday: between(-1, -1),
    Today: between(0, 0),
    Tomorrow: between(1, 1),
    'This Week': between(monday, monday + 6),
    'Next Week': between(monday + 7, monday + 13),
    'Next 7 Days': between(0, 6),
    'Next Month': (d) => d.startsWith(month(1)),
    'This Month': (d) => d.startsWith(month(0)),
    'Last Week': between(monday - 7, monday - 1),
    'Last Month': (d) => d.startsWith(month(-1)),
    'Last 7 Days': between(-6, 0),
    'Last 30 Days': between(-29, 0),
    'This Year': (d) => d.startsWith(String(now.getFullYear())),
    'All time': () => true,
  }
  await openList(page)
  for (const [preset, matches] of Object.entries(presets)) {
    await period(page, preset)
    await found(page, dates.filter(matches).length)
  }
})

test('UC-03.10 a custom range is applied, a backwards one cannot be', async ({ page, request }) => {
  const { tag, alpha, gamma } = await three(request)
  await openList(page, tag)
  await page.getByRole('button', { name: /^Start Date:/ }).click()
  await page.getByLabel('From', { exact: true }).fill(inDays(0))
  await page.getByLabel('To', { exact: true }).fill(inDays(-1))
  await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeDisabled()
  await page.getByLabel('From', { exact: true }).fill(inDays(-1))
  await page.getByLabel('To', { exact: true }).fill(inDays(0))
  await apply(page)
  await expect.poll(async () => (await names(page)).sort()).toEqual([alpha.name, gamma.name])
})

test('UC-03.11 the period can follow the creation or dispatch date', async ({ page, request }) => {
  const { tag, beta } = await three(request)
  await backdoor(request, beta).dispatch()
  await openList(page, tag)
  await period(page, 'Today')
  await found(page, 1)

  // The menu stays open after the choice of date, so the period is chosen again in it.
  await page.getByRole('button', { name: /^Start Date:/ }).click()
  await page.getByRole('button', { name: 'Created Date', exact: true }).click()
  await page.keyboard.press('Escape')
  await found(page, 3)

  await page.getByRole('button', { name: /^Created Date:/ }).click()
  await page.getByRole('button', { name: 'Dispatched Date', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect.poll(() => names(page)).toEqual([beta.name])
})

test('UC-04.1 routes are grouped by date, status, user, vehicle or not at all', async ({ page, request }) => {
  const { tag } = await three(request)
  await openList(page, tag)
  await expect(headers(page)).toHaveCount(3)
  await expect(headers(page).first()).toContainText('1 Routes · 1 Destinations')
  await expect(page.locator('[data-group-footer]').first()).toContainText('Sub-total')

  const groups = { 'Route Status': ['completed', 'planned'], User: ['Driver 0001', 'Driver 0002', 'Unassigned'], Vehicle: ['Unassigned', 'Vehicle 0001', 'Vehicle 0002'] }
  let current = 'Start Date'
  for (const [by, keys] of Object.entries(groups)) {
    await choose(page, new RegExp(`^Group by: ${current}`), by)
    current = by
    await expect.poll(() => headers(page).evaluateAll((all) => all.map((e) => e.getAttribute('data-group-header')))).toEqual(keys)
  }
  await choose(page, /^Group by:/, 'None')
  await expect(headers(page)).toHaveCount(0)
  await expect(rows(page)).toHaveCount(3)
})

test('UC-04.2 a group is collapsed and expanded', async ({ page, request }) => {
  const { tag } = await three(request)
  await openList(page, tag)
  const first = headers(page).first().getByRole('button')
  await first.click()
  await expect(first).toHaveAttribute('aria-expanded', 'false')
  await expect(rows(page)).toHaveCount(2)
  await first.click()
  await expect(rows(page)).toHaveCount(3)
})

test('UC-04.3 a column title sorts, a second click reverses', async ({ page, request }) => {
  const { tag, alpha, beta, gamma } = await three(request)
  await openList(page, tag)
  await choose(page, /^Group by:/, 'None')
  const title = page.getByRole('columnheader').getByRole('button', { name: /^Destinations/ })
  await title.click()
  await expect(page.getByRole('columnheader', { name: /^Destinations/ })).toHaveAttribute('aria-sort', 'ascending')
  await expect.poll(() => names(page)).toEqual([beta.name, gamma.name, alpha.name])
  await title.click()
  await expect.poll(() => names(page)).toEqual([alpha.name, gamma.name, beta.name])
})

test('UC-04.4 columns are switched on and off, except the name', async ({ page, request }) => {
  const { tag } = await three(request)
  await openList(page, tag)
  const hidden = ['Planned Distance', 'Planned Duration', 'Facility', 'Contract', 'Failed', 'Skipped', 'Late']
  for (const name of hidden) await expect(page.getByRole('columnheader', { name, exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Columns' }).click()
  await expect(page.getByRole('button', { name: 'Route Name', exact: true })).toHaveCount(1) // only the column title
  for (const name of hidden) await page.getByRole('button', { name, exact: true }).first().click()
  await page.getByRole('button', { name: 'Assigned User', exact: true }).first().click()
  await page.keyboard.press('Escape')
  for (const name of hidden) await expect(page.getByRole('columnheader', { name, exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Assigned User' })).toHaveCount(0)
  await expect(total(page)).toContainText(' km')
})

test('UC-04.5 only the rows on screen are in the DOM, grouped or not', async ({ page, request }) => {
  const count = (await allRoutes(request)).length
  expect(count).toBeGreaterThanOrEqual(200)
  await openList(page)
  expect(await rows(page).count()).toBeLessThan(60)
  await choose(page, /^Group by:/, 'None')
  expect(await rows(page).count()).toBeLessThan(60)
  await scroller(page).evaluate((e) => e.scrollTo({ top: e.scrollHeight }))
  await expect(rows(page).last()).toContainText(String(count))
})

test('UC-04.6 the group header, its sub-total and the Total row do not move while scrolling', async ({ page }) => {
  await openList(page)
  await choose(page, /^Group by:/, 'Route Status')
  const first = (await headers(page).first().getAttribute('data-group-header'))!
  const positions = () =>
    scroller(page).evaluate((table, key) => {
      const box = table.getBoundingClientRect()
      const at = (selector: string) => table.querySelector(selector)?.getBoundingClientRect()
      return {
        header: Math.round(at(`[data-group-header="${key}"]`)!.top - box.top),
        footer: Math.round(box.bottom - at(`[data-group-footer="${key}"]`)!.bottom),
        total: Math.round(box.bottom - at('[data-total]')!.bottom),
      }
    }, first)
  const seen = new Set<string>()
  // Well inside the first group, which is much taller than the screen.
  for (let step = 0; step < 20; step++) {
    await scroller(page).evaluate((e, y) => e.scrollTo({ top: y }), 60 + step * 97)
    await frame(page)
    seen.add(JSON.stringify(await positions()))
  }
  expect([...seen]).toHaveLength(1)
  expect(JSON.parse([...seen][0]).header).toBe(40)
})

test('UC-04.7 scrolled sideways, the group name and Total stay in view', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 })
  await openList(page)
  const label = headers(page).first().getByRole('button')
  const title = total(page).getByText('Total', { exact: true })
  const before = [(await label.boundingBox())!.x, (await title.boundingBox())!.x]
  await scroller(page).evaluate((e) => e.scrollTo({ left: 400 }))
  await frame(page)
  expect(await scroller(page).evaluate((e) => e.scrollLeft)).toBeGreaterThan(200)
  expect((await title.boundingBox())!.x).toBe(before[1])
  await expect(label).toBeInViewport({ ratio: 1 })
})

test('UC-04.8 collapsing a group by its pinned header returns to its start', async ({ page }) => {
  await openList(page)
  await choose(page, /^Group by:/, 'Route Status')
  await scroller(page).evaluate((e) => e.scrollTo({ top: 1500 }))
  await frame(page)
  await headers(page).first().getByRole('button').click()
  await expect.poll(() => scroller(page).evaluate((e) => e.scrollTop)).toBe(0)
  await expect(headers(page).nth(1)).toBeVisible()
})

test('UC-04.9 new search, sorting or grouping starts from the top', async ({ page }) => {
  await openList(page)
  const down = async () => {
    await scroller(page).evaluate((e) => e.scrollTo({ top: 2000 }))
    await expect.poll(() => scroller(page).evaluate((e) => e.scrollTop)).toBeGreaterThan(1000)
  }
  const atTop = () => expect.poll(() => scroller(page).evaluate((e) => e.scrollTop)).toBe(0)
  await down()
  await search(page, 'a')
  await atTop()
  await down()
  await page.getByRole('columnheader').getByRole('button', { name: 'Route Name' }).click()
  await atTop()
  await down()
  await choose(page, /^Group by:/, 'None')
  await atTop()
})
