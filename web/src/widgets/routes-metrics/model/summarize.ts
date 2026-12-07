import { metricsOf, scheduleOf, stopCount, type Route, type RouteStatus, type VisitStatus } from '@/entities/route'

export function summarize(routes: Route[]) {
  let stops = 0
  const visits: Record<VisitStatus, number> = { pending: 0, done: 0, failed: 0, skipped: 0 }
  let waitMin = 0
  let travelMin = 0
  let serviceMin = 0
  let breakMin = 0
  let orders = 0
  let ordersDone = 0
  const actual = { travelMin: 0, serviceMin: 0, waitMin: 0, breakMin: 0, durationMin: 0 }
  const byStatus: Record<RouteStatus, number> = { planned: 0, started: 0, paused: 0, completed: 0 }
  for (const r of routes) {
    const s = scheduleOf(r)
    byStatus[r.status]++
    stops += stopCount(r)
    for (const d of r.destinations) if (!d.isDepot) visits[d.visitStatus]++
    waitMin += s.waitMin
    travelMin += s.travelMin
    serviceMin += s.serviceMin
    breakMin += s.breakMin
    const metrics = metricsOf(r)
    orders += metrics.planned.orders
    ordersDone += metrics.actual.orders
    for (const key of Object.keys(actual) as (keyof typeof actual)[]) actual[key] += metrics.actual[key]
  }
  return {
    total: routes.length,
    byStatus,
    stops,
    visits,
    travelMin,
    serviceMin,
    waitMin,
    breakMin,
    plannedMin: travelMin + serviceMin + waitMin + breakMin,
    actual,
    orders,
    ordersDone,
  }
}
