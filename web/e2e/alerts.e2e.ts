// UC-61: the order of the visits. A driver who reports a stop before an earlier one is out of sequence.
import type { APIRequestContext, Browser, Page } from '@playwright/test'
import { backdoor, expect, getRoute, makeRoute, newTag, openEditor, stopRow, test, visit, type Route } from './fixtures'

const PHONE = { width: 390, height: 844 }
type Alerts = { voice: boolean; adherence: number }

const setAlerts = async (request: APIRequestContext, alerts: Alerts) => expect((await request.put('/api/v1/directory/alerts', { data: alerts })).status()).toBe(200)
// What the team chose is shared by everyone: each test leaves the default.
test.afterEach(({ request }) => setAlerts(request, { voice: false, adherence: 80 }))

async function newDriver(request: APIRequestContext) {
  const name = `${newTag()}driver`
  const login = name.toLowerCase()
  expect((await request.post('/api/v1/directory/drivers', { data: { name } })).status()).toBe(201)
  expect((await request.put(`/api/v1/users/${login}`, { data: { role: 'driver', driver: name, password: 'driver pass' } })).status()).toBe(204)
  return { name, login }
}

/** A dispatched route of four stops, and the driver on a phone that records what it is told to say. */
async function drive(request: APIRequestContext, browser: Browser) {
  const driver = await newDriver(request)
  const route = await makeRoute(request, { stops: 4, driver: driver.name, vehicle: 'Vehicle 0001' })
  await backdoor(request, route).dispatch()
  const phone = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: PHONE })
  await phone.addInitScript(() => {
    const spoken: string[] = []
    ;(window as unknown as { spoken: string[] }).spoken = spoken
    Object.defineProperty(window, 'speechSynthesis', { value: { speak: (u: { text: string }) => spoken.push(u.text) } })
    ;(window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = function (this: { text: string }, text: string) { this.text = text }
  })
  const page = await phone.newPage()
  await visit(page, '/')
  await page.getByLabel('Login').fill(driver.login)
  await page.getByLabel('Password').fill('driver pass')
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('heading', { level: 1, name: driver.name })).toBeVisible()
  const report = async (alias: string, status = 'done') => {
    const stop = route.destinations.find((d) => d.alias === alias)!
    const answer = await page.request.put(`/api/v1/driver/routes/${route.id}/stops/${stop.id}/visit`, { data: { status } })
    expect(answer.status()).toBe(200)
    return (await answer.json()) as Route & { alerts?: { kind: string; text: string }[]; sequenceAdherence?: number }
  }
  return { route, page, report, close: () => phone.close() }
}

const feed = async (page: Page, route: Route) => {
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Toggle route info' }).click()
  const info = page.getByRole('region', { name: 'Route Info' })
  await info.getByRole('tab', { name: 'Activity tab' }).click()
  return info.getByRole('listitem').locator('p:first-child')
}

test('UC-61.1 the team chooses on the Team page whether drivers are told, and from which adherence down', async ({ page, request }) => {
  await visit(page, '/#/team')
  const section = page.getByRole('region', { name: 'Driver alerts' })
  const threshold = section.getByRole('spinbutton', { name: 'Low sequence adherence, %' })
  await expect(section.getByRole('checkbox', { name: 'Driver voice alerts' })).not.toBeChecked()
  await expect(threshold).toBeDisabled()
  await expect(threshold).toHaveValue('80')
  await section.getByRole('checkbox', { name: 'Driver voice alerts' }).click()
  await expect(section.getByRole('checkbox', { name: 'Driver voice alerts' })).toBeChecked()
  await threshold.fill('65')
  await threshold.blur()
  await expect.poll(async () => ((await (await request.get('/api/v1/directory')).json()) as { alerts: Alerts }).alerts).toEqual({ voice: true, adherence: 65 })
  await page.reload()
  await expect(section.getByRole('checkbox', { name: 'Driver voice alerts' })).toBeChecked()
  await expect(threshold).toHaveValue('65')
  expect((await request.put('/api/v1/directory/alerts', { data: { voice: true, adherence: 101 } })).status()).toBe(400)
})

test('UC-61.2 a stop reported before an earlier one is written to the history and marked, with alerts off too', async ({ page, request, browser }) => {
  const { route, report, close } = await drive(request, browser)
  const answer = await report('Stop C')
  expect(answer.alerts ?? []).toEqual([])
  expect(answer.sequenceAdherence).toBe(0)
  const events = await feed(page, route)
  await expect(events.filter({ hasText: 'Out of sequence: Stop C was visited before Stop A' })).toHaveCount(1)
  await expect(stopRow(page, 'Stop C')).toContainText('Out of sequence')
  await expect(stopRow(page, 'Stop A')).not.toContainText('Out of sequence')
  await close()
})

test('UC-61.3 with alerts on the phone shows and reads aloud what the driver did, until they acknowledge it', async ({ request, browser }) => {
  await setAlerts(request, { voice: true, adherence: 0 })
  const { page, report, close } = await drive(request, browser)
  await report('Stop B')
  await page.reload()
  const alerts = page.getByRole('region', { name: 'Alerts' })
  await expect(alerts).toContainText(/You visited 'Stop B' out of sequence on route '.+'/)
  await expect(alerts).toContainText('1 new')
  expect(await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)).toEqual([expect.stringContaining("You visited 'Stop B' out of sequence")])
  await alerts.getByRole('button', { name: 'Got it' }).click()
  await expect(alerts.getByRole('button', { name: 'Got it' })).toHaveCount(0)
  await page.reload()
  await expect(alerts).toContainText("You visited 'Stop B'")
  await expect(alerts.getByRole('button', { name: 'Got it' })).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)).toEqual([])
  await close()
})

test('UC-61.4 an adherence under the threshold warns the driver, once an hour, and 0 turns the warning off', async ({ page, request, browser }) => {
  await setAlerts(request, { voice: true, adherence: 80 })
  const { route, report, close } = await drive(request, browser)
  const first = await report('Stop D')
  expect(first.sequenceAdherence).toBe(0)
  expect((first.alerts ?? []).map((a) => a.kind)).toEqual(['sequence', 'adherence'])
  expect(first.alerts![1].text).toMatch(/dropped to 0% - you are falling behind the planned stop order$/)
  // The same stop reported again, or changed from done to failed, says nothing new.
  expect(((await report('Stop D', 'failed')).alerts ?? []).length).toBe(2)
  const second = await report('Stop C')
  expect((second.alerts ?? []).map((a) => a.kind)).toEqual(['sequence', 'adherence', 'sequence'])
  const events = await feed(page, route)
  await expect(events.filter({ hasText: 'Low sequence adherence: 0%' })).toHaveCount(1)
  await close()

  await setAlerts(request, { voice: true, adherence: 0 })
  const off = await drive(request, browser)
  expect(((await off.report('Stop D')).alerts ?? []).map((a) => a.kind)).toEqual(['sequence'])
  await off.close()
})

test('UC-61.5 in sequence, marked by the office, or taken back and reported again', async ({ request, browser }) => {
  await setAlerts(request, { voice: true, adherence: 80 })
  const { route, report, close } = await drive(request, browser)
  for (const alias of ['Stop A', 'Stop B']) expect(((await report(alias)).alerts ?? [])).toEqual([])
  // The office marks a later stop: nobody is told anything.
  await backdoor(request, route).visit('Stop D', 'done')
  expect(((await getRoute(request, route.id)) as Route & { alerts?: unknown[] }).alerts ?? []).toEqual([])
  const skipped = await report('Stop C', 'skipped')
  expect(skipped.alerts ?? []).toEqual([])
  expect(skipped.sequenceAdherence).toBe(100)
  await report('Stop C', 'pending')
  const again = await report('Stop C')
  expect(again.alerts ?? []).toEqual([])
  await close()

  const second = await drive(request, browser)
  await second.report('Stop C')
  await second.report('Stop C', 'pending')
  const twice = await second.report('Stop C')
  expect((twice.alerts ?? []).filter((a) => a.kind === 'sequence')).toHaveLength(2)
  await second.close()
})
