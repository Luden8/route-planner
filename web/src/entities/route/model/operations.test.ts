import { describe, expect, it } from 'vitest'
import { createMockRoutes } from '../testing'
import { countStops, dueStops, healthOf, levelOf, percent, unhealthy, watched } from './operations'
import type { Destination, Route, VisitStatus } from './types'

const TODAY = '2026-12-07'
const base = createMockRoutes(TODAY).find((r) => r.status === 'planned')!

/** A route of the given stops, after its start; each is [status, arrived at, window, out of sequence]. */
type Spec = [VisitStatus, number | null, [number, number][]?, boolean?]
function made(specs: Spec[], patch: Partial<Route> = {}): Route {
  const depot = base.destinations[0]
  const stops: Destination[] = specs.map(([visitStatus, arrivedAt, windows = [], outOfSequence = false], i) => ({
    ...base.destinations[1], id: 100 + i, alias: `S${i}`, visitStatus, arrivedAt, departedAt: null, timeWindows: windows.map(([from, to]) => ({ from, to })), outOfSequence,
  }))
  return { ...base, date: '2026-12-01', status: 'started', destinations: [depot, ...stops], ...patch }
}

describe('percent and level', () => {
  it('are none without a whole, and healthy from 95, at risk from 80', () => {
    expect(percent({ done: 0, total: 0 })).toBeNull()
    expect(percent({ done: 2, total: 3 })).toBe(67)
    expect([null, 100, 95, 94, 80, 79].map(levelOf)).toEqual(['none', 'healthy', 'healthy', 'at-risk', 'at-risk', 'critical'])
  })
})

describe('what is due', () => {
  const route = made([['pending', null], ['pending', null], ['done', null]], { date: TODAY, startMinutes: 540 })
  it('is what is reported, plus what the plan reaches by now, plus all of an earlier day', () => {
    expect(dueStops(route, TODAY, 0).map((d) => d.alias)).toEqual(['S2'])
    expect(dueStops(route, TODAY, 24 * 60).map((d) => d.alias)).toEqual(['S0', 'S1', 'S2'])
    expect(dueStops({ ...route, date: '2026-12-06' }, TODAY, 0)).toHaveLength(3)
    expect(dueStops({ ...route, date: '2026-12-08' }, TODAY, 24 * 60).map((d) => d.alias)).toEqual(['S2'])
  })
})

describe('healthOf', () => {
  it('counts done of due, arrivals within a window, visits in sequence, and weighs them 50, 25, 25', () => {
    const route = made([
      ['done', 600, [[540, 660]]], // inside
      ['done', 700, [[540, 660]]], // late
      ['failed', null],
      ['done', 650, [], true], // out of sequence, no window
    ])
    const health = healthOf([route], TODAY, 0)
    expect(health.destinations).toEqual({ done: 3, total: 4 })
    expect(health.arrival).toEqual({ done: 1, total: 2 })
    expect(health.sequence).toEqual({ done: 3, total: 4 })
    expect(health.score).toBe(Math.round(75 * 0.5 + 50 * 0.25 + 75 * 0.25))
  })
  it('leaves the others the weight of a figure with no data', () => {
    const route = made([['done', null], ['done', null], ['failed', null], ['done', null]])
    expect(healthOf([route], TODAY, 0).score).toBe(Math.round((75 * 50 + 100 * 25) / 75))
  })
  it('has no score when nothing is due', () => {
    const future = made([['pending', null]], { date: '2026-12-20' })
    expect(healthOf([future], TODAY, 0)).toMatchObject({ score: null, destinations: { total: 0 } })
    expect(healthOf([], TODAY, 0).score).toBeNull()
  })
})

describe('what is watched', () => {
  const [a, b, c] = [made([['done', null]], { id: 'a', facility: 'North' }), made([['done', null]], { id: 'b', facility: 'South' }), made([['pending', null]], { id: 'c', status: 'planned', facility: 'North' })]
  it('is by days and facility, and leaves out routes not started unless asked', () => {
    const ids = (list: Route[]) => list.map((r) => r.id)
    expect(ids(watched([a, b, c], '2026-12-01', '2026-12-01', '', false))).toEqual(['a', 'b'])
    expect(ids(watched([a, b, c], '2026-12-01', '2026-12-01', 'North', true))).toEqual(['a', 'c'])
    expect(ids(watched([a, b, c], '2026-12-02', '2026-12-09', '', true))).toEqual([])
  })
})

describe('unhealthy and counts', () => {
  it('lists the routes under 95, the worst first', () => {
    const good = made([['done', null], ['done', null]], { id: 'good', name: 'Good' })
    const bad = made([['done', null], ['failed', null]], { id: 'bad', name: 'Bad' })
    const worse = made([['failed', null], ['failed', null]], { id: 'worse', name: 'Worse' })
    expect(unhealthy([good, bad, worse], TODAY, 0).map((u) => u.route.id)).toEqual(['worse', 'bad'])
  })
  it('count the stops by status or customer', () => {
    const route = made([['done', null], ['done', null], ['failed', null]])
    route.destinations.forEach((d, i) => (d.customerName = i === 1 ? 'Acme' : i === 2 ? '' : ''))
    expect(countStops([route], 'status', (s) => s.toUpperCase())).toEqual([{ name: 'DONE', count: 2 }, { name: 'FAILED', count: 1 }])
    expect(countStops([route], 'customer', String)).toEqual([{ name: 'No customer', count: 2 }, { name: 'Acme', count: 1 }])
  })
})
