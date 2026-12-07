// What every end-to-end test shares: no network for map tiles, no errors on the page, and
// helpers that prepare data through the API.
import { test as base, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import type { Route } from '../src/entities/route/model/types'

export type { Route }
export { expect }

const EMPTY_STYLE = { version: 8, sources: {}, layers: [] }
/** One transparent pixel, standing in for an aerial photo. */
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='


/** The API of playwright.config.ts. */
const API = 'http://127.0.0.1:8181'

/** `errors` collects what the page logged; a test that provokes one empties it after checking. */
export const test = base.extend<{ errors: string[] }>({
  errors: async ({}, use) => {
    await use([])
  },
  // Straight to the API: through the proxy of the dev server, about one request of this
  // client in two hundred is held back until it gives up. Browsers are not affected.
  request: async ({ playwright }, use) => {
    const context = await playwright.request.newContext({ baseURL: API })
    await use(context)
    await context.dispose()
  },
  page: async ({ page, errors }, use) => {
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.route('https://tiles.openfreemap.org/**', (route) => route.fulfill({ json: EMPTY_STYLE }))
    await page.route('https://basemap.nationalmap.gov/**', (route) => route.fulfill({ contentType: 'image/png', body: Buffer.from(PIXEL, 'base64') }))
    await use(page)
    expect(errors, 'errors on the page').toEqual([])
  },
})

const iso = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
export const today = () => iso(new Date())
export const inDays = (days: number) => {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return iso(date)
}

async function ok<T>(response: { ok: () => boolean; status: () => number; text: () => Promise<string> }): Promise<T> {
  const text = await response.text()
  expect(response.ok(), `${response.status()} ${text}`).toBe(true)
  return (text ? JSON.parse(text) : undefined) as T
}

export const allRoutes = async (request: APIRequestContext) => ok<Route[]>(await request.get('/api/v1/routes'))
export const getRoute = async (request: APIRequestContext, id: string) => ok<Route>(await request.get(`/api/v1/routes/${id}`))
export const getSchedule = async (request: APIRequestContext, id: string) =>
  ok<{ arrivals: number[]; departures: number[]; distanceKm: number; durationMin: number }>(await request.get(`/api/v1/routes/${id}/schedule`))

/** Aliases in visit order, without the start. */
export const stopsOf = async (request: APIRequestContext, id: string) =>
  (await getRoute(request, id)).destinations.slice(1).map((d) => d.alias)

let made = 0

/** A name part that only the routes of one test share, to narrow the list to them. */
export const newTag = () => `E2E-${process.pid}-${++made}-`

export interface RouteOptions {
  stops?: number
  name?: string
  date?: string
  startMinutes?: number
  driver?: string | null
  vehicle?: string | null
  facility?: string | null
  contract?: string | null
}

/** A fresh route with the stops "Stop A", "Stop B"…, in that order, optimization off. */
export async function makeRoute(
  request: APIRequestContext,
  { stops = 4, name = `${newTag()}route`, date = today(), startMinutes = 540, driver = null, vehicle = null, facility = null, contract = null }: RouteOptions = {},
): Promise<Route> {
  let route = await ok<Route>(await request.post('/api/v1/routes', { data: { name, date, startMinutes } }))
  const url = `/api/v1/routes/${route.id}`
  route = await ok<Route>(
    await request.patch(url, { data: { driver, vehicle, facility, contract, settings: { ...route.settings, autoOptimize: false } } }),
  )
  for (let i = 0; i < stops; i++) {
    const letter = String.fromCharCode(65 + i)
    route = await ok<Route>(
      await request.post(`${url}/stops`, {
        data: { alias: `Stop ${letter}`, address: `${100 + i} Test St`, lat: 29.7648 + 0.02 * (i + 1), lng: -95.3604 + 0.015 * (i % 3) },
      }),
    )
  }
  return route
}

/** The same changes a user makes, made directly, to prepare a test. */
export function backdoor(request: APIRequestContext, route: Route) {
  const url = `/api/v1/routes/${route.id}`
  const stop = (alias: string) => `${url}/stops/${route.destinations.find((d) => d.alias === alias)!.id}`
  return {
    patch: async (data: object) => ok<Route>(await request.patch(url, { data })),
    settings: async (data: object) =>
      ok<Route>(await request.patch(url, { data: { settings: { ...(await getRoute(request, route.id)).settings, ...data } } })),
    lock: async (locked = true) => ok<Route>(await request.put(`${url}/lock`, { data: { locked } })),
    dispatch: async () => ok<Route>(await request.post(`${url}/dispatch`)),
    status: async (status: string) => ok<Route>(await request.put(`${url}/status`, { data: { status } })),
    order: async (...aliases: string[]) => {
      const current = (await getRoute(request, route.id)).destinations
      const stopIds = [current[0].id, ...aliases.map((a) => current.find((d) => d.alias === a)!.id)]
      return ok<Route>(await request.put(`${url}/stops/order`, { data: { stopIds } }))
    },
    visit: async (alias: string, status: string, times: { arrivedAt?: number; departedAt?: number } = {}) =>
      ok<Route>(await request.put(`${stop(alias)}/visit`, { data: { status, ...times } })),
    stop: async (alias: string, data: object) => ok<Route>(await request.patch(stop(alias), { data })),
    track: async (points: { second: number; lat: number; lng: number; speedKmh: number }[]) =>
      ok<void>(await request.post(`${url}/tracking`, { data: { points } })),
    windows: async (alias: string, ...windows: [number, number][]) =>
      ok<Route>(await request.patch(stop(alias), { data: { timeWindows: windows.map(([from, to]) => ({ from, to })) } })),
    note: async (alias: string, text: string) => ok<Route>(await request.post(`${stop(alias)}/notes`, { data: { text } })),
  }
}

/** A full load: a change of the hash alone would keep data that was since changed through the API. */
export async function visit(page: Page, url: string) {
  await page.goto('about:blank')
  await page.goto(url)
}

export async function openEditor(page: Page, route: Route) {
  await visit(page, `/#/routes/${route.id}`)
  await expect(page.getByRole('heading', { level: 1, name: route.name })).toBeVisible()
}

/** The list, narrowed to the routes whose name contains the text. */
export async function openList(page: Page, search?: string) {
  await visit(page, '/#/routes')
  await expect(page.getByRole('table', { name: 'Routes' })).toBeVisible()
  if (search) await page.getByRole('textbox', { name: 'Search routes' }).fill(search)
}

export const found = (page: Page, count: number) => expect(page.getByText(`${count} records found`)).toBeVisible()
/** The route rows that are in the DOM. */
export const rows = (page: Page) =>
  page.getByRole('table', { name: 'Routes' }).getByRole('row').filter({ has: page.getByRole('checkbox', { name: /^Select (?!all)/ }) })
export const row = (page: Page, name: string) => rows(page).filter({ has: page.getByRole('link', { name, exact: true }) })
/** The names of the listed routes, top to bottom. */
export const names = (page: Page) => rows(page).getByRole('link').allTextContents()

/** Two painted frames, so that scroll events of the last action are delivered. */
export const frame = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))

export const rowMenu = async (page: Page, name: string, item: string) => {
  const button = page.getByRole('button', { name: `Actions for ${name}`, exact: true })
  // A menu closes on scrolling, so the row is first moved clear of the pinned Total row.
  await button.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await frame(page)
  await button.click()
  await page.getByRole('button', { name: item, exact: true }).click()
}

/** Choose an item of a drop-down menu opened by the button with this name. */
export async function choose(page: Page, menu: string | RegExp, item: string) {
  await page.getByRole('button', { name: menu, exact: typeof menu === 'string' }).click()
  await page.getByRole('button', { name: item, exact: true }).click()
}

export const dialog = (page: Page, name: string): Locator => page.getByRole('dialog', { name })
/** Press the button of a dialog that carries it through. */
export const confirm = (page: Page, title: string, button: string) => dialog(page, title).getByRole('button', { name: button, exact: true }).click()

/** The row of one destination in the editor's list. */
export const stopRow = (page: Page, alias: string) =>
  page.getByRole('listitem').filter({ has: page.getByText(alias, { exact: true }) })
/** Aliases as the editor lists them, start included. */
export const listed = (page: Page) => page.locator('ol > li button span.font-semibold.truncate').allTextContents()

export async function openStop(page: Page, alias: string) {
  await stopRow(page, alias).getByText(alias, { exact: true }).click()
  const panel = page.getByRole('region', { name: 'Destination Info' })
  await expect(panel.getByLabel('Alias')).toHaveValue(alias)
  return panel
}

export async function stopMenu(page: Page, alias: string, item: string) {
  await stopRow(page, alias).click({ button: 'right' })
  await page.getByRole('menu').getByRole('button', { name: item, exact: true }).click()
}
