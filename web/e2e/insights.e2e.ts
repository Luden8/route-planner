// UC-65: business insights, what the routes of some days came to.
import type { APIRequestContext, Locator, Page } from '@playwright/test'
import { backdoor, expect, inDays, makeRoute, newTag, test, today, visit } from './fixtures'

const DAY = '2026-11-04' // a Wednesday
const WEEKS = ['2026-11-02', '2026-11-04', '2026-11-10'] // two in one week, one in the next

/** A facility of this test alone, so that the figures are of its routes only. */
async function newFacility(request: APIRequestContext) {
  const name = `${newTag()}facility`
  expect((await request.post('/api/v1/directory/facilities', { data: { name } })).status()).toBe(201)
  return name
}

/** A route of four stops: A in its window, B failed, C late, D not visited; revenue and cost on A and C. */
async function worked(request: APIRequestContext, facility: string, date = DAY, name?: string) {
  const route = await makeRoute(request, { stops: 4, date, facility, name, driver: 'Driver 0001', vehicle: 'Vehicle 0001' })
  const b = backdoor(request, route)
  await b.windows('Stop A', [540, 660])
  await b.windows('Stop C', [540, 660])
  await b.stop('Stop A', { revenue: 100, cost: 30 })
  await b.stop('Stop C', { revenue: 50, cost: 20 })
  await b.visit('Stop A', 'done', { arrivedAt: 600, departedAt: 610 })
  await b.visit('Stop B', 'failed')
  await b.visit('Stop C', 'done', { arrivedAt: 700, departedAt: 710 })
  return route
}

/** The page, over the days from the first to the last, narrowed to the facility. */
async function open(page: Page, facility: string, from = DAY, to = DAY) {
  await visit(page, '/#/insights')
  await expect(page.getByRole('heading', { level: 1, name: 'Business Insights' })).toBeVisible()
  await page.getByLabel('From', { exact: true }).fill(from)
  await page.getByLabel('To', { exact: true }).fill(to)
  await page.getByRole('combobox', { name: 'Facility' }).selectOption(facility)
}
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true }).click()
const summary = (page: Page, label: string) => page.getByRole('region', { name: 'Performance Summary' }).getByRole('group', { name: label, exact: true })
const table = (page: Page) => page.getByRole('table', { name: 'Insights' })
const rowsOf = (page: Page) => table(page).getByRole('row').filter({ has: page.getByRole('cell') })
/** The cell of a column in a row. */
async function cell(page: Page, row: Locator, column: string) {
  await expect(table(page).getByRole('columnheader', { name: column, exact: true })).toBeVisible()
  const headers = await table(page).getByRole('columnheader').allInnerTexts()
  const at = headers.findIndex((h) => h.trim() === column)
  expect(at, `a column ${column}`).toBeGreaterThanOrEqual(0)
  return row.getByRole('cell').nth(at)
}
const figures = async (page: Page, row: Locator, ...columns: string[]) => Promise.all(columns.map(async (c) => (await cell(page, row, c)).innerText()))
/** What the first columns of each row say, top to bottom. */
const firsts = (page: Page) => rowsOf(page).evaluateAll((rows) => rows.map((r) => r.querySelector('[role=cell]')!.textContent))

test('UC-65.1 the summary adds up the routes of the days, and refreshing loads them again', async ({ page, request }) => {
  const facility = await newFacility(request)
  const route = await worked(request, facility)
  await visit(page, '/#/routes')
  await page.getByRole('link', { name: 'Insights' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Business Insights' })).toBeVisible()
  await page.getByLabel('From', { exact: true }).fill(DAY)
  await page.getByLabel('To', { exact: true }).fill(DAY)
  await page.getByRole('combobox', { name: 'Facility' }).selectOption(facility)

  await expect(summary(page, 'Routes')).toContainText('1')
  await expect(summary(page, 'Destinations – Total')).toContainText('4')
  await expect(summary(page, 'Destinations – Completed (%)')).toContainText('50%')
  await expect(summary(page, 'Time Window Success (%)')).toContainText('50%')
  await expect(summary(page, 'Continuous Sequence Adherence (%)')).toContainText('100%')
  await expect(summary(page, 'Revenue – Completed')).toContainText('$150')
  await expect(summary(page, 'Costs – Total')).toContainText('$50')
  await expect(summary(page, 'P&L')).toContainText('$100')
  await expect(page.getByRole('status')).toContainText('Data synced')

  await backdoor(request, route).visit('Stop D', 'done', { arrivedAt: 720, departedAt: 730 })
  await expect(summary(page, 'Destinations – Completed (%)')).toContainText('50%')
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(summary(page, 'Destinations – Completed (%)')).toContainText('75%')
})

test('UC-65.2 the date range is a preset or two dates, and the last day cannot come before the first', async ({ page, request }) => {
  const facility = await newFacility(request)
  await makeRoute(request, { stops: 2, date: inDays(-3), facility })
  await visit(page, '/#/insights')
  const range = page.getByRole('combobox', { name: 'Date Range' })
  await expect(range).toHaveValue('month')
  await page.getByRole('combobox', { name: 'Facility' }).selectOption(facility)
  await expect(summary(page, 'Routes')).toContainText('1')

  await range.selectOption('week')
  await expect(page.getByLabel('From', { exact: true })).toHaveValue(inDays(-7))
  await expect(page.getByLabel('To', { exact: true })).toHaveValue(today())
  await expect(summary(page, 'Routes')).toContainText('1')
  await range.selectOption('yesterday')
  await expect(page.getByLabel('From', { exact: true })).toHaveValue(inDays(-1))
  await expect(page.getByLabel('To', { exact: true })).toHaveValue(inDays(-1))
  await expect(summary(page, 'Routes')).toContainText('0')
  await expect(page.getByText('There are no routes on these days.')).toBeVisible()
  await range.selectOption('today')
  await expect(page.getByLabel('From', { exact: true })).toHaveValue(today())
  await range.selectOption('year')
  await expect(summary(page, 'Routes')).toContainText('1')

  await page.getByLabel('From', { exact: true }).fill(inDays(-4))
  await expect(range).toHaveValue('custom')
  await expect(summary(page, 'Routes')).toContainText('1')
  await page.getByLabel('To', { exact: true }).fill(inDays(-5))
  await expect(page.getByRole('alert')).toHaveText('The last day is before the first')
})

test('UC-65.3 the rows are the time frames of the chosen size, a week running from Monday to Sunday', async ({ page, request }) => {
  const facility = await newFacility(request)
  for (const date of WEEKS) await makeRoute(request, { stops: 1, date, facility })
  await open(page, facility, '2026-11-01', '2026-11-30')
  const by = page.getByRole('combobox', { name: 'Group by' })

  await by.selectOption('day')
  await expect.poll(() => firsts(page)).toEqual(WEEKS)
  await by.selectOption('week')
  await expect.poll(() => firsts(page)).toEqual(['2026-11-02 – 2026-11-08', '2026-11-09 – 2026-11-15'])
  await expect(rowsOf(page).first().getByRole('cell').nth(1)).toHaveText('2')
  await by.selectOption('month')
  await expect.poll(() => firsts(page)).toEqual(['2026-11'])
  await expect(rowsOf(page).first().getByRole('cell').nth(1)).toHaveText('3')
  await by.selectOption('year')
  await expect.poll(() => firsts(page)).toEqual(['2026'])
})

test('UC-65.4 the tabs count the routes of each facility, user or vehicle, or each route alone', async ({ page, request }) => {
  const facility = await newFacility(request)
  const driven = await worked(request, facility, DAY, `${newTag()}driven`)
  const idle = await makeRoute(request, { stops: 2, date: DAY, facility, name: `${newTag()}idle` })
  await open(page, facility)

  await expect(rowsOf(page)).toHaveCount(1)
  await expect(rowsOf(page).first()).toContainText(DAY)
  await expect(await cell(page, rowsOf(page).first(), 'Routes')).toHaveText('2')

  await tab(page, 'Facilities')
  await expect(rowsOf(page)).toHaveCount(1)
  await expect(rowsOf(page).first()).toContainText(facility)
  await tab(page, 'Users')
  await expect.poll(() => firsts(page)).toEqual(['Driver 0001', 'Unassigned'])
  await tab(page, 'Vehicles')
  await expect.poll(() => firsts(page)).toEqual(['No vehicle', 'Vehicle 0001'])

  await tab(page, 'Routes')
  await expect.poll(() => firsts(page)).toEqual([driven.name, idle.name])
  const row = rowsOf(page).filter({ hasText: driven.name })
  await expect(row.getByRole('cell').nth(1)).toHaveText(DAY)
  await expect(row.getByRole('cell').nth(2)).toHaveText('Driver 0001')
  await expect(row.getByRole('cell').nth(3)).toHaveText('Vehicle 0001')
  await expect(row.getByRole('cell').nth(4)).toHaveText(facility)
  await row.getByRole('link', { name: driven.name }).click()
  await expect(page.getByRole('heading', { level: 1, name: driven.name })).toBeVisible()
})

test('UC-65.5 the filters narrow the panel and the table together, and clear all puts them back', async ({ page, request }) => {
  const facility = await newFacility(request)
  const crew = `${newTag()}crew`
  expect((await request.post('/api/v1/directory/crews', { data: { name: crew } })).status()).toBe(201)
  const a = await worked(request, facility, DAY, `${newTag()}alpha`)
  await backdoor(request, a).patch({ crew })
  const b = await makeRoute(request, { stops: 2, date: DAY, facility, name: `${newTag()}beta`, driver: 'Driver 0002', vehicle: 'Vehicle 0002' })
  await open(page, facility)
  await tab(page, 'Routes')
  await expect(rowsOf(page)).toHaveCount(2)

  const pick = (name: string, value: string) => page.getByRole('combobox', { name, exact: true }).selectOption(value)
  await pick('User', 'Driver 0002')
  await expect.poll(() => firsts(page)).toEqual([b.name])
  await expect(summary(page, 'Routes')).toContainText('1')
  await pick('User', '')
  await pick('Vehicle', 'Vehicle 0001')
  await expect.poll(() => firsts(page)).toEqual([a.name])
  await pick('Vehicle', '')
  await pick('Crew', crew)
  await expect.poll(() => firsts(page)).toEqual([a.name])
  await pick('Crew', '')
  // The one that was started is critical: half of what is due is not done. The other has not begun.
  await pick('SLA Category', 'Not Started')
  await expect.poll(() => firsts(page)).toEqual([b.name])
  await pick('SLA Category', 'Critical')
  await expect.poll(() => firsts(page)).toEqual([a.name])
  await pick('SLA Category', 'Healthy')
  await expect(rowsOf(page)).toHaveCount(0)
  await pick('SLA Category', '')
  await page.getByRole('textbox', { name: 'Route' }).fill('BETA')
  await expect.poll(() => firsts(page)).toEqual([b.name])

  await pick('User', 'Driver 0001')
  await expect(rowsOf(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Clear all' }).click()
  await expect(page.getByRole('combobox', { name: 'User', exact: true })).toHaveValue('')
  await expect(page.getByRole('textbox', { name: 'Route' })).toHaveValue('')
  // The facility is a filter too.
  await expect(page.getByRole('combobox', { name: 'Facility' })).toHaveValue('')
})

test('UC-65.6 the totals count the stops by outcome, and the revenue and cost', async ({ page, request }) => {
  const facility = await newFacility(request)
  const route = await worked(request, facility)
  await open(page, facility)
  await tab(page, 'Routes')
  const row = rowsOf(page).filter({ hasText: route.name })
  expect(
    await figures(page, row, 'Destinations – Total', 'Destinations – Completed', 'Destinations – Pending', 'Destinations – Skipped', 'Destinations – Failed'),
  ).toEqual(['4', '2', '1', '0', '1'])
  expect(await figures(page, row, 'Destinations – Completed (%)', 'Destinations – Pending (%)', 'Destinations – Failed (%)')).toEqual(['50%', '25%', '25%'])
  expect(await figures(page, row, 'Costs – Total', 'Costs – Avg. per Destination')).toEqual(['$50', '$12.5'])
  expect(await figures(page, row, 'Revenue – Total', 'Revenue – Completed', 'Revenue – Completed (%)', 'P&L')).toEqual(['$150', '$150', '100%', '$100'])
})

test('UC-65.7 the arrivals are on time, early or late against the windows, and the drift says by how much', async ({ page, request }) => {
  const facility = await newFacility(request)
  const route = await makeRoute(request, { stops: 3, date: DAY, facility })
  const b = backdoor(request, route)
  for (const alias of ['Stop A', 'Stop B', 'Stop C']) await b.windows(alias, [540, 660])
  await b.visit('Stop A', 'done', { arrivedAt: 600, departedAt: 610 })
  await b.visit('Stop B', 'done', { arrivedAt: 500, departedAt: 510 })
  await b.visit('Stop C', 'done', { arrivedAt: 700, departedAt: 710 })
  await open(page, facility)
  const row = rowsOf(page).first()
  expect(await figures(page, row, 'Arrivals – On Time', 'Arrivals – Early', 'Arrivals – Late')).toEqual(['1', '1', '1'])
  expect(await figures(page, row, 'Time Window Success (%)', 'Missed Time Window (%)')).toEqual(['33%', '67%'])
  expect(await figures(page, row, 'Average Time Window Drift', 'Time Window Drift (%)')).toEqual(['40 min', '33%'])
  expect(await figures(page, row, 'Continuous Sequence Adherence (%)')).toEqual(['100%'])
  await expect(summary(page, 'Time Window Success (%)')).toContainText('33%')
})

test('UC-65.8 the time taken against the plan is green within 10%, yellow up to 20% and red beyond', async ({ page, request }) => {
  const facility = await newFacility(request)
  // The stop is planned to take ten minutes.
  const reported = async (date: string, name: string, minutes: number) => {
    const route = await makeRoute(request, { stops: 1, date, facility, name: `${newTag()}${name}` })
    const b = backdoor(request, route)
    await b.stop('Stop A', { serviceSeconds: 600 })
    await b.visit('Stop A', 'done', { arrivedAt: 600, departedAt: 600 + minutes })
    return route
  }
  const exact = await reported('2026-11-02', 'exact', 10)
  const longer = await reported('2026-11-03', 'longer', 12)
  const much = await reported('2026-11-04', 'much', 30)
  const shorter = await reported('2026-11-05', 'shorter', 7)
  await open(page, facility, '2026-11-01', '2026-11-30')
  await tab(page, 'Routes')
  const column = 'Reported Service Time (%)'
  const check = async (route: { name: string }, text: string, tone: string) => {
    const value = await cell(page, rowsOf(page).filter({ hasText: route.name }), column)
    await expect(value).toHaveText(text)
    await expect(value.locator('span')).toHaveClass(new RegExp(tone))
  }
  await check(exact, '0%', 'bg-green-100')
  await check(longer, '+20%', 'bg-amber-100')
  await check(much, '+200%', 'bg-red-100')
  await check(shorter, '-30%', 'bg-red-100')
})

test('UC-65.9 the utilization is what is planned against what the vehicles carry', async ({ page, request }) => {
  const facility = await newFacility(request)
  const van = `${newTag()}van`
  expect((await request.post('/api/v1/directory/vehicles', { data: { name: van, weight: 200 } })).status()).toBe(201)
  const route = await makeRoute(request, { stops: 2, date: DAY, facility, vehicle: van })
  await backdoor(request, route).stop('Stop A', { weight: 50 })
  await backdoor(request, route).stop('Stop B', { weight: 30 })
  await makeRoute(request, { stops: 1, date: DAY, facility })
  await open(page, facility)
  const row = rowsOf(page).first()
  expect(await figures(page, row, 'Weight – Planned', 'Weight – Available Capacity', 'Weight – Utilization (%)')).toEqual(['80', '200', '40%'])
  // The vehicle carries no cube: nothing to compare with.
  expect(await figures(page, row, 'Cube – Utilization (%)')).toEqual(['–'])
})

test('UC-65.10 a click on a column name orders the rows by it, ascending, descending, then as they were', async ({ page, request }) => {
  const facility = await newFacility(request)
  const small = await makeRoute(request, { stops: 1, date: '2026-11-02', facility, name: `${newTag()}a-small` })
  const big = await makeRoute(request, { stops: 3, date: '2026-11-03', facility, name: `${newTag()}b-big` })
  const middle = await makeRoute(request, { stops: 2, date: '2026-11-04', facility, name: `${newTag()}c-middle` })
  await open(page, facility, '2026-11-01', '2026-11-30')
  await tab(page, 'Routes')
  const header = page.getByRole('columnheader', { name: 'Destinations – Total' })
  await expect.poll(() => firsts(page)).toEqual([small.name, big.name, middle.name])

  await header.getByRole('button').click()
  await expect(header).toHaveAttribute('aria-sort', 'ascending')
  await expect.poll(() => firsts(page)).toEqual([small.name, middle.name, big.name])
  await header.getByRole('button').click()
  await expect(header).toHaveAttribute('aria-sort', 'descending')
  await expect.poll(() => firsts(page)).toEqual([big.name, middle.name, small.name])
  await header.getByRole('button').click()
  await expect(header).toHaveAttribute('aria-sort', 'none')
  await expect.poll(() => firsts(page)).toEqual([small.name, big.name, middle.name])
})

test('UC-65.11 the table settings choose the columns, are remembered, and reset to all', async ({ page, request }) => {
  const facility = await newFacility(request)
  await makeRoute(request, { stops: 1, date: DAY, facility })
  await open(page, facility)
  const header = (name: string) => page.getByRole('columnheader', { name, exact: true })
  await expect(header('Destinations – Failed')).toBeVisible()

  await page.getByRole('button', { name: 'Table Settings' }).click()
  const settings = page.getByRole('dialog', { name: 'Display Columns' })
  await settings.getByRole('checkbox', { name: 'Destinations – Failed', exact: true }).uncheck()
  await settings.getByRole('checkbox', { name: 'Arrivals', exact: true }).uncheck()
  await settings.getByRole('button', { name: 'Apply' }).click()
  await expect(header('Destinations – Failed')).toHaveCount(0)
  await expect(header('Arrivals – Late')).toHaveCount(0)
  await expect(header('Destinations – Skipped')).toBeVisible()

  await page.reload()
  await expect(header('Destinations – Skipped')).toBeVisible()
  await expect(header('Destinations – Failed')).toHaveCount(0)
  await page.getByRole('button', { name: 'Table Settings' }).click()
  await page.getByRole('button', { name: 'Reset to Default' }).click()
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect(header('Destinations – Failed')).toBeVisible()
  await expect(header('Arrivals – Late')).toBeVisible()
})

test('UC-65.12 the first cell of a row lists the routes of the row', async ({ page, request }) => {
  const facility = await newFacility(request)
  const one = await makeRoute(request, { stops: 1, date: DAY, facility, name: `${newTag()}one`, driver: 'Driver 0001' })
  const two = await makeRoute(request, { stops: 1, date: DAY, facility, name: `${newTag()}two`, driver: 'Driver 0002' })
  await open(page, facility)
  await page.getByRole('button', { name: `Routes of ${DAY}` }).click()
  const list = page.getByRole('dialog', { name: `Routes of ${DAY}` })
  await expect(list.getByRole('link')).toHaveText([one.name, two.name])
  await list.getByRole('link', { name: two.name }).click()
  await expect(page.getByRole('heading', { level: 1, name: two.name })).toBeVisible()

  await open(page, facility)
  await tab(page, 'Users')
  await page.getByRole('button', { name: `Routes of Driver 0002 ${DAY}` }).click()
  await expect(page.getByRole('dialog', { name: `Routes of Driver 0002 ${DAY}` }).getByRole('link')).toHaveText([two.name])
})

test('UC-65.13 the download puts the chosen columns of the rows on the screen into a CSV file', async ({ page, request }) => {
  const facility = await newFacility(request)
  const route = await worked(request, facility)
  const plain = await makeRoute(request, { stops: 1, date: DAY, facility })
  await open(page, facility)
  await tab(page, 'Routes')
  await page.getByRole('button', { name: 'Download' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export Data as File' })
  await dialog.getByRole('button', { name: 'Clear' }).click()
  await expect(dialog.getByRole('button', { name: 'Export' })).toBeDisabled()
  for (const column of ['Destinations – Total', 'Revenue – Completed', 'Time Window Success (%)', 'Cube – Utilization (%)']) await dialog.getByRole('checkbox', { name: column, exact: true }).check()

  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Export' }).click()])
  expect(download.suggestedFilename()).toBe(`Business Insights ${DAY} – ${DAY}.csv`)
  let text = ''
  for await (const chunk of await download.createReadStream()) text += chunk
  const lines = text.trim().split('\r\n')
  expect(lines).toEqual([
    '"Route","Scheduled For","User","Vehicle","Facility","Destinations – Total","Revenue – Completed","Time Window Success (%)","Cube – Utilization (%)"',
    // The vehicle carries a cube, so that nothing planned is 0%; no windows or no vehicle leave a cell empty.
    `"${route.name}","${DAY}","Driver 0001","Vehicle 0001","${facility}","4","150","50","0"`,
    `"${plain.name}","${DAY}","Unassigned","No vehicle","${facility}","1","0","",""`,
  ])
})
