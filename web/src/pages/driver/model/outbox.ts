// What the driver has reported and the server has not taken yet. Signal comes and goes on
// the road, so every report is kept on the phone until it is accepted.
import { applyVisitStatus, type Route, type RouteStatus, type VisitStatus, type VisitTimes } from '@/entities/route'
import { ApiError } from '@/shared/api'

export type Report =
  | { kind: 'status'; routeId: string; status: RouteStatus }
  | { kind: 'visit'; routeId: string; stopId: number; status: VisitStatus; times?: VisitTimes }
  | { kind: 'note'; routeId: string; stopId: number; text: string }

function applyOne(route: Route, report: Report): Route {
  if (report.routeId !== route.id) return route
  if (report.kind === 'status') return { ...route, status: report.status }
  if (report.kind === 'visit') return applyVisitStatus(route, report.stopId, report.status, report.times)
  return {
    ...route,
    destinations: route.destinations.map((d) =>
      // The server takes a repeated note once, and so does the screen.
      d.id !== report.stopId || d.notes.at(-1)?.text === report.text ? d : { ...d, notes: [...d.notes, { id: -d.notes.length - 1, text: report.text, createdAt: '' }] },
    ),
  }
}

/** The routes as they will be once everything waiting has been sent. */
export const withReports = (routes: Route[], waiting: Report[]) => routes.map((route) => waiting.reduce(applyOne, route))

/** Whether trying again later could help: no answer, a server in trouble, or a login to redo. */
export function worthRetrying(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true
  return error.status >= 500 || [401, 408, 429].includes(error.status)
}
