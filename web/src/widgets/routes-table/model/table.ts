import { STATUS_LABELS, UNASSIGNED, lateCount, progressOf, scheduleOf, stopCount, visitCount, type Route, type RouteStatus } from '@/entities/route'
import { formatDate } from '@/shared/lib'

export type SortKey = 'name' | 'driver' | 'vehicle' | 'facility' | 'contract' | 'customer' | 'status' | 'progress' | 'start' | 'destinations' | 'distance' | 'duration' | 'failed' | 'skipped' | 'late'
export interface Sort {
  /** 'created' has no column: it backs the Recently Created view. */
  key: SortKey | 'created'
  dir: 1 | -1
}

const sortValue: Record<Sort['key'], (r: Route) => string | number> = {
  created: (r) => r.createdAt,
  name: (r) => r.name,
  driver: (r) => r.driver ?? '',
  vehicle: (r) => r.vehicle ?? '',
  status: (r) => STATUS_LABELS[r.status],
  progress: progressOf,
  start: (r) => `${r.date} ${String(r.startMinutes).padStart(4, '0')}`,
  destinations: stopCount,
  facility: (r) => r.facility ?? '',
  contract: (r) => r.contract ?? '',
  customer: (r) => r.customer ?? '',
  distance: (r) => scheduleOf(r).distanceKm,
  duration: (r) => scheduleOf(r).durationMin,
  failed: (r) => visitCount(r, 'failed'),
  skipped: (r) => visitCount(r, 'skipped'),
  late: lateCount,
}

export function sortRoutes(routes: Route[], sort: Sort): Route[] {
  const get = sortValue[sort.key]
  return routes.slice().sort((a, b) => {
    const x = get(a)
    const y = get(b)
    return x < y ? -sort.dir : x > y ? sort.dir : a.name.localeCompare(b.name)
  })
}

export type GroupBy = 'none' | 'date' | 'status' | 'driver' | 'vehicle'
export const GROUP_BY: Record<GroupBy, string> = {
  none: 'None',
  date: 'Start Date',
  status: 'Route Status',
  driver: 'User',
  vehicle: 'Vehicle',
}

export interface Group {
  key: string
  label: string
  routes: Route[]
}

export function groupRoutes(routes: Route[], by: GroupBy): Group[] {
  if (by === 'none') return [{ key: '', label: '', routes }]
  const keyOf = (r: Route) =>
    by === 'date'
      ? r.date
      : by === 'status'
        ? r.status
        : (by === 'driver' ? r.driver : r.vehicle) ?? UNASSIGNED
  const map = new Map<string, Route[]>()
  for (const r of routes) {
    const key = keyOf(r)
    const bucket = map.get(key)
    if (bucket) bucket.push(r)
    else map.set(key, [r])
  }
  return [...map.entries()]
    .sort(([a], [b]) => (by === 'date' ? b.localeCompare(a) : a.localeCompare(b)))
    .map(([key, items]) => ({
      key,
      label: by === 'date' ? formatDate(key) : by === 'status' ? STATUS_LABELS[key as RouteStatus] : key,
      routes: items,
    }))
}

export interface GroupTotals {
  stops: number
  /** Average progress, percent. */
  progress: number
  dispatched: number
  distanceKm: number
  durationMin: number
  failed: number
  skipped: number
  late: number
}

export function totalsOf(routes: Route[]): GroupTotals {
  let stops = 0
  let progress = 0
  let dispatched = 0
  let distanceKm = 0
  let durationMin = 0
  let failed = 0
  let skipped = 0
  let late = 0
  for (const r of routes) {
    failed += visitCount(r, 'failed')
    skipped += visitCount(r, 'skipped')
    late += lateCount(r)
    distanceKm += scheduleOf(r).distanceKm
    durationMin += scheduleOf(r).durationMin
    stops += stopCount(r)
    progress += progressOf(r)
    if (r.dispatchedAt) dispatched++
  }
  return { stops, progress: routes.length ? Math.round(progress / routes.length) : 0, dispatched, distanceKm, durationMin, failed, skipped, late }
}

export type TableItem =
  | { kind: 'group'; key: string; group: Group; totals: GroupTotals; collapsed: boolean }
  | { kind: 'row'; key: string; route: Route; number: number }
  | { kind: 'subtotal'; key: string; group: Group; totals: GroupTotals }

/** Groups and rows as one flat list, which is what the virtual scroller renders. */
export function flattenGroups(groups: Group[], collapsed: ReadonlySet<string>, grouped: boolean): TableItem[] {
  const items: TableItem[] = []
  let number = 0
  for (const group of groups) {
    const closed = grouped && collapsed.has(group.key)
    const totals = grouped ? totalsOf(group.routes) : null
    if (totals) items.push({ kind: 'group', key: `group:${group.key}`, group, totals, collapsed: closed })
    for (const route of group.routes) {
      number++
      if (!closed) items.push({ kind: 'row', key: route.id, route, number })
    }
    if (totals && !closed) items.push({ kind: 'subtotal', key: `subtotal:${group.key}`, group, totals })
  }
  return items
}
