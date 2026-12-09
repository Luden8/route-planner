// UC-33: the address book.
import type { APIRequestContext, Page } from '@playwright/test'
import type { Contact } from '../src/entities/route/model/types'
import { backdoor, choose, confirm, dialog, expect, getRoute, inDays, makeRoute, newTag, openEditor, openList, test, visit } from './fixtures'

const table = (page: Page) => page.getByRole('table', { name: 'Contacts' })
const row = (page: Page, alias: string) => table(page).getByRole('row').filter({ has: page.getByRole('checkbox', { name: `Select ${alias}`, exact: true }) })
const search = (page: Page) => page.getByRole('textbox', { name: 'Search contacts' })
const contacts = async (request: APIRequestContext, tag: string) =>
  ((await (await request.get('/api/v1/contacts')).json()) as Contact[]).filter((c) => c.alias.startsWith(tag))

/** Contacts of one test, all named with its tag. */
async function save(request: APIRequestContext, tag: string, ...list: (Partial<Contact> & { alias: string })[]): Promise<Contact[]> {
  const data = { contacts: list.map((c, i) => ({ address: `${10 + i} Known St`, lat: 29.78 + i / 100, lng: -95.36, ...c, alias: `${tag}${c.alias}` })) }
  const response = await request.post('/api/v1/contacts', { data })
  expect(response.ok(), await response.text()).toBe(true)
  return response.json()
}

/** The book, narrowed to the contacts of one test. */
async function openBook(page: Page, tag: string) {
  await visit(page, '/#/contacts')
  await expect(page.getByRole('heading', { level: 1, name: 'Address Book' })).toBeVisible()
  await search(page).fill(tag)
}

test('UC-33.1 an empty book says so, and an address found by search is added', async ({ page, request }) => {
  const all = (await (await request.get('/api/v1/contacts')).json()) as Contact[]
  if (all.length) await request.post('/api/v1/contacts/remove', { data: { ids: all.map((c) => c.id) } })
  const tag = newTag()
  await openList(page)
  await page.getByRole('link', { name: 'Address Book' }).click()
  await expect(page.getByText('The address book is empty.')).toBeVisible()
  await page.getByRole('button', { name: 'Add Address' }).click()
  const form = dialog(page, 'Add Address')
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled()
  await form.getByLabel('Search address').fill('80 Known St')
  await form.getByLabel('Search address').press('Enter')
  await form.getByRole('list', { name: 'Found addresses' }).getByRole('button').click()
  await form.getByLabel('Alias').fill(`${tag}Cafe`)
  await form.getByLabel('First Name').fill('Ann')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, `${tag}Cafe`)).toContainText('80 Known St, Houston, TX')
  await expect(row(page, `${tag}Cafe`)).toContainText('Ann')
  expect(await contacts(request, tag)).toMatchObject([{ lat: 29.85, lng: -95.36, firstName: 'Ann', stopType: 'DELIVERY' }])
})

test('UC-33.2 a contact is changed, Cancel keeps it, and a wrong one is not saved', async ({ page, request }) => {
  const tag = newTag()
  await save(request, tag, { alias: 'Cafe', phone: '111' })
  await openBook(page, tag)
  const form = dialog(page, 'Edit Address')
  const edit = () => row(page, `${tag}Cafe`).getByRole('button', { name: `Edit ${tag}Cafe` }).click()

  await edit()
  await form.getByLabel('Phone').fill('999')
  await form.getByRole('button', { name: 'Cancel' }).click()
  await expect(row(page, `${tag}Cafe`)).toContainText('111')

  await edit()
  await form.getByLabel('Address', { exact: true }).fill('  ')
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled()
  await form.getByLabel('Address', { exact: true }).fill('10 Known St')
  await form.getByLabel('Lat & Lng').fill('nowhere')
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled()
  await form.getByLabel('Lat & Lng').fill('29.8, -95.4')
  await form.getByRole('button', { name: 'Add time window' }).click()
  await form.getByLabel('Window 1 to').fill('08:00')
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled()
  await form.getByLabel('Window 1 to').fill('12:00')

  await form.getByLabel('Phone').fill('222')
  await form.getByLabel('Group').fill('North')
  await form.getByLabel('Type').selectOption('PICKUP')
  await form.getByLabel('Service Time, min').fill('15')
  await form.getByLabel('Weight').fill('20')
  await form.getByLabel('Field name').fill('Gate')
  await form.getByLabel('Field value').fill('12')
  await form.getByRole('button', { name: 'Add field' }).click()
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, `${tag}Cafe`)).toContainText('222')
  expect(await contacts(request, tag)).toMatchObject([{
    phone: '222', group: 'North', stopType: 'PICKUP', serviceSeconds: 900, weight: 20, lat: 29.8, lng: -95.4,
    timeWindows: [{ from: 540, to: 720 }], custom: [{ name: 'Gate', value: '12' }],
  }])
})

test('UC-33.3 contacts are searched by what they hold, and the matches are counted', async ({ page, request }) => {
  const tag = newTag()
  await save(request, tag, { alias: 'Cafe', group: `${tag}North`, phone: '555-0100' }, { alias: 'Bank', firstName: 'Zed', lastName: `${tag}Q` })
  await openBook(page, tag)
  await expect(page.getByText(/^2 of \d+ contacts$/)).toBeVisible()
  await search(page).fill(`${tag}North`)
  await expect(row(page, `${tag}Cafe`)).toBeVisible()
  await expect(row(page, `${tag}Bank`)).toHaveCount(0)
  await search(page).fill(`zed ${tag}q`)
  await expect(row(page, `${tag}Bank`)).toBeVisible()
  await search(page).fill(`${tag}nothing`)
  await expect(page.getByText('No contact matches the search.')).toBeVisible()
})

test('UC-33.4 contacts are removed after a confirmation, several or one', async ({ page, request }) => {
  const tag = newTag()
  await save(request, tag, { alias: 'A' }, { alias: 'B' }, { alias: 'C' })
  await openBook(page, tag)
  await row(page, `${tag}A`).getByRole('checkbox').check()
  await row(page, `${tag}B`).getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Remove Selected (2)' }).click()
  await dialog(page, 'Remove Contacts').getByRole('button', { name: 'Cancel' }).click()
  expect(await contacts(request, tag)).toHaveLength(3)
  await page.getByRole('button', { name: 'Remove Selected (2)' }).click()
  await confirm(page, 'Remove Contacts', 'Remove')
  await expect(row(page, `${tag}A`)).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Remove Selected/ })).toHaveCount(0)
  await row(page, `${tag}C`).getByRole('button', { name: `Remove ${tag}C` }).click()
  await confirm(page, 'Remove Contacts', 'Remove')
  await expect.poll(() => contacts(request, tag)).toEqual([])
})

test('UC-33.5 a route is planned from the selected contacts with their data', async ({ page, request }) => {
  const tag = newTag()
  const [cafe] = await save(
    request, tag,
    { alias: 'Cafe', firstName: 'Ann', lastName: 'Lee', phone: '555', stopType: 'PICKUP', serviceSeconds: 900, timeWindows: [{ from: 600, to: 720 }] },
    { alias: 'Bank' },
    { alias: 'Left out' },
  )
  await openBook(page, tag)
  await row(page, `${tag}Cafe`).getByRole('checkbox').check()
  await row(page, `${tag}Bank`).getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Plan Route with Selected (2)' }).click()
  const form = dialog(page, 'Plan Route')
  await form.getByLabel('Route Name').fill(`${tag}route`)
  await form.getByLabel('Start Date').fill(inDays(81))
  await form.getByLabel('Start Time').fill('08:00')
  await form.getByRole('button', { name: 'Create Route' }).click()
  await expect(page).toHaveURL(/#\/routes\/r\d+$/)
  const route = await getRoute(request, page.url().split('/').at(-1)!)
  expect(route).toMatchObject({ name: `${tag}route`, date: inDays(81), startMinutes: 480 })
  expect(route.destinations.slice(1).map((d) => d.alias).sort()).toEqual([`${tag}Bank`, `${tag}Cafe`])
  expect(route.destinations.find((d) => d.alias === `${tag}Cafe`)).toMatchObject({
    contactId: cafe.id, customerName: 'Ann Lee', phone: '555', stopType: 'PICKUP', serviceSeconds: 900, timeWindows: [{ from: 600, to: 720 }],
  })
})

test('UC-33.6 routes already made keep their copy when the contact changes or goes', async ({ page, request }) => {
  const tag = newTag()
  const [cafe] = await save(request, tag, { alias: 'Cafe', phone: '111' })
  const route = await makeRoute(request, { stops: 0 })
  await request.post(`/api/v1/routes/${route.id}/stops`, {
    data: { alias: cafe.alias, address: cafe.address, lat: cafe.lat, lng: cafe.lng, contactId: cafe.id, details: { phone: '111' } },
  })
  await openBook(page, tag)
  await row(page, `${tag}Cafe`).getByRole('button', { name: `Edit ${tag}Cafe` }).click()
  await dialog(page, 'Edit Address').getByLabel('Phone').fill('222')
  await dialog(page, 'Edit Address').getByRole('button', { name: 'Save' }).click()
  await expect(row(page, `${tag}Cafe`)).toContainText('222')
  await row(page, `${tag}Cafe`).getByRole('button', { name: `Remove ${tag}Cafe` }).click()
  await confirm(page, 'Remove Contacts', 'Remove')
  await expect(row(page, `${tag}Cafe`)).toHaveCount(0)
  expect((await getRoute(request, route.id)).destinations[1]).toMatchObject({ phone: '111', contactId: cafe.id })
})

test('UC-33.7 a contact is inserted into the best route of a day', async ({ page, request }) => {
  const tag = newTag()
  const date = inDays(83)
  const route = await makeRoute(request, { stops: 2, date })
  const [cafe] = await save(request, tag, { alias: 'Cafe', phone: '555' })
  await openBook(page, tag)
  await row(page, `${tag}Cafe`).getByRole('button', { name: `Insert ${tag}Cafe into best route` }).click()
  const form = dialog(page, 'Insert into Best Route')
  await form.getByLabel('Scheduled For').fill(inDays(84))
  await expect(form).toContainText('No unlocked route')
  await expect(form.getByRole('button', { name: 'Insert' })).toBeDisabled()
  await form.getByLabel('Scheduled For').fill(date)
  await form.getByRole('radio', { name: new RegExp(route.name) }).check()
  await form.getByRole('button', { name: 'Insert' }).click()
  await expect.poll(async () => (await getRoute(request, route.id)).destinations.find((d) => d.contactId === cafe.id)).toMatchObject({ alias: cafe.alias, phone: '555' })
})

test('UC-33.8 in the editor a destination is taken from the address book', async ({ page, request }) => {
  const tag = newTag()
  const [cafe] = await save(request, tag, { alias: 'Cafe', phone: '555', timeWindows: [{ from: 600, to: 720 }] })
  const route = await makeRoute(request, { stops: 1 })
  await openEditor(page, route)
  await choose(page, 'Insert', 'Destination by Address')
  const box = dialog(page, 'Insert Address')
  await box.getByLabel('From Address Book').fill(tag)
  await box.getByRole('list', { name: 'Contacts' }).getByRole('button').click()
  await expect(box.getByLabel('Alias')).toHaveValue(cafe.alias)
  await expect(box.getByLabel('Lat & Lng')).toHaveValue('29.780000, -95.360000')
  await box.getByRole('button', { name: 'Insert' }).click()
  await expect.poll(async () => (await getRoute(request, route.id)).destinations.at(-1)).toMatchObject({
    alias: cafe.alias, contactId: cafe.id, phone: '555', timeWindows: [{ from: 600, to: 720 }],
  })
})

test('UC-33.9 the book tells on which routes a contact is and when it was visited', async ({ page, request }) => {
  const tag = newTag()
  const [cafe] = await save(request, tag, { alias: 'Cafe' })
  const names = [`${tag}past`, `${tag}coming`]
  for (const [i, date] of [inDays(-3), inDays(85)].entries()) {
    const route = await makeRoute(request, { stops: 0, date, name: names[i] })
    await request.post(`/api/v1/routes/${route.id}/stops`, { data: { alias: 'Stop A', address: cafe.address, lat: cafe.lat, lng: cafe.lng, contactId: cafe.id } })
    if (i === 0) await backdoor(request, await getRoute(request, route.id)).visit('Stop A', 'done')
  }
  await openBook(page, tag)
  const cells = row(page, `${tag}Cafe`).getByRole('cell')
  const past = new Date(`${inDays(-3)}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  await expect(cells.filter({ hasText: names[1] })).toHaveCount(1)
  await expect(row(page, `${tag}Cafe`)).toContainText(past)
  await expect(row(page, `${tag}Cafe`).getByRole('cell', { name: '2', exact: true })).toHaveCount(1)
  await expect(row(page, `${tag}Cafe`).getByRole('cell', { name: '1', exact: true })).toHaveCount(1)
  await row(page, `${tag}Cafe`).getByRole('link', { name: names[1] }).click()
  await expect(page.getByRole('heading', { level: 1, name: names[1] })).toBeVisible()
})

test('UC-33.10 the map shows the contacts that match, and a pin opens its card', async ({ page, request }) => {
  const tag = newTag()
  await save(request, tag, { alias: 'Cafe', phone: '555' }, { alias: 'Bank' })
  await openBook(page, tag)
  await page.getByRole('button', { name: 'Map', exact: true }).click()
  const map = page.getByRole('region', { name: 'Contacts map' })
  await expect(map.getByRole('button', { name: `${tag}Cafe`, exact: true })).toBeVisible()
  await expect(map.getByRole('button', { name: `${tag}Bank`, exact: true })).toBeVisible()
  await search(page).fill(`${tag}Cafe`)
  await expect(map.getByRole('button', { name: `${tag}Bank`, exact: true })).toHaveCount(0)
  await map.getByRole('button', { name: `${tag}Cafe`, exact: true }).click()
  const card = page.getByRole('region', { name: `${tag}Cafe` })
  await expect(card).toContainText('555')
  await card.getByRole('button', { name: 'Edit' }).click()
  await expect(dialog(page, 'Edit Address').getByLabel('Alias')).toHaveValue(`${tag}Cafe`)
})

test('UC-33.11 clients are uploaded from a file with their addresses found', async ({ page, request }) => {
  const tag = newTag()
  await openBook(page, tag)
  await page.getByRole('button', { name: 'Upload Addresses' }).click()
  const form = dialog(page, 'Upload Addresses')
  const lines = [
    'Name,Address,First Name,Last Name,Group,Phone,Window From,Window To',
    `${tag}Ann,10 Known St,Ann,Lee,North,555,9am,11am`,
    `${tag}Bob,20 Known St,,,,,,`,
    `${tag}Lost,1 Nowhere Ln,,,,,,`,
  ]
  await form.locator('input[type=file]').setInputFiles({ name: 'clients.csv', mimeType: 'text/csv', buffer: Buffer.from(lines.join('\n')) })
  await expect(form.getByRole('status')).toHaveText('3 lines: 2 to import, 1 not found')
  await form.getByRole('button', { name: 'Add 2 contacts' }).click()
  await expect(form).toHaveCount(0)
  await expect(row(page, `${tag}Ann`)).toContainText('North')
  expect(await contacts(request, tag)).toMatchObject([
    { address: '10 Known St, Houston, TX', firstName: 'Ann', lastName: 'Lee', phone: '555', timeWindows: [{ from: 540, to: 660 }] },
    { address: '20 Known St, Houston, TX' },
  ])
})
