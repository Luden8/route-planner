import { UNASSIGNED, exceptionOf, scheduleOf, type Route, type RouteStatus } from '@/entities/route'
import { addDays, fromISODate, toISODate } from '@/shared/lib'

export type ViewMode = 'all' | 'recent' | 'dispatch' | 'exceptions'
export const VIEW_MODES: Record<ViewMode, string> = {
  all: 'All',
  recent: 'Recently Created',
  dispatch: 'Dispatch Mode',
  exceptions: 'Exception Management',
}

export const DATE_PRESETS = {
  all: 'All time',
  yesterday: 'Yesterday',
  today: 'Today',
  tomorrow: 'Tomorrow',
  thisWeek: 'This Week',
  nextWeek: 'Next Week',
  next7: 'Next 7 Days',
  nextMonth: 'Next Month',
  thisMonth: 'This Month',
  lastWeek: 'Last Week',
  lastMonth: 'Last Month',
  last7: 'Last 7 Days',
  last30: 'Last 30 Days',
  thisYear: 'This Year',
} as const
export type DatePreset = keyof typeof DATE_PRESETS | 'custom'

export interface DateRange {
  from: string
  to: string
}

export function presetRange(preset: DatePreset, today: string): DateRange | null {
  const d = fromISODate(today)
  const y = d.getFullYear()
  const m = d.getMonth()
  const month = (offset: number) => ({
    from: toISODate(new Date(y, m + offset, 1)),
    to: toISODate(new Date(y, m + offset + 1, 0)),
  })
  // Weeks start on Monday.
  const monday = addDays(today, -((d.getDay() + 6) % 7))
  switch (preset) {
    case 'yesterday':
      return { from: addDays(today, -1), to: addDays(today, -1) }
    case 'today':
      return { from: today, to: today }
    case 'tomorrow':
      return { from: addDays(today, 1), to: addDays(today, 1) }
    case 'thisWeek':
      return { from: monday, to: addDays(monday, 6) }
    case 'lastMonth':
      return month(-1)
    case 'nextWeek':
      return { from: addDays(monday, 7), to: addDays(monday, 13) }
    case 'next7':
      return { from: today, to: addDays(today, 6) }
    case 'nextMonth':
      return month(1)
    case 'thisMonth':
      return month(0)
    case 'lastWeek':
      return { from: addDays(monday, -7), to: addDays(monday, -1) }
    case 'last7':
      return { from: addDays(today, -6), to: today }
    case 'last30':
      return { from: addDays(today, -29), to: today }
    case 'thisYear':
      return { from: `${y}-01-01`, to: `${y}-12-31` }
    default:
      return null
  }
}

export const DATE_FIELDS = { start: 'Start Date', created: 'Created Date', dispatched: 'Dispatched Date' } as const
export type DateField = keyof typeof DATE_FIELDS

const dateOf: Record<DateField, (r: Route) => string | null> = {
  start: (r) => r.date,
  // The server's time carries a zone; the day is the one on the dispatcher's clock, like "Today".
  created: (r) => toISODate(new Date(r.createdAt)),
  dispatched: (r) => r.dispatchedAt,
}

/** Inclusive bounds; null means no bound. */
export interface Bounds {
  min: number | null
  max: number | null
}

export interface Filters {
  status: RouteStatus[]
  driver: string[]
  vehicle: string[]
  facility: string[]
  contract: string[]
  /** Planned duration. */
  hours: Bounds
  /** Planned distance. */
  km: Bounds
}
const ANY: Bounds = { min: null, max: null }
export const EMPTY_FILTERS: Filters = { status: [], driver: [], vehicle: [], facility: [], contract: [], hours: ANY, km: ANY }

const isSet = (b: Bounds) => b.min !== null || b.max !== null
const within = (value: number, b: Bounds) => (b.min === null || value >= b.min) && (b.max === null || value <= b.max)

export const countFilters = (f: Filters) =>
  f.status.length + f.driver.length + f.vehicle.length + f.facility.length + f.contract.length + Number(isSet(f.hours)) + Number(isSet(f.km))
export function filterRoutes(
  routes: Route[],
  opts: { search: string; filters: Filters; range: DateRange | null; dateField?: DateField; mode: ViewMode; today: string },
): Route[] {
  const needle = opts.search.trim().toLowerCase()
  const { status, driver, vehicle, facility, contract, hours, km } = opts.filters
  const date = dateOf[opts.dateField ?? 'start']
  const oneOf = (chosen: string[], value: string | null) => !chosen.length || chosen.includes(value ?? UNASSIGNED)
  return routes.filter((r) => {
    if (opts.range) {
      const day = date(r)
      if (!day || day < opts.range.from || day > opts.range.to) return false
    }
    if (opts.mode === 'exceptions' && !exceptionOf(r, opts.today)) return false
    if (status.length && !status.includes(r.status)) return false
    if (!oneOf(driver, r.driver) || !oneOf(vehicle, r.vehicle) || !oneOf(facility, r.facility) || !oneOf(contract, r.contract)) return false
    if (isSet(hours) && !within(scheduleOf(r).durationMin / 60, hours)) return false
    if (isSet(km) && !within(scheduleOf(r).distanceKm, km)) return false
    if (!needle) return true
    return [r.name, r.driver, r.vehicle].some((v) => v?.toLowerCase().includes(needle))
  })
}
