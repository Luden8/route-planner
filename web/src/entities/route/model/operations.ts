// The health of the routes of some days, in the figures a dispatcher watches: how much of what is due is done,
// how many arrivals were within their windows, how many visits were in sequence, and a score of the three.
import { isReported, scheduleOf } from './math'
import type { Destination, Route } from './types'

/** Part of a whole; a percentage only when there is a whole. */
export interface Ratio {
  done: number
  total: number
}
export const percent = ({ done, total }: Ratio): number | null => (total ? Math.round((done * 100) / total) : null)

export interface Health {
  /** Destinations done of those that are due. */
  destinations: Ratio
  /** Arrivals inside a time window of those that had one. */
  arrival: Ratio
  /** Visits made in their place of all visits. */
  sequence: Ratio
  score: number | null
}

/** From this percentage a figure is healthy, from the lower one at risk, under it critical. */
export const HEALTHY = 95
export const AT_RISK = 80
export type Level = 'healthy' | 'at-risk' | 'critical' | 'none'
export const levelOf = (value: number | null): Level => (value === null ? 'none' : value >= HEALTHY ? 'healthy' : value >= AT_RISK ? 'at-risk' : 'critical')
export const LEVEL_LABELS: Record<Level, string> = { healthy: 'Healthy', 'at-risk': 'At Risk', critical: 'Critical', none: 'No data' }

/** The weights of the score: destinations first, then arrivals and sequence. A figure with no data leaves the others to share. */
export const SCORE_WEIGHTS = { destinations: 50, arrival: 25, sequence: 25 }

/** The stops that are due: reported, on an earlier day, or planned to be reached by now. */
export function dueStops(route: Route, today: string, nowMinutes: number): Destination[] {
  const { arrivals } = scheduleOf(route)
  return route.destinations.filter((d, i) => !d.isDepot && (isReported(d) || route.date < today || (route.date === today && arrivals[i] <= nowMinutes)))
}

const inWindow = (d: Destination) => d.arrivedAt !== null && d.timeWindows.some((w) => w.from <= d.arrivedAt! && d.arrivedAt! <= w.to)

export function healthOf(routes: Route[], today: string, nowMinutes: number): Health {
  const destinations: Ratio = { done: 0, total: 0 }
  const arrival: Ratio = { done: 0, total: 0 }
  const sequence: Ratio = { done: 0, total: 0 }
  for (const route of routes) {
    for (const d of dueStops(route, today, nowMinutes)) {
      destinations.total++
      if (d.visitStatus === 'done') destinations.done++
    }
    for (const d of route.destinations) {
      if (d.isDepot || !isReported(d)) continue
      sequence.total++
      if (!d.outOfSequence) sequence.done++
      if (d.timeWindows.length > 0 && d.arrivedAt !== null) {
        arrival.total++
        if (inWindow(d)) arrival.done++
      }
    }
  }
  const parts = (
    [
      [percent(destinations), SCORE_WEIGHTS.destinations],
      [percent(arrival), SCORE_WEIGHTS.arrival],
      [percent(sequence), SCORE_WEIGHTS.sequence],
    ] as [number | null, number][]
  ).filter((p): p is [number, number] => p[0] !== null)
  const weight = parts.reduce((sum, [, w]) => sum + w, 0)
  const score = weight && percent(destinations) !== null ? Math.round(parts.reduce((sum, [v, w]) => sum + v * w, 0) / weight) : null
  return { destinations, arrival, sequence, score }
}

/** The routes of the days and facility the dashboard shows; the ones not started count only when asked. */
export function watched(routes: Route[], from: string, to: string, facility: string, withNotStarted: boolean): Route[] {
  return routes.filter((r) => r.date >= from && r.date <= to && (!facility || r.facility === facility) && (withNotStarted || r.status !== 'planned'))
}

/** The routes that are not healthy, the worst first. */
export function unhealthy(routes: Route[], today: string, nowMinutes: number): { route: Route; health: Health }[] {
  return routes
    .map((route) => ({ route, health: healthOf([route], today, nowMinutes) }))
    .filter(({ health }) => health.score !== null && health.score < HEALTHY)
    .sort((a, b) => a.health.score! - b.health.score! || a.route.name.localeCompare(b.route.name))
}

export const GROUPS = { status: 'Status', customer: 'Customer' } as const
export type Grouping = keyof typeof GROUPS

/** The stops of the routes counted by the group they belong to, the largest first. */
export function countStops(routes: Route[], by: Grouping, label: (status: string) => string): { name: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const r of routes)
    for (const d of r.destinations) {
      if (d.isDepot) continue
      const name = by === 'status' ? label(d.visitStatus) : d.customerName || 'No customer'
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}
