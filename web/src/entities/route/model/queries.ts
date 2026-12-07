import { formatTime } from '@/shared/lib'
import { scheduleOf } from './math'
import type { Route, TimeWindow } from './types'

/** Label for a route without a user or a vehicle. */
export const UNASSIGNED = 'Unassigned'

export const stopCount = (r: Route) => r.destinations.filter((d) => !d.isDepot).length

export const formatWindows = (windows: TimeWindow[]) => windows.map((w) => `${formatTime(w.from)} – ${formatTime(w.to)}`).join(', ')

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
