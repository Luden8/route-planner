// What may be done to a route. The UI asks here for the reason to show,
// the store applies changes only through these functions, and the server has to repeat them.
import { isReported } from './math'
import { MAX_WINDOWS, MAX_WINDOW_DAYS, type CustomField, type Destination, type Route, type RouteStatus, type TimeWindow, type VisitStatus } from './types'

export const LOCKED = 'Route is locked'
export const REPORTED_STOP = 'Destinations with a visit status cannot be removed'

/** Status, lock and dispatch have their own actions below. */
export type RouteEdit = Partial<Omit<Route, 'id' | 'createdAt' | 'status' | 'locked' | 'dispatchedAt'>>

/** What a lock leaves open: who the route is for and where it belongs. */
const OPEN_WHEN_LOCKED = ['facility', 'contract', 'customer']

/** Why the whole edit is rejected, or null when it may be applied. */
export function editBlocker(route: Route, patch: RouteEdit = {}): string | null {
  const fields = Object.keys(patch)
  if (route.locked && !(fields.length && fields.every((f) => OPEN_WHEN_LOCKED.includes(f)))) return LOCKED
  if (route.dispatchedAt) {
    if ('driver' in patch && !patch.driver) return 'A dispatched route needs a user'
    if ('vehicle' in patch && !patch.vehicle) return 'A dispatched route needs a vehicle'
  }
  const { settings } = patch
  if (settings?.flexibleStart && (settings.startEarliest < 0 || settings.startLatest > 1439 || settings.startEarliest > settings.startLatest)) {
    return 'The earliest start must not be later than the latest'
  }
  if (patch.destinations) {
    const kept = new Set(patch.destinations.map((d) => d.id))
    if (route.destinations.some((d) => isReported(d) && !kept.has(d.id))) {
      return REPORTED_STOP
    }
  }
  return null
}

export function applyEdit(route: Route, patch: RouteEdit): Route {
  if (editBlocker(route, patch)) return route
  const next = { ...route, ...patch }
  if (patch.custom) next.custom = mergeFields(route.custom, patch.custom)
  return next
}

export function dispatchBlocker(route: Route): string | null {
  if (route.dispatchedAt) return 'Already dispatched'
  if (!route.driver) return 'Assign a user first'
  if (!route.vehicle) return 'Assign a vehicle first'
  return null
}

/** Dispatching neither needs nor changes the lock. */
export function dispatchRoute(route: Route, today: string): Route {
  return dispatchBlocker(route) ? route : { ...route, dispatchedAt: today }
}

export function cancelDispatch(route: Route): Route {
  return route.dispatchedAt ? { ...route, dispatchedAt: null } : route
}

/** Whether changing to this status would erase visit reports, which needs a confirmation. */
export function erasesVisits(route: Route, status: RouteStatus): boolean {
  return status === 'planned' && route.destinations.some(isReported)
}

/** Allowed on a locked route. Completed marks pending stops done, Planned clears every report. */
export function applyStatus(route: Route, status: RouteStatus): Route {
  if (status === 'started' || status === 'paused') return { ...route, status }
  const next = (d: Destination): VisitStatus => (status === 'planned' || d.isDepot ? 'pending' : isReported(d) ? d.visitStatus : 'done')
  return {
    ...route,
    status,
    destinations: route.destinations.map((d) => {
      const visitStatus = next(d)
      return visitStatus === 'pending' ? { ...d, visitStatus, arrivedAt: null, departedAt: null } : { ...d, visitStatus }
    }),
  }
}

/**
 * Allowed on a locked route: visits are reported while it is driven. The first report starts a
 * planned route, and a completed route with a pending stop is started again.
 */
export function applyVisitStatus(route: Route, stopId: number, visitStatus: VisitStatus, times: Partial<Pick<Destination, 'arrivedAt' | 'departedAt'>> = {}): Route {
  if (!route.destinations.some((d) => d.id === stopId && !d.isDepot)) return route
  const starts = visitStatus !== 'pending' && route.status === 'planned'
  const reopens = visitStatus === 'pending' && route.status === 'completed'
  return {
    ...route,
    status: starts || reopens ? 'started' : route.status,
    destinations: route.destinations.map((d) =>
      d.id !== stopId ? d : visitStatus === 'pending' ? { ...d, visitStatus, arrivedAt: null, departedAt: null } : { ...d, ...times, visitStatus },
    ),
  }
}

/** Why these time windows cannot be saved, or null. */
export function windowsBlocker(windows: TimeWindow[]): string | null {
  if (windows.length > MAX_WINDOWS) return 'At most two time windows'
  let end = -1
  for (const w of windows) {
    if (w.from < 0 || w.to > MAX_WINDOW_DAYS * 24 * 60 - 1) return 'A time window lies within 7 days from the route date'
    if (w.to <= w.from) return 'A time window must end after it starts'
    if (w.from <= end) return 'Time windows must follow each other without overlapping'
    end = w.to
  }
  return null
}

const HAS_VISITS = 'Some destinations already have a visit status'

export function reverseBlocker(route: Route): string | null {
  if (route.locked) return LOCKED
  return route.destinations.some(isReported) ? HAS_VISITS : null
}

/** Why the whole route, the start with it, cannot be turned around. A round trip only turns its stops. */
export function reverseEntireBlocker(route: Route): string | null {
  const blocked = reverseBlocker(route)
  if (blocked || route.settings.roundTrip) return blocked
  if (route.settings.lockLast) return 'The last destination is locked: unlock it to turn the whole route around'
  const last = route.destinations.at(-1)
  return last && last.timeWindows.length > 0 ? 'A destination with time windows cannot be the start' : null
}

/** Whether this stop may become the start. */
export function makeStartBlocker(route: Route, stop: Destination): string | null {
  if (stop.isDepot) return 'Already the start'
  if (stop.timeWindows.length > 0) return 'A destination with time windows cannot be the start'
  return reverseBlocker(route)
}

/** Why this stop cannot be put somewhere else on the map. */
export function relocateBlocker(route: Route, stop: Destination): string | null {
  if (route.locked) return LOCKED
  return isReported(stop) ? 'A reported destination cannot be relocated' : null
}

/** Why these routes cannot be merged, or null. */
export function mergeBlocker(routes: Route[]): string | null {
  if (routes.length < 2) return 'Choose at least two routes'
  return routes.some((r) => r.locked) ? LOCKED : null
}

/** Sets the named fields and keeps the others; an empty value removes one. */
export function mergeFields(current: CustomField[], changes: CustomField[]): CustomField[] {
  const next = current.slice()
  for (const change of changes) {
    const name = change.name.trim()
    const value = change.value.trim()
    const at = next.findIndex((f) => f.name === name)
    if (!value) {
      if (at >= 0) next.splice(at, 1)
    } else if (at >= 0) next[at] = { name, value }
    else next.push({ name, value })
  }
  return next
}

/** Whether this stop may be removed or moved to another route. */
export function removeStopBlocker(route: Route, stop: Destination): string | null {
  if (route.locked) return LOCKED
  if (stop.isDepot) return 'The start cannot be removed'
  if (isReported(stop)) return REPORTED_STOP
  return stop.proofs.length ? 'Remove the photos and the signature of the destination first' : null
}
