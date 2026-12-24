// The assignment dashboard: who or what a route is given to, and what may be changed there.
import { addDays } from '@/shared/lib'
import { editBlocker } from './rules'
import type { Route } from './types'

/** What a route is given to: its user, its vehicle or its facility. */
export type Assignee = 'driver' | 'vehicle' | 'facility'

export const ASSIGNEES: { key: Assignee; tab: string; one: string }[] = [
  { key: 'driver', tab: 'Users', one: 'User' },
  { key: 'vehicle', tab: 'Vehicles', one: 'Vehicle' },
  { key: 'facility', tab: 'Facilities', one: 'Facility' },
]

/** The dashboard shows this many days at most. */
export const MAX_DASHBOARD_DAYS = 7

/** The days from the first to the last, or null when they are not a range of up to seven days. */
export function daysOf(from: string, to: string): string[] | null {
  if (!from || !to || to < from) return null
  const days: string[] = []
  for (let day = from; day <= to && days.length <= MAX_DASHBOARD_DAYS; day = addDays(day, 1)) days.push(day)
  return days.length > MAX_DASHBOARD_DAYS ? null : days
}

/** Why the route cannot be given to this one (null stands for Unassigned), or null when it may. */
export function assignBlocker(route: Route, key: Assignee, to: string | null): string | null {
  if ((route[key] ?? null) === to) return 'It is there already'
  if (route.status === 'completed') return 'A completed route is not assigned again'
  return editBlocker(route, { [key]: to })
}

/** The routes of a day, in the order they start. */
export const routesOfDay = (routes: Route[], day: string) => routes.filter((r) => r.date === day).sort((a, b) => a.startMinutes - b.startMinutes || a.name.localeCompare(b.name))

export interface Proposal {
  route: Route
  to: string
}

/**
 * Who gets the routes that have nobody yet: each in turn goes to the one with the fewest routes on its day,
 * then the fewest in all, then the first in the list. Routes that cannot be changed are left out.
 */
export function proposeAssignments(routes: Route[], key: Assignee, names: string[]): Proposal[] {
  if (names.length === 0) return []
  const load = new Map<string, number>()
  const add = (name: string, day: string) => {
    for (const k of [name, `${name}\n${day}`]) load.set(k, (load.get(k) ?? 0) + 1)
  }
  for (const r of routes) if (r[key] && names.includes(r[key])) add(r[key], r.date)
  const open = routes
    .filter((r) => !r[key] && r.status !== 'completed' && !assignBlocker(r, key, names[0]))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startMinutes - b.startMinutes || a.name.localeCompare(b.name))
  return open.map((route) => {
    let best = names[0]
    const score = (n: string) => [load.get(`${n}\n${route.date}`) ?? 0, load.get(n) ?? 0]
    for (const n of names) {
      const [a, b] = [score(n), score(best)]
      if (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])) best = n
    }
    add(best, route.date)
    return { route, to: best }
  })
}
