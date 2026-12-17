// Schedule arithmetic, mirroring server/internal/domain/math.go. Distances come from the roads
// the server learnt for the route; the rest are straight lines with a road factor.
import type { BundleBy, Destination, Route } from './types'

const ROAD_FACTOR = 1.3
const AVERAGE_KMH = { driving: 40, bicycling: 15, walking: 5 }

type Point = Pick<Destination, 'lat' | 'lng'>

export function distanceKm(a: Point, b: Point): number {
  const rad = (deg: number) => (deg * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

export interface Schedule {
  // One item per destination. Times are minutes from midnight, the rest are durations in minutes.
  arrivals: number[]
  departures: number[]
  /** Until a time window opens. */
  waits: number[]
  service: number[]
  /** Arrives after the last time window has closed. */
  late: boolean[]
  /** Break taken after the service, before leaving. */
  breaks: number[]
  distanceKm: number
  travelMin: number
  serviceMin: number
  waitMin: number
  breakMin: number
  durationMin: number
}

const legKey = (from: number, to: number) => `${from}>${to}`

/**
 * How far it is from one destination of the route to another and how long that takes: by road
 * where the router knows it, otherwise estimated from the straight line. The router times cars
 * only, so the other travel modes keep their average speed.
 */
function wayOf(route: Route) {
  const { travelMode, travelSlowdown } = route.settings
  const known = new Map(route.roads?.map((leg) => [legKey(leg.from, leg.to), leg]))
  const slowdown = 1 + travelSlowdown / 100
  const pace = (60 / AVERAGE_KMH[travelMode]) * slowdown
  return (from: Destination, to: Destination) => {
    const leg = known.get(legKey(from.id, to.id))
    if (!leg) {
      const km = distanceKm(from, to) * ROAD_FACTOR
      return { km, min: km * pace }
    }
    return { km: leg.km, min: travelMode === 'driving' ? leg.min * slowdown : leg.km * pace }
  }
}

/** The destinations in the order they are driven to, back to the start on a round trip. */
export const pathOf = ({ destinations, settings }: Route) =>
  settings.roundTrip && destinations.length > 1 ? [...destinations, destinations[0]] : destinations

/** Whether the known roads belong to the current order of the stops, as they do once the server has answered. */
export function hasRoadsFor(route: Route): boolean {
  const path = pathOf(route)
  const driven = new Set(path.slice(1).map((d, i) => legKey(path[i].id, d.id)))
  return !!route.roads?.length && route.roads.every((leg) => driven.has(legKey(leg.from, leg.to)))
}

/** What groups a destination into a bundle; the depot, or a stop without it, never joins one. */
function bundleKey(by: BundleBy, d: Destination): string {
  if (d.isDepot) return ''
  if (by === 'address') return d.address.trim().replace(/\s+/g, ' ').toLowerCase()
  if (by === 'coordinates') return `${d.lat.toFixed(5)},${d.lng.toFixed(5)}`
  return ''
}

/** The bundle of each destination, numbered from 0: two or more of them with the same address or point. -1 for one in no bundle. */
export function bundleGroups(stops: Destination[], by: BundleBy): number[] {
  const keys = stops.map((d) => bundleKey(by, d))
  const size = new Map<string, number>()
  keys.forEach((k) => k && size.set(k, (size.get(k) ?? 0) + 1))
  const ids = new Map<string, number>()
  return keys.map((k) => {
    if (!k || (size.get(k) ?? 0) < 2) return -1
    if (!ids.has(k)) ids.set(k, ids.size)
    return ids.get(k)!
  })
}

export function buildSchedule(route: Route): Schedule {
  const stops = route.destinations
  const { serviceSlowdown, roundTrip, serviceOverrideSeconds, bundleBy, bundleFirstSeconds, bundleNextSeconds } = route.settings
  const groups = bundleGroups(stops, bundleBy)
  const opened = new Set<number>()
  const way = wayOf(route)
  const serviceFactor = 1 + serviceSlowdown / 100
  let clock = route.startMinutes
  let km = 0
  let travelMin = 0
  let serviceMin = 0
  let waitMin = 0
  const arrivals: number[] = []
  const departures: number[] = []
  const waits: number[] = []
  const services: number[] = []
  const late: boolean[] = []
  const breaks: number[] = []
  let breakMin = 0
  /** How often each break rule has acted. */
  const taken = route.breaks.map(() => 0)

  const drive = (from: Destination, to: Destination) => {
    const leg = way(from, to)
    km += leg.km
    travelMin += leg.min
    clock += leg.min
  }

  stops.forEach((stop, i) => {
    if (i > 0) drive(stops[i - 1], stop)
    const arrival = Math.round(clock)
    arrivals.push(arrival)
    // The first window that is still open when the driver gets there, if any.
    const open = stop.timeWindows.find((w) => arrival <= w.to)
    const wait = open ? Math.max(0, open.from - clock) : 0
    late.push(stop.timeWindows.length > 0 && !open)
    waits.push(wait)
    waitMin += wait
    clock += wait
    // The first destination of a bundle, in route order, is told from the ones after it.
    const later = groups[i] >= 0 && opened.has(groups[i])
    if (groups[i] >= 0) opened.add(groups[i])
    const bundled = later ? bundleNextSeconds : groups[i] >= 0 ? bundleFirstSeconds : 0
    const seconds = serviceOverrideSeconds > 0 && !stop.isDepot ? serviceOverrideSeconds : bundled > 0 ? bundled : stop.serviceSeconds
    const service = (seconds / 60) * serviceFactor
    clock += service
    services.push(service)
    // A rule acts at most once at a destination.
    const reached = { elapsed: clock - route.startMinutes, travel: travelMin, stop: i }
    let pause = 0
    route.breaks.forEach((b, n) => {
      if (taken[n] < b.repeats && reached[b.type] >= b.after * (taken[n] + 1)) {
        pause += b.minutes
        taken[n]++
      }
    })
    clock += pause
    breaks.push(pause)
    breakMin += pause
    if (i === 0) clock += route.settings.preTripMinutes
    departures.push(Math.round(clock))
    serviceMin += service
  })
  if (roundTrip && stops.length > 1) drive(stops[stops.length - 1], stops[0])

  return { arrivals, departures, waits, service: services, late, breaks, distanceKm: km, travelMin, serviceMin, waitMin, breakMin, durationMin: travelMin + serviceMin + waitMin + breakMin + route.settings.preTripMinutes + route.settings.postTripMinutes }
}

/** Whether the visit has an outcome. Such a stop keeps its place on the route. */
export const isReported = (d: Destination) => d.visitStatus !== 'pending'

/** Share of stops with an outcome, percent. */
export function progressOf(route: Route): number {
  const stops = route.destinations.filter((d) => !d.isDepot)
  if (stops.length === 0) return 0
  return Math.round((stops.filter(isReported).length / stops.length) * 100)
}

/** Index of the first stop that may still be reordered: everything up to the last reported stop is fixed. */
export function firstMovableIndex(destinations: Destination[]): number {
  let last = 0
  destinations.forEach((d, i) => {
    if (isReported(d)) last = i
  })
  return last + 1
}

/** Index after the last stop that may be reordered. */
export function movableEnd(destinations: Destination[], lockLast: boolean): number {
  return lockLast && destinations.length > 1 ? destinations.length - 1 : destinations.length
}

export function moveStop(destinations: Destination[], from: number, to: number, lockLast = false): Destination[] {
  const min = firstMovableIndex(destinations)
  const max = movableEnd(destinations, lockLast)
  if (from < min || to < min || from >= max || to >= max || from === to) {
    return destinations
  }
  const next = destinations.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

function pathLength(path: Point[], end: Point | null): number {
  let total = 0
  for (let i = 1; i < path.length; i++) total += distanceKm(path[i - 1], path[i])
  if (end) total += distanceKm(path[path.length - 1], end)
  return total
}

/** Nearest neighbour followed by 2-opt over the stops that are not fixed yet. */
export function optimizeOrder(destinations: Destination[], roundTrip: boolean, lockLast = false): Destination[] {
  const min = firstMovableIndex(destinations)
  const max = movableEnd(destinations, lockLast)
  const fixed = destinations.slice(0, min)
  const tail = destinations.slice(Math.max(min, max))
  const rest = destinations.slice(min, max)
  if (rest.length < 2) return destinations

  const anchor = fixed[fixed.length - 1]
  const end = tail[0] ?? (roundTrip ? destinations[0] : null)
  let path: Destination[] = [anchor]
  while (rest.length > 0) {
    const from = path[path.length - 1]
    let best = 0
    for (let i = 1; i < rest.length; i++) {
      if (distanceKm(from, rest[i]) < distanceKm(from, rest[best])) best = i
    }
    path.push(...rest.splice(best, 1))
  }

  let improved = true
  while (improved) {
    improved = false
    for (let i = 1; i < path.length - 1; i++) {
      for (let j = i + 1; j < path.length; j++) {
        const candidate = [...path.slice(0, i), ...path.slice(i, j + 1).reverse(), ...path.slice(j + 1)]
        if (pathLength(candidate, end) + 1e-9 < pathLength(path, end)) {
          path = candidate
          improved = true
        }
      }
    }
  }
  return [...fixed, ...path.slice(1), ...tail]
}

const schedules = new WeakMap<Route, Schedule>()

/** buildSchedule, remembered per route object: routes are replaced on change, never mutated. */
export function scheduleOf(route: Route): Schedule {
  let schedule = schedules.get(route)
  if (!schedule) schedules.set(route, (schedule = buildSchedule(route)))
  return schedule
}

/** The start and every other stop turned around; a locked last stop stays. */
export function reverseOrder(destinations: Destination[], lockLast: boolean): Destination[] {
  const [start, ...rest] = destinations
  const last = lockLast ? rest.splice(-1) : []
  return [start, ...rest.reverse(), ...last]
}
