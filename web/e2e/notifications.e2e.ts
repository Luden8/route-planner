// UC-67: customer notifications, what the customers of the stops are told, and the history of it.
import type { APIRequestContext, Page } from '@playwright/test'
import { backdoor, expect, inDays, makeRoute, newTag, test, today, visit } from './fixtures'

const SETTINGS = { from: 480, to: 1200, templates: [] }
const template = (event: string, channel: string, text: string, extra: object = {}) => ({ event, channel, subject: '', text, enabled: true, ...extra })

async function put(request: APIRequestContext, settings: { from?: number; to?: number; templates: object[] }) {
  const response = await request.put('/api/v1/directory/notifications', { data: { ...SETTINGS, from: 0, to: 1439, ...settings } })
  expect(response.ok(), await response.text()).toBe(true)
}

// The messages of the team are one for all tests: each puts back what it changed.
test.afterEach(async ({ request }) => {
  await request.put('/api/v1/directory/notifications', { data: SETTINGS })
  await request.put('/api/v1/directory/geofences', { data: { enabled: false, radius: 150, minVisitSeconds: 0 } })
})

/** A started route of two stops whose customers can be reached: Stop A by phone and email, Stop B by phone only. */
async function served(request: APIRequestContext, tag: string, name = 'route') {
  const route = await makeRoute(request, { stops: 2, name: `${tag}${name}`, driver: 'Driver 0003', vehicle: 'Vehicle 0002' })
  const b = backdoor(request, route)
  await b.stop('Stop A', { customerName: 'Jo Smith', phone: '+1 555 0100', email: 'jo@example.com', orderNo: 'O-1' })
  await b.stop('Stop B', { customerName: 'Bo', phone: '+1 555 0101' })
  return { route, b }
}

const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true }).click()
const templates = (page: Page) => page.getByRole('table', { name: 'Notification templates' })
const messages = (page: Page) => page.getByRole('table', { name: 'Notification messages' })
const rows = (page: Page) => messages(page).getByRole('row').filter({ has: page.getByRole('cell') })
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name })

async function history(page: Page, tag: string) {
  await visit(page, '/#/notifications')
  await tab(page, 'Notification History')
  await page.getByPlaceholder('Name or ID').fill(tag)
}

test('UC-67.1 the page opens from the routes list with the sending hours and no messages yet', async ({ page }) => {
  await visit(page, '/#/routes')
  await page.getByRole('link', { name: 'Notifications' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Customer Notifications' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Notifications', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByLabel('Earliest Notification Time')).toHaveValue('08:00')
  await expect(page.getByLabel('Latest Notification Time')).toHaveValue('20:00')
  await expect(page.getByText('No notifications yet')).toBeVisible()
  await expect(page.getByText('none is handed to a provider')).toBeVisible()
})

test('UC-67.2 a message is added for an event and a channel, with variables inserted from a list', async ({ page }) => {
  await visit(page, '/#/notifications')
  await page.getByRole('button', { name: 'Add Notification' }).click()
  const add = dialog(page, 'Add Notification')
  await expect(add.getByRole('combobox', { name: 'Event' })).toHaveValue('completed')
  await expect(add.getByText('Goes out when: the stop is marked done.')).toBeVisible()
  await expect(add.getByLabel('Subject')).toHaveCount(0)
  await expect(add.getByRole('button', { name: 'Create Notification' })).toBeDisabled()
  await add.getByLabel('Message', { exact: true }).fill('Hi ')
  await add.getByRole('combobox', { name: 'Insert Variable' }).selectOption('first_name')
  await expect(add.getByLabel('Message', { exact: true })).toHaveValue('Hi {{first_name}}')
  await add.getByLabel('Message', { exact: true }).fill('Hi {{first_name}}, we are at {{eta}}')
  await expect(add.getByRole('alert')).toHaveText('Unknown variable: eta')
  await expect(add.getByRole('button', { name: 'Create Notification' })).toBeDisabled()
  await add.getByLabel('Message', { exact: true }).fill('Hi {{first_name}}, we came at {{arrival_time_formatted}}')
  await add.getByRole('combobox', { name: 'Event' }).selectOption('Next Stop')
  await add.getByRole('combobox', { name: 'Message Delivery' }).selectOption('Email')
  await add.getByLabel('Subject').fill('We are coming, {{name}}')
  await add.getByRole('button', { name: 'Create Notification' }).click()
  const row = templates(page).getByRole('row', { name: /Next Stop/ })
  await expect(row).toContainText('Email')
  await expect(row).toContainText('We are coming, {{name}}: Hi {{first_name}}')
  await expect(row.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  // A second one for the same event and channel is refused; for the other channel it is fine.
  await page.getByRole('button', { name: 'Add Notification' }).click()
  await add.getByRole('combobox', { name: 'Event' }).selectOption('Next Stop')
  await add.getByRole('combobox', { name: 'Message Delivery' }).selectOption('Email')
  await add.getByLabel('Message', { exact: true }).fill('again')
  await expect(add.getByRole('alert')).toHaveText('There is already a message for that event and channel.')
  await add.getByRole('combobox', { name: 'Message Delivery' }).selectOption('SMS')
  await expect(add.getByRole('alert')).toHaveCount(0)
  await add.getByRole('button', { name: 'Create Notification' }).click()
  await expect(templates(page).getByRole('row')).toHaveCount(3)
  await page.reload()
  await expect(templates(page).getByRole('row', { name: /Next Stop/ })).toHaveCount(2)
})

test('UC-67.3 a message is found, edited, switched off and deleted', async ({ page, request }) => {
  await put(request, { templates: [template('completed', 'sms', 'Done at {{alias}}'), template('failed', 'sms', 'Sorry, {{first_name}}'), template('skipped', 'email', 'Skipped', { subject: 'Skipped stop' })] })
  await visit(page, '/#/notifications')
  await expect(templates(page).getByRole('row')).toHaveCount(4)
  await page.getByLabel('Find Notification').fill('sorry')
  await expect(templates(page).getByRole('row')).toHaveCount(2)
  await page.getByLabel('Find Notification').fill('email')
  await expect(templates(page).getByRole('row', { name: /Skipped/ })).toHaveCount(1)
  await page.getByLabel('Find Notification').fill('nothing like it')
  await expect(page.getByText('No notification matches.')).toBeVisible()
  await page.getByLabel('Find Notification').fill('')
  await page.getByRole('switch', { name: 'Enable Failed SMS' }).click()
  await expect(page.getByRole('switch', { name: 'Enable Failed SMS' })).toHaveAttribute('aria-checked', 'false')
  await page.getByRole('button', { name: 'Edit Completed SMS' }).click()
  const edit = dialog(page, 'Edit Notification')
  await expect(edit.getByRole('combobox', { name: 'Event' })).toBeDisabled()
  await edit.getByLabel('Message', { exact: true }).fill('Delivered to {{name}}')
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(templates(page).getByRole('row', { name: /Completed/ })).toContainText('Delivered to {{name}}')
  await page.reload()
  await expect(page.getByRole('switch', { name: 'Enable Failed SMS' })).toHaveAttribute('aria-checked', 'false')
  await page.getByRole('button', { name: 'Delete Failed SMS' }).click()
  await dialog(page, 'Delete Notification').getByRole('button', { name: 'Cancel' }).click()
  await expect(templates(page).getByRole('row')).toHaveCount(4)
  await page.getByRole('button', { name: 'Delete Failed SMS' }).click()
  await dialog(page, 'Delete Notification').getByRole('button', { name: 'Delete' }).click()
  await expect(templates(page).getByRole('row')).toHaveCount(3)
})

test('UC-67.4 the sending hours are changed, and the earliest cannot be after the latest', async ({ page }) => {
  await visit(page, '/#/notifications')
  await page.getByLabel('Latest Notification Time').fill('18:30')
  await page.getByLabel('Latest Notification Time').blur()
  await expect(page.getByText('between 08:00 and 18:30')).toBeVisible()
  await page.getByLabel('Earliest Notification Time').fill('19:00')
  await page.getByLabel('Earliest Notification Time').blur()
  await expect(page.getByRole('alert')).toHaveText('The earliest time must be before the latest.')
  await expect(page.getByLabel('Earliest Notification Time')).toHaveValue('08:00')
  await page.getByLabel('Earliest Notification Time').fill('09:15')
  await page.getByLabel('Earliest Notification Time').blur()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.reload()
  await expect(page.getByLabel('Earliest Notification Time')).toHaveValue('09:15')
  await expect(page.getByLabel('Latest Notification Time')).toHaveValue('18:30')
})

test('UC-67.5 dispatching a route and visiting its stops write the messages, filled in for each customer', async ({ page, request }) => {
  const tag = newTag()
  await put(request, {
    templates: [
      template('scheduled', 'sms', 'Route {{route_name}} is on its way, {{driver_name}} drives; stop {{sequence_no}}'),
      template('next-stop', 'sms', 'We are coming to {{alias}}'),
      template('completed', 'sms', 'Hi {{first_name}}, we came at {{arrival_time_formatted}} ({{order_no}})'),
      template('completed', 'email', 'Delivered to {{name}}', { subject: 'Delivered to {{name}}' }),
      template('failed', 'sms', 'Sorry, {{first_name}}'),
      template('skipped', 'sms', 'Skipped {{alias}}', { enabled: false }),
    ],
  })
  const { route, b } = await served(request, tag)
  await b.dispatch()
  await b.visit('Stop A', 'done', { arrivedAt: 615 })
  await b.visit('Stop B', 'failed')
  await b.visit('Stop A', 'done')
  await history(page, tag)
  // Newest first: Stop B failed, then the visit to Stop A (two messages and the next stop), then the dispatch.
  await expect(rows(page)).toHaveCount(6)
  const text = await rows(page).allInnerTexts()
  const has = (pattern: RegExp) => expect(text.filter((t) => pattern.test(t))).toHaveLength(1)
  has(/Scheduled\s+SMS\s+\S+\s+Stop A\s+\+1 555 0100\s+Route .+ is on its way, Driver 0003 drives; stop 1\s+Recorded/)
  has(/Scheduled\s+SMS\s+\S+\s+Stop B\s+\+1 555 0101\s+.+stop 2/)
  has(/Completed\s+SMS\s+\S+\s+Stop A\s+\+1 555 0100\s+Hi Jo, we came at 10:15 AM \(O-1\)\s+Recorded/)
  has(/Completed\s+Email\s+\S+\s+Stop A\s+jo@example.com\s+Delivered to Jo Smith: Delivered to Jo Smith/)
  has(/Next Stop\s+SMS\s+\S+\s+Stop B\s+\+1 555 0101\s+We are coming to Stop B/)
  has(/Failed\s+SMS\s+\S+\s+Stop B\s+\+1 555 0101\s+Sorry, Bo/)
  expect(text.some((t) => /Skipped/.test(t))).toBe(false)
  await expect(rows(page).first()).toContainText('Failed')
  await expect(page.getByLabel('Count')).toHaveText('6 messages')
  await expect(rows(page).first().getByRole('link', { name: route.name })).toBeVisible()
})

test('UC-67.6 the positions of the driver write the messages of arriving at a stop and leaving it', async ({ page, request }) => {
  const tag = newTag()
  await put(request, { templates: [template('geofence-entered', 'sms', 'The driver is at {{alias}}'), template('geofence-left', 'sms', 'The driver has left {{alias}}')] })
  expect((await request.put('/api/v1/directory/geofences', { data: { enabled: true, radius: 150, minVisitSeconds: 60 } })).ok()).toBe(true)
  const { b } = await served(request, tag)
  // Stop A of the test routes is at 29.7848, -95.3604.
  const at = (second: number, lat: number) => ({ second, lat, lng: -95.3604, speedKmh: 0 })
  await b.track([at(36000, 29.7848), at(36030, 29.7848)])
  await history(page, tag)
  await expect(page.getByLabel('Count')).toHaveText('0 messages')
  await b.track([at(36060, 29.7848), at(36300, 29.9)])
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(page.getByLabel('Count')).toHaveText('2 messages')
  await expect(rows(page).nth(0)).toContainText('Geofence Left')
  await expect(rows(page).nth(0)).toContainText('The driver has left Stop A')
  await expect(rows(page).nth(1)).toContainText('Geofence Entered')
  await expect(rows(page).nth(1)).toContainText('The driver is at Stop A')
  // A time the dispatcher writes by hand is not a geofence.
  const other = await served(request, tag, 'by-hand')
  await other.b.visit('Stop A', 'done', { arrivedAt: 600, departedAt: 610 })
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(page.getByLabel('Count')).toHaveText('2 messages')
})

test('UC-67.7 a message that cannot go out is written all the same, and says why', async ({ page, request }) => {
  const tag = newTag()
  await put(request, { templates: [template('completed', 'email', 'Delivered', { subject: 'Delivered' })] })
  const { b } = await served(request, tag)
  await b.visit('Stop B', 'done')
  await history(page, tag)
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first()).toContainText('No recipient')
  await expect(rows(page).first()).toContainText('–')
  // Out of the hours of sending: the hours that do not hold the time of the server now.
  const now = new Date()
  const minutes = now.getHours() * 60 + now.getMinutes()
  const [from, to] = minutes < 720 ? [780, 840] : [60, 120]
  await put(request, { from, to, templates: [template('completed', 'sms', 'Done at {{alias}}')] })
  await b.visit('Stop A', 'done')
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(rows(page)).toHaveCount(2)
  await expect(rows(page).first()).toContainText('Outside sending hours')
  await expect(rows(page).first()).toContainText('Done at Stop A')
})

test('UC-67.8 completing a route in one go writes nothing about the stops nobody visited', async ({ page, request }) => {
  const tag = newTag()
  await put(request, { templates: [template('completed', 'sms', 'Done at {{alias}}'), template('next-stop', 'sms', 'Next {{alias}}')] })
  const { b } = await served(request, tag)
  await b.status('completed')
  await history(page, tag)
  await expect(page.getByText('No message was written on the routes of these days.')).toBeVisible()
})

test('UC-67.9 the history is narrowed by trigger, route and days, refreshed and downloaded', async ({ page, request }) => {
  const tag = newTag()
  await put(request, { templates: [template('completed', 'sms', 'Done at {{alias}}'), template('failed', 'sms', 'Failed at {{alias}}'), template('next-stop', 'sms', 'Next {{alias}}')] })
  const one = await served(request, tag, 'one')
  const two = await served(request, tag, 'two')
  await one.b.visit('Stop A', 'done')
  await one.b.visit('Stop B', 'failed')
  await two.b.visit('Stop A', 'done')
  await history(page, tag)
  await expect(rows(page)).toHaveCount(5)
  await page.getByRole('combobox', { name: 'Trigger' }).selectOption('Failed')
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first()).toContainText('Failed at Stop B')
  await page.getByRole('combobox', { name: 'Trigger' }).selectOption('')
  await page.getByPlaceholder('Name or ID').fill(`${tag}two`)
  await expect(rows(page)).toHaveCount(2)
  await page.getByPlaceholder('Name or ID').fill(one.route.id)
  await expect(rows(page)).toHaveCount(3)
  await page.getByPlaceholder('Name or ID').fill(tag)
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()])
  expect(download.suggestedFilename()).toBe(`notifications-${inDays(-7)}-${today()}.csv`)
  const text = (await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8')).replace(/\r/g, '')
  const lines = text.trim().split('\n')
  expect(lines[0]).toBe('"Time","Trigger","Channel","Route","Stop","To","Subject","Message","Status"')
  expect(lines).toHaveLength(6)
  expect(lines.filter((l) => l.includes('"Failed","SMS"') && l.includes('"Failed at Stop B"'))).toHaveLength(1)
  // Days with no routes of this test have nothing.
  await page.getByLabel('From', { exact: true }).fill(inDays(-30))
  await page.getByLabel('To', { exact: true }).fill(inDays(-20))
  await expect(page.getByText('No message was written on the routes of these days.')).toBeVisible()
  await page.getByLabel('From', { exact: true }).fill(inDays(1))
  await expect(page.getByRole('alert')).toHaveText('The last day is before the first')
})
