// UC-60: the office writes to the driver of a route; it shows on the driver's phone.
import type { APIRequestContext, Page } from '@playwright/test'
import { backdoor, dialog, expect, getRoute, makeRoute, newTag, openEditor, test, visit, type Route } from './fixtures'

const PHONE = { width: 390, height: 844 }
const info = (page: Page) => page.getByRole('region', { name: 'Route Info' })

async function newDriver(request: APIRequestContext) {
  const name = `${newTag()}driver`
  const login = name.toLowerCase()
  expect((await request.post('/api/v1/directory/drivers', { data: { name } })).status()).toBe(201)
  expect((await request.put(`/api/v1/users/${login}`, { data: { role: 'driver', driver: name, password: 'driver pass' } })).status()).toBe(204)
  return { name, login }
}

const messagesOf = async (request: APIRequestContext, route: Route) => (await getRoute(request, route.id) as Route & { messages?: { text: string; by?: string }[] }).messages ?? []
const open = async (page: Page) => {
  await page.getByRole('button', { name: 'Message the driver' }).click()
  return dialog(page, 'Message the Driver')
}

test('UC-60.1 a message to the driver is sent from the editor and kept with its time and sender', async ({ page, request }) => {
  const driver = await newDriver(request)
  const route = await makeRoute(request, { stops: 1, driver: driver.name, vehicle: 'Vehicle 0001' })
  await openEditor(page, route)
  const box = await open(page)
  await expect(box).toContainText(driver.name)
  await expect(box.getByText('Nothing has been sent yet.')).toBeVisible()
  await expect(box.getByRole('button', { name: 'Send', exact: true })).toBeDisabled()
  await box.getByRole('textbox', { name: 'Message' }).fill('Gate code is 4711')
  await box.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(box.getByRole('region', { name: 'Messages sent' })).toContainText('Gate code is 4711')
  await expect(box.getByRole('textbox', { name: 'Message' })).toHaveValue('')
  const sent = await messagesOf(request, route)
  expect(sent.map((m) => m.text)).toEqual(['Gate code is 4711'])
  expect(sent[0].by).toBeTruthy()
  await box.getByRole('textbox', { name: 'Message' }).fill('Come back to the depot')
  await box.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(box.getByRole('region', { name: 'Messages sent' }).getByRole('listitem').first()).toContainText('Come back to the depot')
  await box.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('button', { name: 'Message the driver' })).toContainText('2')
})

test('UC-60.2 with nobody assigned to the route nothing can be sent', async ({ page, request }) => {
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  const box = await open(page)
  await expect(box.getByRole('alert')).toHaveText('Assign a user first')
  await expect(box.getByRole('textbox', { name: 'Message' })).toBeDisabled()
  await expect(box.getByRole('button', { name: 'Send', exact: true })).toBeDisabled()
  const refused = await request.post(`/api/v1/routes/${route.id}/messages`, { data: { text: 'hello' } })
  expect(refused.status()).toBe(409)
  expect((await messagesOf(request, route)).length).toBe(0)
})

test('UC-60.3 an empty or too long message is not taken', async ({ request }) => {
  const driver = await newDriver(request)
  const route = await makeRoute(request, { stops: 1, driver: driver.name, vehicle: 'Vehicle 0001' })
  const url = `/api/v1/routes/${route.id}/messages`
  expect((await request.post(url, { data: { text: '' } })).status()).toBe(400)
  expect((await request.post(url, { data: { text: 'x'.repeat(1001) } })).status()).toBe(400)
  expect((await request.post(url, { data: { text: '   ' } })).status()).toBe(400)
  expect((await request.post(url, { data: { text: 'x'.repeat(1000) } })).status()).toBe(201)
})

test('UC-60.4 the activity feed shows each message and can be narrowed to them', async ({ page, request }) => {
  const driver = await newDriver(request)
  const route = await makeRoute(request, { stops: 1, driver: driver.name, vehicle: 'Vehicle 0001' })
  expect((await request.post(`/api/v1/routes/${route.id}/messages`, { data: { text: 'Call the office' } })).status()).toBe(201)
  await openEditor(page, route)
  await page.getByRole('button', { name: 'Toggle route info' }).click()
  await info(page).getByRole('tab', { name: 'Activity tab' }).click()
  const events = info(page).getByRole('listitem').locator('p:first-child')
  await expect(events.first()).toHaveText(`Message to ${driver.name}: Call the office`)
  await info(page).getByLabel('Filter events').selectOption({ label: 'Messages to the driver' })
  await expect(events).toHaveCount(1)
})

test('UC-60.5 the driver sees the message on the phone, and it stays marked until it is acknowledged', async ({ request, browser }) => {
  const driver = await newDriver(request)
  const route = await makeRoute(request, { stops: 2, driver: driver.name, vehicle: 'Vehicle 0001' })
  await backdoor(request, route).dispatch()
  const phone = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: PHONE })
  const theirs = await phone.newPage()
  await visit(theirs, '/')
  await theirs.getByLabel('Login').fill(driver.login)
  await theirs.getByLabel('Password').fill('driver pass')
  await theirs.getByRole('button', { name: 'Log in' }).click()
  await expect(theirs.getByRole('heading', { level: 1, name: driver.name })).toBeVisible()
  await expect(theirs.getByRole('region', { name: 'Messages from the office' })).toHaveCount(0)

  expect((await request.post(`/api/v1/routes/${route.id}/messages`, { data: { text: 'Use the back door' } })).status()).toBe(201)
  await theirs.reload()
  const messages = theirs.getByRole('region', { name: 'Messages from the office' })
  await expect(messages).toContainText('Use the back door')
  await expect(messages).toContainText('1 new')
  await messages.getByRole('button', { name: 'Got it' }).click()
  await expect(messages.getByRole('button', { name: 'Got it' })).toHaveCount(0)
  await expect(messages).not.toContainText('new')
  await theirs.reload()
  await expect(messages).toContainText('Use the back door')
  await expect(messages.getByRole('button', { name: 'Got it' })).toHaveCount(0)
  await phone.close()
})
