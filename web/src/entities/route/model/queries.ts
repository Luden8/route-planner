import { dayOf, formatDayTime, formatTime } from '@/shared/lib'
import { scheduleOf } from './math'
import type { Destination, Route, TimeWindow } from './types'

/** Label for a route without a user or a vehicle. */
export const UNASSIGNED = 'Unassigned'

export const stopCount = (r: Route) => r.destinations.filter((d) => !d.isDepot).length

/** "09:00 AM – 05:00 PM"; a window on a later day says so: "Day 1 09:00 AM – 12:00 PM". */
export const formatWindows = (windows: TimeWindow[]) =>
  windows.map((w) => `${formatDayTime(w.from)} – ${dayOf(w.to) === dayOf(w.from) ? formatTime(w.to) : formatDayTime(w.to)}`).join(', ')

export const visitCount = (r: Route, status: 'done' | 'failed' | 'skipped') =>
  r.destinations.filter((d) => !d.isDepot && d.visitStatus === status).length

/** Stops that the plan reaches after their last time window has closed. */
export const lateCount = (r: Route) => scheduleOf(r).late.filter(Boolean).length

/**
 * Per destination: visited out of turn, that is before an earlier one was dealt with,
 * going by the missing outcome or the reported arrival times.
 */
export function outOfSequence(route: Route): boolean[] {
  let skippedOver = false
  let latest = -1
  return route.destinations.map((d) => {
    if (d.isDepot) return false
    if (d.visitStatus === 'pending') {
      skippedOver = true
      return false
    }
    const early = d.arrivedAt !== null && d.arrivedAt < latest
    if (d.arrivedAt !== null) latest = Math.max(latest, d.arrivedAt)
    return skippedOver || early
  })
}

/** Ids of the drop-offs the route reaches before a pickup of their pair. */
export function earlyDropoffs(stops: Destination[]): Set<number> {
  const early = new Set<number>()
  stops.forEach((d, i) => {
    if (d.pair && d.stopType === 'DELIVERY' && stops.some((other, k) => k > i && other.pair === d.pair && other.stopType === 'PICKUP')) early.add(d.id)
  })
  return early
}

export function exceptionOf(route: Route, today: string): string | null {
  if (route.status === 'completed') return null
  if (route.date < today) return 'Overdue'
  if (!route.driver) return 'No driver'
  if (!route.vehicle) return 'No vehicle'
  if (visitCount(route, 'failed') > 0) return 'Failed destination'
  const { late } = scheduleOf(route)
  if (route.destinations.some((d, i) => late[i] && d.visitStatus === 'pending')) return 'Missed time window'
  return null
}
