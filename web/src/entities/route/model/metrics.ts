// Planned and actual figures. "Actual" covers the part of the route that is already visited:
// the reported times where there are any, the estimate for the rest.
import { firstMovableIndex, isReported, scheduleOf } from './math'
import type { Destination, Route } from './types'

export interface Totals {
  destinations: number
  distanceKm: number
  travelMin: number
  serviceMin: number
  waitMin: number
  breakMin: number
  durationMin: number
  /** Stops that carry an order number. */
  orders: number
  pieces: number
  weight: number
  cube: number
  revenue: number
  cost: number
}

export interface PlanAndActual {
  planned: Totals
  actual: Totals
}

const LOADS = ['pieces', 'weight', 'cube', 'revenue', 'cost'] as const

function totalsOfPart(route: Route, counts: (d: Destination) => boolean = () => true): Totals {
  const schedule = scheduleOf(route)
  const stops = route.destinations.filter((d) => !d.isDepot && counts(d))
  const totals: Totals = {
    destinations: stops.length,
    distanceKm: schedule.distanceKm,
    travelMin: schedule.travelMin,
    serviceMin: schedule.serviceMin,
    waitMin: schedule.waitMin,
    breakMin: schedule.breakMin,
    durationMin: schedule.durationMin,
    orders: stops.filter((d) => d.orderNo).length,
    pieces: 0,
    weight: 0,
    cube: 0,
    revenue: 0,
    cost: 0,
  }
  for (const stop of stops) for (const key of LOADS) totals[key] += stop[key]
  return totals
}

/** The part of the route driven so far, and how much longer or shorter than planned the reported times were. */
function drivenPart(route: Route) {
  // A route nobody has started has no actual time, whatever the start itself takes.
  const driven = route.destinations.some(isReported) ? firstMovableIndex(route.destinations) : 0
  const part: Route = {
    ...route,
    destinations: route.destinations.slice(0, driven),
    settings: { ...route.settings, roundTrip: route.settings.roundTrip && driven === route.destinations.length },
  }
  const { service, arrivals, departures } = scheduleOf(part)
  let travel = 0
  let onSite = 0
  part.destinations.forEach((d, i) => {
    if (d.visitStatus === 'skipped') onSite -= service[i]
    else if (d.arrivedAt !== null && d.departedAt !== null) onSite += d.departedAt - d.arrivedAt - service[i]
    const left = part.destinations[i - 1]?.departedAt ?? null
    if (left !== null && d.arrivedAt !== null) travel += Math.max(0, d.arrivedAt - left) - (arrivals[i] - departures[i - 1])
  })
  return { part, travel, onSite }
}

/** The part driven so far. Nothing is served at a skipped stop, and only done stops deliver. */
function actualTotals(route: Route): Totals {
  const { part, travel, onSite } = drivenPart(route)
  const totals = totalsOfPart(part, (d) => d.visitStatus === 'done')
  return { ...totals, travelMin: totals.travelMin + travel, serviceMin: totals.serviceMin + onSite, durationMin: totals.durationMin + travel + onSite }
}

/** The time of the part driven so far as planned and as it went. */
export function drivenTime(route: Route): { plannedMin: number; actualMin: number } {
  const { part, travel, onSite } = drivenPart(route)
  const plannedMin = scheduleOf(part).durationMin
  return { plannedMin, actualMin: plannedMin + travel + onSite }
}

const cache = new WeakMap<Route, PlanAndActual>()

export function metricsOf(route: Route): PlanAndActual {
  let metrics = cache.get(route)
  if (!metrics) {
    cache.set(route, (metrics = { planned: totalsOfPart(route), actual: actualTotals(route) }))
  }
  return metrics
}

export function sumMetrics(routes: Route[]): PlanAndActual {
  const zero = (): Totals => ({ destinations: 0, distanceKm: 0, travelMin: 0, serviceMin: 0, waitMin: 0, breakMin: 0, durationMin: 0, orders: 0, pieces: 0, weight: 0, cube: 0, revenue: 0, cost: 0 })
  const sum: PlanAndActual = { planned: zero(), actual: zero() }
  for (const route of routes) {
    const one = metricsOf(route)
    for (const side of ['planned', 'actual'] as const) {
      for (const key of Object.keys(sum[side]) as (keyof Totals)[]) sum[side][key] += one[side][key]
    }
  }
  return sum
}

type Unit = 'km' | 'mi'

export interface MetricRow {
  key: string
  label: string
  value: (t: Totals, unit: Unit) => number
  format?: (value: number, unit: Unit) => string
}

/** Decimals matter on one route and only take room on a thousand. */
const short = (n: number, digits: number) => n.toLocaleString('en-US', { maximumFractionDigits: n >= 1000 ? 0 : digits })
const count = (n: number) => short(n, 2)
const money = (n: number) => `$${short(n, 0)}`
const hours = (minutes: number) => `${short(minutes / 60, 1)} h`
const distance = (value: number, unit: Unit) => `${short(value, 1)} ${unit}`
const inUnit = (km: number, unit: Unit) => (unit === 'mi' ? km / 1.609344 : km)
const per = (a: number, b: number) => (b ? a / b : 0)

export const METRIC_SECTIONS: { title: string; rows: MetricRow[] }[] = [
  {
    title: 'Overview',
    rows: [
      { key: 'destinations', label: 'Destinations Count', value: (t) => t.destinations },
      { key: 'distance', label: 'Distance', value: (t, u) => inUnit(t.distanceKm, u), format: distance },
      { key: 'manHours', label: 'Total Man-Hours', value: (t) => t.durationMin, format: hours },
    ],
  },
  {
    title: 'Duration',
    rows: [
      { key: 'travel', label: 'Travel', value: (t) => t.travelMin, format: hours },
      { key: 'service', label: 'Service', value: (t) => t.serviceMin, format: hours },
      { key: 'wait', label: 'Wait', value: (t) => t.waitMin, format: hours },
      { key: 'break', label: 'Break', value: (t) => t.breakMin, format: hours },
      { key: 'total', label: 'Total', value: (t) => t.durationMin, format: hours },
    ],
  },
  {
    title: 'Dimensional & Financial',
    rows: [
      { key: 'orders', label: 'Orders', value: (t) => t.orders },
      { key: 'pieces', label: 'Pieces', value: (t) => t.pieces },
      { key: 'weight', label: 'Weight', value: (t) => t.weight },
      { key: 'cube', label: 'Cube', value: (t) => t.cube },
      { key: 'revenue', label: 'Revenue', value: (t) => t.revenue, format: money },
      { key: 'cost', label: 'Cost', value: (t) => t.cost, format: money },
    ],
  },
  {
    title: 'Density',
    rows: [
      { key: 'perDistance', label: 'Destinations / Distance', value: (t, u) => per(t.destinations, inUnit(t.distanceKm, u)), format: (n) => n.toFixed(2) },
      { key: 'perHour', label: 'Destinations / Hour', value: (t) => per(t.destinations, t.durationMin / 60), format: (n) => n.toFixed(2) },
    ],
  },
]

/** Which rows are shown and in what order. */
export interface MetricLayout {
  hidden: string[]
  /** Section titles and row keys in the chosen order; what is not listed keeps its place after them. */
  order: string[]
}

/** The sections and their rows in the chosen order. */
export function arrangeSections<T extends { title: string; rows: { key: string }[] }>(sections: T[], order: string[]): T[] {
  const at = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length)
  return sections.map((s) => ({ ...s, rows: [...s.rows].sort((a, b) => at(a.key) - at(b.key)) })).sort((a, b) => at(a.title) - at(b.title))
}

export const arrangeMetrics = (order: string[]) => arrangeSections(METRIC_SECTIONS, order)

export const formatMetric = (row: MetricRow, totals: Totals, unit: Unit) => (row.format ?? count)(row.value(totals, unit), unit)
