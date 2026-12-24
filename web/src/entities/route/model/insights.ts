// Business insights: what the routes of some days came to, counted over time frames and over the facilities,
// users and vehicles that drove them. Every figure is counted here from the routes themselves.
import { isReported, scheduleOf } from './math'
import { drivenTime, metricsOf } from './metrics'
import { healthOf, levelOf } from './operations'
import type { Destination, Route, Vehicle } from './types'

export const PERIODS = { day: 'Day', week: 'Week', month: 'Month', year: 'Year' } as const
export type Period = keyof typeof PERIODS

const DAY = 86_400_000
const pad = (n: number) => String(n).padStart(2, '0')
const utc = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
const iso = (date: Date) => date.toISOString().slice(0, 10)

/** The time frame a day belongs to, written so that the frames sort in time: a week runs from Monday to Sunday. */
export function periodOf(date: string, by: Period): string {
  if (by === 'day') return date
  if (by === 'year') return date.slice(0, 4)
  if (by === 'month') return date.slice(0, 7)
  const day = utc(date)
  const monday = new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY)
  return `${iso(monday)} – ${iso(new Date(monday.getTime() + 6 * DAY))}`
}

export const PRESETS = { today: 'Today', yesterday: 'Yesterday', week: 'Trailing Week', month: 'Trailing Month', year: 'Trailing Year' } as const
export type Preset = keyof typeof PRESETS

/** The same date some months before, or the last day of that month when it has no such date. */
function monthsBefore(date: string, months: number): string {
  const day = utc(date)
  const target = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() - months, 1))
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  return `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-${pad(Math.min(day.getUTCDate(), last))}`
}

/** The days of a preset: a trailing range reaches back as far as it says and ends today. */
export function rangeOf(preset: Preset, today: string): { from: string; to: string } {
  if (preset === 'today') return { from: today, to: today }
  if (preset === 'yesterday') {
    const yesterday = iso(new Date(utc(today).getTime() - DAY))
    return { from: yesterday, to: yesterday }
  }
  if (preset === 'week') return { from: iso(new Date(utc(today).getTime() - 7 * DAY)), to: today }
  return { from: monthsBefore(today, preset === 'month' ? 1 : 12), to: today }
}

/** How the routes of a group came to be: counted once, so that groups can be added up and compared. */
export interface Figures {
  routes: number
  destinations: number
  completed: number
  pending: number
  skipped: number
  failed: number
  orders: number
  cube: number
  weight: number
  pieces: number
  cost: number
  revenue: number
  /** Of the stops that are done. */
  revenueDone: number
  costDone: number
  onTime: number
  early: number
  late: number
  /** Minutes by which the late and early arrivals missed their windows, and the widths of those windows. */
  drift: number
  driftWindow: number
  inSequence: number
  visited: number
  /** The time of the part driven so far as planned and as it went. */
  drivenPlanned: number
  drivenActual: number
  /** Of the stops with both times reported: the planned service and the reported one. */
  servicePlanned: number
  serviceReported: number
  serviceStops: number
  plannedMin: number
  plannedTravel: number
  plannedService: number
  plannedWait: number
  km: number
  actualMin: number
  actualTravel: number
  /** Planned load and capacity of the vehicles, over the routes whose vehicle has a capacity for it. */
  cubeUsed: number
  cubeCapacity: number
  weightUsed: number
  weightCapacity: number
  piecesUsed: number
  piecesCapacity: number
  notes: number
  signatures: number
  photos: number
}

const zero = (): Figures => ({
  routes: 0, destinations: 0, completed: 0, pending: 0, skipped: 0, failed: 0, orders: 0, cube: 0, weight: 0, pieces: 0,
  cost: 0, revenue: 0, revenueDone: 0, costDone: 0, onTime: 0, early: 0, late: 0, drift: 0, driftWindow: 0, inSequence: 0, visited: 0,
  drivenPlanned: 0, drivenActual: 0, servicePlanned: 0, serviceReported: 0, serviceStops: 0,
  plannedMin: 0, plannedTravel: 0, plannedService: 0, plannedWait: 0, km: 0, actualMin: 0, actualTravel: 0,
  cubeUsed: 0, cubeCapacity: 0, weightUsed: 0, weightCapacity: 0, piecesUsed: 0, piecesCapacity: 0, notes: 0, signatures: 0, photos: 0,
})

export type Arrival = 'on-time' | 'early' | 'late'

/** How an arrival met the time windows of its stop, and by how many minutes it missed the nearest one. */
export function arrivalOf(d: Destination): { state: Arrival; drift: number; window: number } | null {
  if (d.arrivedAt === null || d.timeWindows.length === 0) return null
  const at = d.arrivedAt
  let drift = Infinity
  let window = 0
  for (const w of d.timeWindows) {
    const gap = at < w.from ? w.from - at : at > w.to ? at - w.to : 0
    if (gap < drift) [drift, window] = [gap, w.to - w.from]
  }
  if (drift === 0) return { state: 'on-time', drift, window }
  return { state: at < Math.min(...d.timeWindows.map((w) => w.from)) ? 'early' : 'late', drift, window }
}

const CAPACITY = [['cube', 'cubeUsed', 'cubeCapacity'], ['weight', 'weightUsed', 'weightCapacity'], ['pieces', 'piecesUsed', 'piecesCapacity']] as const

export function figuresOf(routes: Route[], vehicles: Vehicle[] = []): Figures {
  const f = zero()
  for (const route of routes) {
    f.routes++
    const { planned, actual } = metricsOf(route)
    const { service } = scheduleOf(route)
    f.plannedMin += planned.durationMin
    f.plannedTravel += planned.travelMin
    f.plannedService += planned.serviceMin
    f.plannedWait += planned.waitMin
    f.km += planned.distanceKm
    f.actualMin += actual.durationMin
    f.actualTravel += actual.travelMin
    const driven = drivenTime(route)
    f.drivenPlanned += driven.plannedMin
    f.drivenActual += driven.actualMin
    const vehicle = vehicles.find((v) => v.name === route.vehicle)
    for (const [kind, used, capacity] of CAPACITY) {
      if (vehicle && vehicle[kind] > 0) {
        f[used] += planned[kind]
        f[capacity] += vehicle[kind]
      }
    }
    route.destinations.forEach((d, i) => {
      if (d.isDepot) return
      f.destinations++
      if (d.visitStatus === 'done') {
        f.completed++
        f.revenueDone += d.revenue
        f.costDone += d.cost
      } else f[d.visitStatus]++
      if (d.orderNo) f.orders++
      f.cube += d.cube
      f.weight += d.weight
      f.pieces += d.pieces
      f.cost += d.cost
      f.revenue += d.revenue
      f.notes += d.notes.length
      for (const proof of d.proofs) if (proof.kind === 'signature') f.signatures++
      else f.photos++
      if (isReported(d)) {
        f.visited++
        if (!d.outOfSequence) f.inSequence++
      }
      const arrival = arrivalOf(d)
      if (arrival) {
        if (arrival.state === 'on-time') f.onTime++
        else {
          f[arrival.state === 'early' ? 'early' : 'late']++
          f.drift += arrival.drift
          f.driftWindow += arrival.window
        }
      }
      if (d.arrivedAt !== null && d.departedAt !== null) {
        f.serviceStops++
        f.servicePlanned += service[i]
        f.serviceReported += d.departedAt - d.arrivedAt
      }
    })
  }
  return f
}

export type Tone = 'good' | 'warn' | 'bad'

/** How far the actual is from the plan: under 10% is fine, up to 20% is a warning, beyond it is bad; above or below alike. */
export const deviationTone = (percent: number): Tone => (Math.abs(percent) < 10 ? 'good' : Math.abs(percent) <= 20 ? 'warn' : 'bad')

export interface Column {
  key: string
  /** Unique, so that it names the column in a list of all of them. */
  label: string
  /** What the figure is, shown when the pointer rests on its name. */
  hint: string
  value: (f: Figures) => number | null
  format: (value: number) => string
  tone?: (value: number) => Tone
}

const ratio = (a: number, b: number) => (b ? (a * 100) / b : null)
const deviation = (actual: number, planned: number) => (planned ? ((actual - planned) * 100) / planned : null)
const per = (a: number, b: number) => (b ? a / b : null)
const grouped = (n: number, digits: number) => n.toLocaleString('en-US', { maximumFractionDigits: digits })
const count = (n: number) => grouped(n, 2)
const percent = (n: number) => `${Math.round(n)}%`
const signed = (n: number) => `${n > 0 ? '+' : ''}${Math.round(n)}%`
const money = (n: number) => `${n < 0 ? '-' : ''}$${grouped(Math.abs(n), 2)}`
const hours = (minutes: number) => `${grouped(minutes / 60, 1)} h`
const minutesText = (n: number) => `${grouped(n, 1)} min`
const km = (n: number) => `${grouped(n, 1)} km`

const col = (
  key: string,
  label: string,
  hint: string,
  value: Column['value'],
  format: Column['format'] = count,
  tone?: Column['tone'],
): Column => ({ key, label, hint, value, format, tone })

function utilization(kind: 'Cube' | 'Weight' | 'Pieces', used: keyof Figures, capacity: keyof Figures): Column[] {
  return [
    col(`${used}`, `${kind} – Planned`, `The ${kind.toLowerCase()} of the stops of the routes that have a vehicle with a capacity for it.`, (f) => f[used]),
    col(`${capacity}`, `${kind} – Available Capacity`, `The ${kind.toLowerCase()} the vehicles of those routes carry.`, (f) => f[capacity]),
    col(`${kind.toLowerCase()}Utilization`, `${kind} – Utilization (%)`, 'What is planned, as a percentage of what the vehicles carry.', (f) => ratio(f[used], f[capacity]), percent),
  ]
}

export const INSIGHT_SECTIONS: { title: string; rows: Column[] }[] = [
  {
    title: 'Totals',
    rows: [
      col('routes', 'Routes', 'The routes of the time frame.', (f) => f.routes),
      col('destinations', 'Destinations – Total', 'The stops, the start not counted.', (f) => f.destinations),
      col('completed', 'Destinations – Completed', 'The stops that are done.', (f) => f.completed),
      col('pending', 'Destinations – Pending', 'The stops with no outcome yet.', (f) => f.pending),
      col('skipped', 'Destinations – Skipped', 'The stops that were skipped.', (f) => f.skipped),
      col('failed', 'Destinations – Failed', 'The stops of a failed visit.', (f) => f.failed),
      col('completedPct', 'Destinations – Completed (%)', 'Completed, as a percentage of all the stops.', (f) => ratio(f.completed, f.destinations), percent),
      col('pendingPct', 'Destinations – Pending (%)', 'Pending, as a percentage of all the stops.', (f) => ratio(f.pending, f.destinations), percent),
      col('skippedPct', 'Destinations – Skipped (%)', 'Skipped, as a percentage of all the stops.', (f) => ratio(f.skipped, f.destinations), percent),
      col('failedPct', 'Destinations – Failed (%)', 'Failed, as a percentage of all the stops.', (f) => ratio(f.failed, f.destinations), percent),
      col('orders', 'Orders', 'The stops that carry an order number.', (f) => f.orders),
      col('cube', 'Cube', 'The cube of all the stops.', (f) => f.cube),
      col('weight', 'Weight', 'The weight of all the stops.', (f) => f.weight),
      col('pieces', 'Pieces', 'The pieces of all the stops.', (f) => f.pieces),
      col('cost', 'Costs – Total', 'The cost of all the stops.', (f) => f.cost, money),
      col('costPerStop', 'Costs – Avg. per Destination', 'The cost of all the stops divided by their number.', (f) => per(f.cost, f.destinations), money),
      col('costPerHour', 'Costs – Avg. per Hour', 'The cost of all the stops divided by the planned hours of the routes.', (f) => per(f.cost, f.plannedMin / 60), money),
      col('revenue', 'Revenue – Total', 'The revenue of all the stops.', (f) => f.revenue, money),
      col('revenueDone', 'Revenue – Completed', 'The revenue of the stops that are done.', (f) => f.revenueDone, money),
      col('revenueDonePct', 'Revenue – Completed (%)', 'The revenue of the done stops, as a percentage of the revenue of all.', (f) => ratio(f.revenueDone, f.revenue), percent),
      col('profit', 'P&L', 'The revenue of the done stops less their cost.', (f) => f.revenueDone - f.costDone, money),
    ],
  },
  {
    title: 'Arrivals',
    rows: [
      col('onTime', 'Arrivals – On Time', 'The arrivals inside a time window.', (f) => f.onTime),
      col('early', 'Arrivals – Early', 'The arrivals before the first time window.', (f) => f.early),
      col('late', 'Arrivals – Late', 'The arrivals after a time window, not inside another one.', (f) => f.late),
    ],
  },
  {
    title: 'Performance (Actual vs Planned)',
    rows: [
      col('timeDeviation', 'Total Time (%)', 'How much longer (+) or shorter (-) than planned the driven part of the routes took.', (f) => deviation(f.drivenActual, f.drivenPlanned), signed, deviationTone),
      col('serviceDeviation', 'Reported Service Time (%)', 'How much longer (+) or shorter (-) than planned the time at the stops was, by the reported times.', (f) => deviation(f.serviceReported, f.servicePlanned), signed, deviationTone),
      col('windowSuccess', 'Time Window Success (%)', 'The arrivals inside a time window, as a percentage of those with a window.', (f) => ratio(f.onTime, f.onTime + f.early + f.late), percent),
      col('windowMissed', 'Missed Time Window (%)', 'The arrivals outside every time window, as a percentage of those with a window.', (f) => ratio(f.early + f.late, f.onTime + f.early + f.late), percent),
      col('driftAverage', 'Average Time Window Drift', 'How many minutes an arrival outside its window missed it by, on average.', (f) => per(f.drift, f.early + f.late), minutesText),
      col('driftPercent', 'Time Window Drift (%)', 'The minutes missed, as a percentage of the width of the windows.', (f) => ratio(f.drift, f.driftWindow), percent),
      col('sequence', 'Continuous Sequence Adherence (%)', 'The stops visited in their place, as a percentage of those visited.', (f) => ratio(f.inSequence, f.visited), percent),
    ],
  },
  {
    title: 'Utilization',
    rows: [...utilization('Cube', 'cubeUsed', 'cubeCapacity'), ...utilization('Weight', 'weightUsed', 'weightCapacity'), ...utilization('Pieces', 'piecesUsed', 'piecesCapacity')],
  },
  {
    title: 'Projected Time',
    rows: [
      col('plannedMin', 'Projected Time – Total', 'The planned duration of the routes.', (f) => f.plannedMin, hours),
      col('plannedTravel', 'Projected Time – Travel', 'The planned time on the road.', (f) => f.plannedTravel, hours),
    ],
  },
  {
    title: 'Service Time',
    rows: [
      col('plannedService', 'Service Time – Total', 'The planned time at the stops.', (f) => f.plannedService, hours),
      col('serviceAverage', 'Service Time – Average', 'The planned time at a stop, on average.', (f) => per(f.plannedService, f.destinations), minutesText),
    ],
  },
  {
    title: 'Wait Time',
    rows: [
      col('plannedWait', 'Wait Time – Total', 'The planned waiting for time windows to open.', (f) => f.plannedWait, hours),
      col('waitAverage', 'Wait Time – Average', 'The planned waiting at a stop, on average.', (f) => per(f.plannedWait, f.destinations), minutesText),
    ],
  },
  { title: 'Projected Distance', rows: [col('km', 'Projected Distance', 'The planned distance, in kilometres.', (f) => f.km, km)] },
  {
    title: 'Actual Time',
    rows: [
      col('actualMin', 'Actual Time – Total', 'The duration of the driven part, by the reported times.', (f) => f.actualMin, hours),
      col('actualTravel', 'Actual Time – Travel', 'The time on the road of the driven part, by the reported times.', (f) => f.actualTravel, hours),
      col('serviceReported', 'Actual Time – Service Reported', 'The time at the stops that have both times reported.', (f) => f.serviceReported, hours),
      col('serviceReportedAverage', 'Actual Time – Service Reported Avg.', 'The reported time at a stop, on average.', (f) => per(f.serviceReported, f.serviceStops), minutesText),
    ],
  },
  {
    title: 'Compliance',
    rows: [
      col('notes', 'Compliance – Notes', 'The notes on the stops.', (f) => f.notes),
      col('signatures', 'Compliance – Signatures', 'The signatures taken at the stops.', (f) => f.signatures),
      col('photos', 'Compliance – Images', 'The photos taken at the stops.', (f) => f.photos),
    ],
  },
]

export const INSIGHT_COLUMNS: Column[] = INSIGHT_SECTIONS.flatMap((s) => s.rows)

export const CATEGORIES = { summary: 'Summary', facilities: 'Facilities', users: 'Users', vehicles: 'Vehicles', routes: 'Routes' } as const
export type Category = keyof typeof CATEGORIES

/** The columns that name the row, before the figures. */
export const ENTITY_COLUMNS: Record<Category, string[]> = {
  summary: ['Time Frame'],
  facilities: ['Facility', 'Time Frame'],
  users: ['User', 'Time Frame'],
  vehicles: ['Vehicle', 'Time Frame'],
  routes: ['Route', 'Scheduled For', 'User', 'Vehicle', 'Facility'],
}

export interface Row {
  key: string
  /** One text for each of the entity columns. */
  cells: string[]
  routes: Route[]
  figures: Figures
}

function cellsOf(route: Route, category: Category, by: Period): string[] {
  const frame = periodOf(route.date, by)
  switch (category) {
    case 'summary': return [frame]
    case 'facilities': return [route.facility ?? 'No facility', frame]
    case 'users': return [route.driver ?? 'Unassigned', frame]
    case 'vehicles': return [route.vehicle ?? 'No vehicle', frame]
    case 'routes': return [route.name, route.date, route.driver ?? 'Unassigned', route.vehicle ?? 'No vehicle', route.facility ?? 'No facility']
  }
}

/** One row for each group of routes: of a facility, user or vehicle in a time frame, or one route alone. */
export function rowsOf(routes: Route[], category: Category, by: Period, vehicles: Vehicle[]): Row[] {
  const groups = new Map<string, { cells: string[]; routes: Route[] }>()
  for (const route of routes) {
    const cells = cellsOf(route, category, by)
    const key = category === 'routes' ? route.id : cells.join('\u0000')
    const group = groups.get(key) ?? groups.set(key, { cells, routes: [] }).get(key)!
    group.routes.push(route)
  }
  const order = (cells: string[]) => (category === 'routes' ? [cells[1], cells[0]] : cells).join('\u0000')
  const named = (a: Route, b: Route) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, undefined, { numeric: true })
  return [...groups]
    .map(([key, g]) => ({ key, ...g, routes: g.routes.sort(named), figures: figuresOf(g.routes, vehicles) }))
    .sort((a, b) => order(a.cells).localeCompare(order(b.cells), undefined, { numeric: true }))
}

export const SLA_CATEGORIES = ['Healthy', 'At Risk', 'Critical', 'Not Started'] as const
export type Sla = (typeof SLA_CATEGORIES)[number]

/** A route not started has not begun; one started is as healthy as its score says, and healthy while nothing is due. */
export function slaOf(route: Route, today: string, nowMinutes: number): Sla {
  if (route.status === 'planned') return 'Not Started'
  const level = levelOf(healthOf([route], today, nowMinutes).score)
  return level === 'critical' ? 'Critical' : level === 'at-risk' ? 'At Risk' : 'Healthy'
}

export interface InsightFilters {
  facility: string
  user: string
  crew: string
  vehicle: string
  sla: string
  /** Part of the name of a route, or its id. */
  route: string
}
export const NO_FILTERS: InsightFilters = { facility: '', user: '', crew: '', vehicle: '', sla: '', route: '' }

/** The routes of the days that pass every filter that is set. */
export function insightRoutes(routes: Route[], from: string, to: string, f: InsightFilters, today: string, nowMinutes: number): Route[] {
  const needle = f.route.trim().toLowerCase()
  return routes.filter(
    (r) =>
      r.date >= from &&
      r.date <= to &&
      (!f.facility || r.facility === f.facility) &&
      (!f.user || r.driver === f.user) &&
      (!f.crew || r.crew === f.crew) &&
      (!f.vehicle || r.vehicle === f.vehicle) &&
      (!needle || r.name.toLowerCase().includes(needle) || r.id.toLowerCase() === needle) &&
      (!f.sla || slaOf(r, today, nowMinutes) === f.sla),
  )
}

/** The rows ordered by a column, the rows with nothing to show last whichever way it goes. */
export function sortRows(rows: Row[], column: Column | null, descending: boolean): Row[] {
  if (!column) return rows
  const of = (r: Row) => column.value(r.figures)
  return [...rows].sort((a, b) => {
    const x = of(a)
    const y = of(b)
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
    return descending ? y - x : x - y
  })
}
