import { describe, expect, it } from 'vitest'
import { createMockRoutes } from '../testing'
import { metricsOf } from './metrics'
import { applyStatus } from './rules'

const planned = createMockRoutes('2026-12-07').find((r) => r.status === 'planned')!

describe('planned and actual', () => {
  it('has nothing actual before driving and everything once completed', () => {
    expect(metricsOf(planned).actual).toMatchObject({ destinations: 0, distanceKm: 0, durationMin: 0, revenue: 0 })
    const done = metricsOf(applyStatus(planned, 'completed'))
    expect(done.actual).toEqual(done.planned)
  })

  it('has nothing actual before driving even when the start takes time', () => {
    const slow = { ...planned, destinations: planned.destinations.map((d, i) => (i ? d : { ...d, serviceSeconds: 600 })) }
    expect(metricsOf(slow).actual).toMatchObject({ serviceMin: 0, durationMin: 0 })
  })

  it('counts only the reported part of a started route', () => {
    const started = { ...planned, destinations: planned.destinations.map((d, i) => ({ ...d, visitStatus: i === 1 || i === 2 ? ('done' as const) : ('pending' as const) })) }
    const { planned: plan, actual } = metricsOf(started)
    expect(actual.destinations).toBe(2)
    expect(actual.distanceKm).toBeGreaterThan(0)
    expect(actual.distanceKm).toBeLessThan(plan.distanceKm)
  })
})

describe('actual against failed and skipped stops', () => {
  const report = (...statuses: ('done' | 'failed' | 'skipped')[]) =>
    metricsOf({ ...planned, destinations: planned.destinations.map((d, i) => ({ ...d, timeWindows: [], visitStatus: statuses[i - 1] ?? 'pending' })) }).actual

  it('delivers only at done stops and serves nobody at skipped ones', () => {
    const done = report('done', 'done')
    const mixed = report('failed', 'skipped')
    expect(mixed.destinations).toBe(0)
    expect(mixed.revenue).toBe(0)
    expect(mixed.distanceKm).toBeCloseTo(done.distanceKm)
    expect(mixed.serviceMin).toBeCloseTo(done.serviceMin / 2)
  })
})
