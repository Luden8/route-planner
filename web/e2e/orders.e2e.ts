// UC-51: orders.
import type { APIRequestContext, Page } from '@playwright/test'
import type { Contact, Order } from '../src/entities/route/model/types'
import { backdoor, confirm, dialog, expect, getRoute, inDays, makeRoute, newTag, openList, test, visit } from './fixtures'

const table = (page: Page) => page.getByRole('table', { name: 'Orders' })
const row = (page: Page, alias: string) => table(page).getByRole('row').filter({ has: page.getByRole('checkbox', { name: `Select ${alias}`, exact: true }) })
const search = (page: Page) => page.getByRole('textbox', { name: 'Search orders' })
const orders = async (request: APIRequestContext, tag: string) =>
  ((await (await request.get('/api/v1/orders')).json()) as Order[]).filter((o) => o.contact.alias.startsWith(tag))

interface Made { alias: string; day?: string; contact?: Partial<Contact> }

/** Orders of one test, all named with its tag. */
async function save(request: APIRequestContext, tag: string, ...list: Made[]): Promise<Order[]> {
  const data = {
    orders: list.map(({ alias, day = '', contact }, i) => ({
      contact: { address: `${10 + i} Known St`, lat: 29.78 + i / 100, lng: -95.36, ...contact, alias: `${tag}${alias}` },
      scheduledFor: day,
    })),
  }
  const response = await request.post('/api/v1/orders', { data })
  expect(response.ok(), await response.text()).toBe(true)
  return response.json()
}

/** A route of the orders, made the way the page makes it. */
async function plan(request: APIRequestContext, date: string, ...list: Order[]) {
  const stops = list.map((o) => ({ alias: o.contact.alias, address: o.contact.address, lat: o.contact.lat, lng: o.contact.lng, orderId: o.id }))
  const response = await request.post('/api/v1/routes', { data: { name: `${newTag()}plan`, date, startMinutes: 540, stops } })
  expect(response.ok(), await response.text()).toBe(true)
  return getRoute(request, (await response.json()).id)
}

/** The orders, narrowed to those of one test. */
async function openOrders(page: Page, tag: string) {
  await visit(page, '/#/orders')
  await expect(page.getByRole('heading', { level: 1, name: 'Orders' })).toBeVisible()
  await search(page).fill(tag)
}

const tab = (page: Page, name: string, count: number) => page.getByRole('button', { name: `${name} ${count}`, exact: true })

test('UC-51.1 an empty page says so, and an order is created with an address found by search', async ({ page, request }) => {
  const all = (await (await request.get('/api/v1/orders')).json()) as Order[]
  if (all.length) await request.post('/api/v1/orders/remove', { data: { ids: all.map((o) => o.id) } })
  const tag = newTag()
  await openList(page)
  await page.getByRole('link', { name: 'Orders', exact: true }).click()
  await expect(page.getByText('There are no orders.')).toBeVisible()
  await page.getByRole('button', { name: 'Create Order' }).click()
  const form = dialog(page, 'Create Order')
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled()
  await form.getByLabel('Search address').fill('80 Known St')
  await form.getByLabel('Search address').press('Enter')
  await form.getByRole('list', { name: 'Found addresses' }).getByRole('button').click()
  await form.getByLabel('Alias').fill(`${tag}Parcel`)
  await form.getByLabel('Scheduled For').fill(inDays(91))
  await form.getByLabel('Weight').fill('12')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, `${tag}Parcel`)).toContainText('80 Known St, Houston, TX')
  await expect(row(page, `${tag}Parcel`)).toContainText('Scheduled')
  expect(await orders(request, tag)).toMatchObject([{ status: 'scheduled', scheduledFor: inDays(91), contact: { lat: 29.85, lng: -95.36, weight: 12 } }])
})

test('UC-51.2 an order without a day is New and is planned only once it has one', async ({ page, request }) => {
  const tag = newTag()
  await save(request, tag, { alias: 'Loose' }, { alias: 'Fixed', day: inDays(91) })
  await openOrders(page, tag)
  await expect(tab(page, 'Open', 2)).toBeVisible()
  await expect(tab(page, 'Plan Routes', 1)).toBeVisible()
  await expect(row(page, `${tag}Loose`)).toContainText('New')
  await page.getByRole('button', { name: 'Plan Routes 1', exact: true }).click()
  await expect(row(page, `${tag}Fixed`)).toBeVisible()
  await expect(row(page, `${tag}Loose`)).toHaveCount(0)
  await page.getByRole('button', { name: 'Open 2', exact: true }).click()
  await row(page, `${tag}Loose`).getByRole('checkbox').check()
  await expect(page.getByRole('button', { name: 'Plan New Route (1)' })).toBeDisabled()
  await page.getByRole('button', { name: 'Reschedule (1)' }).click()
  await dialog(page, 'Reschedule Orders').getByLabel('Scheduled For').fill(inDays(92))
  await confirm(page, 'Reschedule Orders', 'Reschedule')
  await expect(tab(page, 'Plan Routes', 2)).toBeVisible()
  await expect(row(page, `${tag}Loose`)).toContainText('Scheduled')
})

test('UC-51.3 an order is changed, Cancel keeps it, and a wrong one is not saved', async ({ page, request }) => {
  const tag = newTag()
  await save(request, tag, { alias: 'Parcel', day: inDays(91), contact: { phone: '111' } })
  await openOrders(page, tag)
  const form = dialog(page, 'Edit Order')
  const edit = () => row(page, `${tag}Parcel`).getByRole('button', { name: `Edit ${tag}Parcel` }).click()

  await edit()
  await form.getByLabel('Phone').fill('999')
  await form.getByRole('button', { name: 'Cancel' }).click()
  expect(await orders(request, tag)).toMatchObject([{ contact: { phone: '111' } }])

  await edit()
  await form.getByLabel('Address', { exact: true }).fill('  ')
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled()
  await form.getByLabel('Address', { exact: true }).fill('10 Known St')
  await form.getByRole('button', { name: 'Add time window' }).click()
  await form.getByLabel('Window 1 to').fill('08:00')
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled()
  await form.getByLabel('Window 1 to').fill('12:00')
  await form.getByLabel('Phone').fill('222')
  await form.getByLabel('Scheduled For').fill(inDays(93))
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(form).toHaveCount(0)
  await expect.poll(() => orders(request, tag)).toMatchObject([{ scheduledFor: inDays(93), contact: { phone: '222', timeWindows: [{ from: 540, to: 720 }] } }])
})

test('UC-51.4 orders are searched and narrowed to a day, and each list counts what it would show', async ({ page, request }) => {
  const tag = newTag()
  await save(
    request, tag,
    { alias: 'Cafe', day: inDays(91), contact: { phone: '555-0100' } },
    { alias: 'Bank', day: inDays(92), contact: { firstName: 'Zed', lastName: `${tag}Q` } },
  )
  await openOrders(page, tag)
  await expect(tab(page, 'All Orders', 2)).toBeVisible()
  await page.getByLabel('Scheduled For Date').fill(inDays(92))
  await expect(row(page, `${tag}Bank`)).toBeVisible()
  await expect(row(page, `${tag}Cafe`)).toHaveCount(0)
  await expect(tab(page, 'All Orders', 1)).toBeVisible()
  await page.getByRole('button', { name: 'Any day' }).click()
  await search(page).fill('555-0100')
  await expect(row(page, `${tag}Cafe`)).toBeVisible()
  await expect(row(page, `${tag}Bank`)).toHaveCount(0)
  await search(page).fill(`zed ${tag}q`)
  await expect(row(page, `${tag}Bank`)).toBeVisible()
  await search(page).fill(`${tag}nothing`)
  await expect(page.getByText('No order matches.')).toBeVisible()
})

test('UC-51.5 a route is planned from the selected orders, which are then routed', async ({ page, request }) => {
  const tag = newTag()
  const day = inDays(94)
  const [parcel] = await save(
    request, tag,
    { alias: 'Parcel', day, contact: { firstName: 'Ann', lastName: 'Lee', phone: '555', stopType: 'PICKUP', serviceSeconds: 900, weight: 7, timeWindows: [{ from: 600, to: 720 }] } },
    { alias: 'Box', day },
    { alias: 'Left out', day },
  )
  await openOrders(page, tag)
  await row(page, `${tag}Parcel`).getByRole('checkbox').check()
  await row(page, `${tag}Box`).getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Plan New Route (2)' }).click()
  const form = dialog(page, 'Plan Route')
  await expect(form.getByLabel('Start Date')).toHaveValue(day)
  await form.getByLabel('Route Name').fill(`${tag}route`)
  await form.getByLabel('Start Time').fill('08:00')
  await form.getByRole('button', { name: 'Create Route' }).click()
  await expect(page).toHaveURL(/#\/routes\/r\d+$/)
  const route = await getRoute(request, page.url().split('/').at(-1)!)
  expect(route).toMatchObject({ name: `${tag}route`, date: day, startMinutes: 480 })
  expect(route.destinations.slice(1).map((d) => d.alias).sort()).toEqual([`${tag}Box`, `${tag}Parcel`])
  expect(route.destinations.find((d) => d.alias === `${tag}Parcel`)).toMatchObject({
    orderId: parcel.id, customerName: 'Ann Lee', phone: '555', stopType: 'PICKUP', serviceSeconds: 900, weight: 7, timeWindows: [{ from: 600, to: 720 }],
  })

  await openOrders(page, tag)
  await expect(row(page, `${tag}Left out`)).toContainText('Scheduled')
  await expect(row(page, `${tag}Parcel`)).toHaveCount(0)
  await expect(tab(page, 'Plan Routes', 1)).toBeVisible()
  await tab(page, 'In Progress', 2).click()
  await expect(row(page, `${tag}Parcel`)).toContainText('Routed')
  await expect(row(page, `${tag}Parcel`).getByRole('link', { name: `${tag}route` })).toBeVisible()
  await row(page, `${tag}Parcel`).getByRole('checkbox').check()
  await expect(page.getByRole('button', { name: 'Plan New Route (1)' })).toBeDisabled()
})

test('UC-51.6 an order is inserted into the best route of its day', async ({ page, request }) => {
  const tag = newTag()
  const date = inDays(95)
  const route = await makeRoute(request, { stops: 2, date })
  const [parcel] = await save(request, tag, { alias: 'Parcel', day: date, contact: { phone: '555' } })
  await openOrders(page, tag)
  await row(page, `${tag}Parcel`).getByRole('button', { name: `Insert ${tag}Parcel into best route` }).click()
  const form = dialog(page, 'Insert into Best Route')
  await expect(form.getByLabel('Scheduled For')).toHaveValue(date)
  await form.getByRole('radio', { name: new RegExp(route.name) }).check()
  await form.getByRole('button', { name: 'Insert' }).click()
  await expect.poll(async () => (await getRoute(request, route.id)).destinations.find((d) => d.orderId === parcel.id)).toMatchObject({ alias: parcel.contact.alias, phone: '555' })
  await tab(page, 'In Progress', 1).click()
  await expect(row(page, `${tag}Parcel`)).toContainText('Routed')
  await expect(row(page, `${tag}Parcel`).getByRole('link', { name: route.name })).toBeVisible()
})

test('UC-51.7 what is reported on the road closes or fails an order, and a failed one is planned again', async ({ page, request }) => {
  const tag = newTag()
  const day = inDays(96)
  const [done, failed, waiting] = await save(request, tag, { alias: 'Done', day }, { alias: 'Failed', day }, { alias: 'Waiting', day })
  const first = await plan(request, day, done, failed, waiting)
  await backdoor(request, first).status('started')
  await backdoor(request, first).visit(done.contact.alias, 'done')
  await backdoor(request, first).visit(failed.contact.alias, 'failed')
  await openOrders(page, tag)
  await expect(tab(page, 'Closed', 1)).toBeVisible()
  await expect(tab(page, 'Failed', 1)).toBeVisible()
  await expect(tab(page, 'In Progress', 1)).toBeVisible()
  await page.getByRole('button', { name: 'Failed 1', exact: true }).click()
  await row(page, `${tag}Failed`).getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Plan New Route (1)' }).click()
  await dialog(page, 'Plan Route').getByLabel('Route Name').fill(`${tag}again`)
  await dialog(page, 'Plan Route').getByRole('button', { name: 'Create Route' }).click()
  await expect(page).toHaveURL(/#\/routes\/r\d+$/)
  await openOrders(page, tag)
  await expect(tab(page, 'Failed', 0)).toBeVisible()
  await page.getByRole('button', { name: 'In Progress 2', exact: true }).click()
  await expect(row(page, `${tag}Failed`).getByRole('link', { name: `${tag}again` })).toBeVisible()
})

test('UC-51.8 an order goes back to Scheduled when its route is deleted', async ({ page, request }) => {
  const tag = newTag()
  const day = inDays(97)
  const [parcel] = await save(request, tag, { alias: 'Parcel', day })
  const route = await plan(request, day, parcel)
  await openOrders(page, tag)
  await tab(page, 'In Progress', 1).click()
  await expect(row(page, `${tag}Parcel`)).toContainText('Routed')
  expect((await request.delete(`/api/v1/routes/${route.id}`)).ok()).toBe(true)
  await openOrders(page, tag)
  await expect(row(page, `${tag}Parcel`)).toContainText('Scheduled')
  await expect(tab(page, 'Plan Routes', 1)).toBeVisible()
})

test('UC-51.9 orders are rescheduled, canceled and restored, and a closed order stays as it is', async ({ page, request }) => {
  const tag = newTag()
  const day = inDays(97)
  const [closed] = await save(request, tag, { alias: 'Closed', day }, { alias: 'A', day }, { alias: 'B', day })
  const route = await plan(request, day, closed)
  await backdoor(request, route).status('started')
  await backdoor(request, route).visit(closed.contact.alias, 'done')
  await openOrders(page, tag)

  await row(page, `${tag}A`).getByRole('checkbox').check()
  await row(page, `${tag}B`).getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Cancel Orders (2)' }).click()
  await dialog(page, 'Cancel Orders').getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(row(page, `${tag}A`)).toContainText('Scheduled')
  await page.getByRole('button', { name: 'Cancel Orders (2)' }).click()
  await confirm(page, 'Cancel Orders', 'Cancel Orders')
  await expect(row(page, `${tag}A`)).toHaveCount(0)
  await page.getByRole('button', { name: 'Canceled 2', exact: true }).click()
  await expect(row(page, `${tag}A`)).toContainText('Canceled')
  expect((await orders(request, tag)).filter((o) => o.canceled).map((o) => o.contact.alias).sort()).toEqual([`${tag}A`, `${tag}B`])

  await row(page, `${tag}A`).getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Restore (1)' }).click()
  await expect(row(page, `${tag}A`)).toHaveCount(0)
  await page.getByRole('button', { name: 'Open 1', exact: true }).click()
  await row(page, `${tag}A`).getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Reschedule (1)' }).click()
  await dialog(page, 'Reschedule Orders').getByLabel('Scheduled For').fill(inDays(98))
  await confirm(page, 'Reschedule Orders', 'Reschedule')
  await expect.poll(async () => (await orders(request, tag)).find((o) => o.contact.alias === `${tag}A`)?.scheduledFor).toBe(inDays(98))

  await page.getByRole('button', { name: 'Closed 1', exact: true }).click()
  await row(page, `${tag}Closed`).getByRole('checkbox').check()
  await expect(page.getByRole('button', { name: 'Reschedule (1)' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Cancel Orders (1)' })).toBeDisabled()
})

test('UC-51.10 orders are deleted after a confirmation, and routes keep their destinations', async ({ page, request }) => {
  const tag = newTag()
  const day = inDays(99)
  const [planned, a, b] = await save(request, tag, { alias: 'Planned', day }, { alias: 'A', day }, { alias: 'B', day })
  const route = await plan(request, day, planned)
  await openOrders(page, tag)
  await row(page, `${tag}A`).getByRole('checkbox').check()
  await row(page, `${tag}B`).getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Delete (2)' }).click()
  await dialog(page, 'Delete Orders').getByRole('button', { name: 'Cancel' }).click()
  expect(await orders(request, tag)).toHaveLength(3)
  await page.getByRole('button', { name: 'Delete (2)' }).click()
  await confirm(page, 'Delete Orders', 'Delete')
  await expect(row(page, `${tag}A`)).toHaveCount(0)
  expect((await orders(request, tag)).map((o) => o.id)).toEqual([planned.id])
  expect([a.id, b.id]).not.toContain(planned.id)
  await page.getByRole('button', { name: 'In Progress 1', exact: true }).click()
  await row(page, `${tag}Planned`).getByRole('button', { name: `Delete ${tag}Planned` }).click()
  await confirm(page, 'Delete Orders', 'Delete')
  await expect.poll(() => orders(request, tag)).toEqual([])
  expect((await getRoute(request, route.id)).destinations[1]).toMatchObject({ alias: `${tag}Planned`, orderId: planned.id })
})

test('UC-51.11 orders are uploaded from a file with the day they are for', async ({ page, request }) => {
  const tag = newTag()
  await openOrders(page, tag)
  await page.getByRole('button', { name: 'Upload Orders' }).click()
  const form = dialog(page, 'Upload Orders')
  const lines = [
    'Name,Address,Scheduled For,Weight,Window From,Window To',
    `${tag}Ann,10 Known St,12/20/2026,4,9am,11am`,
    `${tag}Bob,20 Known St,,,,`,
    `${tag}Lost,1 Nowhere Ln,12/20/2026,,,`,
  ]
  await form.locator('input[type=file]').setInputFiles({ name: 'orders.csv', mimeType: 'text/csv', buffer: Buffer.from(lines.join('\n')) })
  await expect(form.getByRole('status')).toHaveText('3 lines: 2 to import, 1 not found')
  await form.getByRole('button', { name: 'Add 2 orders' }).click()
  await expect(form).toHaveCount(0)
  await expect(row(page, `${tag}Ann`)).toContainText('Scheduled')
  await expect(row(page, `${tag}Bob`)).toContainText('New')
  expect(await orders(request, tag)).toMatchObject([
    { scheduledFor: '2026-12-20', status: 'scheduled', contact: { address: '10 Known St, Houston, TX', weight: 4, timeWindows: [{ from: 540, to: 660 }] } },
    { scheduledFor: '', status: 'new', contact: { address: '20 Known St, Houston, TX' } },
  ])
})
