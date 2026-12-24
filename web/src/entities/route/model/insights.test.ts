import { describe, expect, it } from 'vitest'
import { createMockRoutes } from '../testing'
import {
  INSIGHT_COLUMNS, NO_FILTERS, arrivalOf, deviationTone, figuresOf, insightRoutes, periodOf, rangeOf, rowsOf, slaOf, sortRows,
} from './insights'
import type { Destination, Route, VisitStatus } from './types'

const base = createMockRoutes('2026-12-07').find((r) => r.status === 'planned')!
const column = (key: string) => INSIGHT_COLUMNS.find((c) => c.key === key)!

/** A route of the stops given as [status, arrived at, departed at, window, revenue, cost]. */
type Spec = [VisitStatus, number | null, number | null, [number, number][]?, number?, number?]
function made(specs: Spec[], patch: Partial<Route> = {}): Route {
  const stops: Destination[] = specs.map(([visitStatus, arrivedAt, departedAt, windows = [], revenue = 0, cost = 0], i) => ({
    ...base.destinations[1], id: 100 + i, alias: `S${i}`, visitStatus, arrivedAt, departedAt, timeWindows: windows.map(([from, to]) => ({ from, to })),
    revenue, cost, outOfSequence: false, notes: [], proofs: [], orderNo: '', cube: 0, weight: 0, pieces: 0,
  }))
  return { ...base, date: '2026-12-01', status: 'started', destinations: [base.destinations[0], ...stops], ...patch }
}

describe('time frames', () => {
  it('name the day, the week from Monday to Sunday, the month and the year', () => {
    expect(periodOf('2026-12-24', 'day')).toBe('2026-12-24')
    expect(periodOf('2026-12-24', 'month')).toBe('2026-12')
    expect(periodOf('2026-12-24', 'year')).toBe('2026')
    // 21 December 2026 is a Monday.
    expect(periodOf('2026-12-21', 'week')).toBe('2026-12-21 – 2026-12-27')
    expect(periodOf('2026-12-27', 'week')).toBe('2026-12-21 – 2026-12-27')
    expect(periodOf('2026-12-28', 'week')).toBe('2026-12-28 – 2027-01-03')
  })

  it('give a trailing range that reaches back as far as it says and ends today', () => {
    expect(rangeOf('today', '2026-12-24')).toEqual({ from: '2026-12-24', to: '2026-12-24' })
    expect(rangeOf('yesterday', '2026-12-01')).toEqual({ from: '2026-11-30', to: '2026-11-30' })
    expect(rangeOf('week', '2026-12-03')).toEqual({ from: '2026-11-26', to: '2026-12-03' })
    expect(rangeOf('month', '2026-12-24')).toEqual({ from: '2026-11-24', to: '2026-12-24' })
    expect(rangeOf('month', '2026-03-31')).toEqual({ from: '2026-02-28', to: '2026-03-31' })
    expect(rangeOf('year', '2028-02-29')).toEqual({ from: '2027-02-28', to: '2028-02-29' })
  })
})

describe('arrivals', () => {
  const stop = (arrivedAt: number | null, windows: [number, number][]) => made([['done', arrivedAt, null, windows]]).destinations[1]
  it('are on time inside a window, early before the first and late after one', () => {
    expect(arrivalOf(stop(600, [[540, 660]]))).toEqual({ state: 'on-time', drift: 0, window: 120 })
    expect(arrivalOf(stop(500, [[540, 660]]))).toEqual({ state: 'early', drift: 40, window: 120 })
    expect(arrivalOf(stop(700, [[540, 660]]))).toEqual({ state: 'late', drift: 40, window: 120 })
  })
  it('are late between two windows, by the nearer one', () => {
    expect(arrivalOf(stop(700, [[540, 660], [720, 780]]))).toEqual({ state: 'late', drift: 20, window: 60 })
  })
  it('are not judged without a window or an arrival', () => {
    expect(arrivalOf(stop(600, []))).toBeNull()
    expect(arrivalOf(stop(null, [[540, 660]]))).toBeNull()
  })
})

describe('figures', () => {
  const route = made([
    ['done', 600, 610, [[540, 660]], 100, 30],
    ['failed', 500, 505, [[540, 660]], 50, 10],
    ['skipped', null, null, [], 20, 5],
    ['pending', null, null, [], 30, 5],
  ])
  const f = figuresOf([route])

  it('count the stops by their outcome and add up revenue and cost, the profit only of what is done', () => {
    expect([f.destinations, f.completed, f.failed, f.skipped, f.pending]).toEqual([4, 1, 1, 1, 1])
    expect(column('completedPct').value(f)).toBe(25)
    expect([f.revenue, f.revenueDone, f.cost]).toEqual([200, 100, 50])
    expect(column('revenueDonePct').value(f)).toBe(50)
    expect(column('profit').value(f)).toBe(70)
    expect(column('costPerStop').value(f)).toBe(12.5)
  })

  it('judge the arrivals against the windows', () => {
    expect([f.onTime, f.early, f.late]).toEqual([1, 1, 0])
    expect(column('windowSuccess').value(f)).toBe(50)
    expect(column('windowMissed').value(f)).toBe(50)
    expect(column('driftAverage').value(f)).toBe(40)
    expect(column('driftPercent').value(f)).toBeCloseTo(33.3, 1)
  })

  it('have nothing to say where there is nothing to divide', () => {
    const none = figuresOf([made([['pending', null, null]])])
    expect(column('windowSuccess').value(none)).toBeNull()
    expect(column('timeDeviation').value(none)).toBeNull()
    expect(column('serviceDeviation').value(none)).toBeNull()
    expect(column('driftAverage').value(none)).toBeNull()
    expect(column('sequence').value(none)).toBeNull()
    expect(column('cubeUtilization').value(none)).toBeNull()
    expect(column('completedPct').value(none)).toBe(0)
  })

  it('count the stops visited in their place', () => {
    const out = made([['done', 600, 610], ['done', 620, 630]])
    out.destinations[1] = { ...out.destinations[1], outOfSequence: true }
    expect(column('sequence').value(figuresOf([out]))).toBe(50)
  })

  it('compare the time at the stops with the plan, by the reported times', () => {
    const slow = made([['done', 600, 630]])
    const plan = scheduleServiceOf(slow)
    const g = figuresOf([slow])
    expect(g.serviceReported).toBe(30)
    expect(g.servicePlanned).toBe(plan)
    expect(column('serviceDeviation').value(g)).toBeCloseTo(((30 - plan) * 100) / plan, 5)
  })

  it('measure how full the vehicles are, over the routes whose vehicle carries something', () => {
    const loaded = made([['pending', null, null]], { vehicle: 'Van' })
    loaded.destinations[1] = { ...loaded.destinations[1], weight: 50, cube: 7 }
    const g = figuresOf([loaded, made([['pending', null, null]], { vehicle: 'Unknown' })], [{ name: 'Van', cube: 0, pieces: 0, weight: 200, revenue: 0, attributes: [] }])
    expect([g.weightUsed, g.weightCapacity, column('weightUtilization').value(g)]).toEqual([50, 200, 25])
    expect(column('cubeUtilization').value(g)).toBeNull()
  })
})

function scheduleServiceOf(route: Route) {
  return figuresOf([route]).plannedService
}

describe('deviation', () => {
  it('is fine under 10%, a warning up to 20%, bad beyond, above or below alike', () => {
    expect([9.9, -9.9, 10, -20, 20.1, -25].map(deviationTone)).toEqual(['good', 'good', 'warn', 'warn', 'bad', 'bad'])
  })
})

describe('rows', () => {
  const a = made([['done', 600, 610]], { id: 'a', name: 'A', date: '2026-12-01', facility: 'North', driver: 'Ann' })
  const b = made([['done', 600, 610], ['done', 620, 630]], { id: 'b', name: 'B', date: '2026-12-02', facility: 'North', driver: null })
  const c = made([['pending', null, null]], { id: 'c', name: 'C', date: '2026-12-09', facility: null, driver: 'Ann' })

  it('are one for each time frame in the summary, in time', () => {
    const rows = rowsOf([c, b, a], 'summary', 'week', [])
    expect(rows.map((r) => r.cells[0])).toEqual(['2026-11-30 – 2026-12-06', '2026-12-07 – 2026-12-13'])
    expect(rows.map((r) => r.routes.length)).toEqual([2, 1])
    expect(rowsOf([c, b, a], 'summary', 'month', [])).toHaveLength(1)
  })

  it('are one for each facility, user or vehicle in a time frame', () => {
    expect(rowsOf([a, b, c], 'facilities', 'month', []).map((r) => r.cells)).toEqual([['No facility', '2026-12'], ['North', '2026-12']])
    expect(rowsOf([a, b, c], 'users', 'day', []).map((r) => r.cells.join(' '))).toEqual(['Ann 2026-12-01', 'Ann 2026-12-09', 'Unassigned 2026-12-02'])
  })

  it('are one for each route in the routes, by day and name', () => {
    const rows = rowsOf([c, b, a], 'routes', 'year', [])
    expect(rows.map((r) => r.cells.slice(0, 2).join(' '))).toEqual(['A 2026-12-01', 'B 2026-12-02', 'C 2026-12-09'])
  })

  it('are sorted by a column with the empty last, whichever way', () => {
    const rows = rowsOf([a, b, c], 'routes', 'day', [])
    const by = column('destinations')
    expect(sortRows(rows, by, false).map((r) => r.cells[0])).toEqual(['A', 'C', 'B'])
    expect(sortRows(rows, by, true).map((r) => r.cells[0])).toEqual(['B', 'A', 'C'])
    const pct = column('completedPct')
    expect(sortRows(rowsOf([a, c], 'routes', 'day', []), pct, true).map((r) => r.cells[0])).toEqual(['A', 'C'])
    expect(sortRows(rows, null, false)).toBe(rows)
  })
})

describe('filters', () => {
  const a = made([['done', 600, 610, [[540, 660]]]], { id: 'abc', name: 'Morning', facility: 'North', driver: 'Ann', vehicle: 'V1', crew: 'Crew 1' })
  const b = made([['pending', null, null]], { id: 'xyz', name: 'Evening', facility: 'South', driver: 'Bob', vehicle: 'V2', crew: null, status: 'planned' })
  const pick = (filters: Partial<typeof NO_FILTERS>, from = '2026-12-01', to = '2026-12-01') =>
    insightRoutes([a, b], from, to, { ...NO_FILTERS, ...filters }, '2026-12-07', 0).map((r) => r.name)

  it('narrow the routes by each setting, and by days', () => {
    expect(pick({})).toEqual(['Morning', 'Evening'])
    expect(pick({ facility: 'South' })).toEqual(['Evening'])
    expect(pick({ user: 'Ann' })).toEqual(['Morning'])
    expect(pick({ crew: 'Crew 1' })).toEqual(['Morning'])
    expect(pick({ vehicle: 'V2' })).toEqual(['Evening'])
    expect(pick({ route: 'morn' })).toEqual(['Morning'])
    expect(pick({ route: 'XYZ' })).toEqual(['Evening'])
    expect(pick({}, '2026-12-02', '2026-12-05')).toEqual([])
  })

  it('narrow the routes by how healthy they are', () => {
    expect(slaOf(b, '2026-12-07', 0)).toBe('Not Started')
    expect(slaOf(a, '2026-12-07', 0)).toBe('Healthy')
    expect(pick({ sla: 'Not Started' })).toEqual(['Evening'])
    expect(pick({ sla: 'Healthy' })).toEqual(['Morning'])
    expect(pick({ sla: 'Critical' })).toEqual([])
  })
})
