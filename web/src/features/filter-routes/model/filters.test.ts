import { describe, expect, it } from 'vitest'
import { progressOf, scheduleOf } from '@/entities/route'
import { createMockRoutes } from '@/entities/route/testing'
import { EMPTY_FILTERS, filterRoutes, presetRange } from './filters'

const TODAY = '2026-12-07'
const routes = createMockRoutes(TODAY)
const planned = routes.find((r) => r.status === 'planned')!

describe('filtering routes', () => {
  const base = { search: '', filters: EMPTY_FILTERS, range: null, mode: 'all' as const, today: TODAY }

  it('computes date presets across month boundaries', () => {
    expect(presetRange('nextMonth', TODAY)).toEqual({ from: '2027-01-01', to: '2027-01-31' })
    expect(presetRange('lastWeek', TODAY)).toEqual({ from: '2026-11-30', to: '2026-12-06' })
    expect(presetRange('thisWeek', TODAY)).toEqual({ from: '2026-12-07', to: '2026-12-13' })
    expect(presetRange('lastMonth', TODAY)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
  })

  it('filters by date, status and search', () => {
    expect(filterRoutes(routes, { ...base, range: presetRange('today', TODAY) }).every((r) => r.date === TODAY)).toBe(true)
    const done = filterRoutes(routes, { ...base, filters: { ...EMPTY_FILTERS, status: ['completed'] } })
    expect(done.length).toBeGreaterThan(0)
    expect(done.every((r) => progressOf(r) === 100)).toBe(true)
    expect(filterRoutes(routes, { ...base, search: planned.name })).toHaveLength(1)
  })

  it('applies the period to the chosen date and leaves out routes without it', () => {
    const range = presetRange('today', TODAY)
    const sent = filterRoutes(routes, { ...base, range, dateField: 'dispatched' })
    expect(sent.every((r) => r.dispatchedAt === TODAY)).toBe(true)
    const created = filterRoutes(routes, { ...base, range, dateField: 'created' })
    expect(created.length).toBeGreaterThan(0)
    expect(created.every((r) => r.createdAt.startsWith(TODAY))).toBe(true)
  })

  it('takes the creation day on the dispatcher\'s clock, not in UTC', () => {
    // Ten past midnight here is still the day before in UTC in any zone east of it.
    const justAfterMidnight = new Date(2026, 11, 15, 0, 10).toISOString()
    const route = { ...routes[0], createdAt: justAfterMidnight }
    const found = filterRoutes([route], { ...base, today: '2026-12-15', range: presetRange('today', '2026-12-15'), dateField: 'created' })
    expect(found).toHaveLength(1)
  })

  it('filters by facility and by planned distance', () => {
    const facility = filterRoutes(routes, { ...base, filters: { ...EMPTY_FILTERS, facility: [routes[0].facility!] } })
    expect(facility.length).toBeGreaterThan(0)
    expect(facility.length).toBeLessThan(routes.length)
    const km = routes.map((r) => scheduleOf(r).distanceKm).sort((a, b) => a - b)
    const middle = km[Math.floor(km.length / 2)]
    const far = filterRoutes(routes, { ...base, filters: { ...EMPTY_FILTERS, km: { min: middle, max: null } } })
    expect(far).toHaveLength(km.filter((v) => v >= middle).length)
  })
})
