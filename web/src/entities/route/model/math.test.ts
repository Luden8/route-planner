import { describe, expect, it } from 'vitest'
import { formatTime } from '@/shared/lib'
import { createMockRoutes } from '../testing'
import { buildSchedule, firstMovableIndex, moveStop, optimizeOrder } from './math'

const TODAY = '2026-12-07'
const routes = createMockRoutes(TODAY)
const planned = routes.find((r) => r.status === 'planned')!
const started = routes.find((r) => r.status === 'started')!
const ids = (list: { id: number }[]) => list.map((d) => d.id)

describe('schedule', () => {
  it('starts at the route start time and never goes back', () => {
    const { arrivals } = buildSchedule(planned)
    expect(arrivals[0]).toBe(planned.startMinutes)
    expect(arrivals).toEqual([...arrivals].sort((a, b) => a - b))
  })

  it('adds the return leg only for a round trip', () => {
    const one = buildSchedule({ ...planned, settings: { ...planned.settings, roundTrip: false } })
    const round = buildSchedule({ ...planned, settings: { ...planned.settings, roundTrip: true } })
    expect(round.distanceKm).toBeGreaterThan(one.distanceKm)
  })

  it('applies slowdowns and travel mode', () => {
    const base = buildSchedule(planned)
    const slow = buildSchedule({ ...planned, settings: { ...planned.settings, serviceSlowdown: 50 } })
    const walk = buildSchedule({ ...planned, settings: { ...planned.settings, travelMode: 'walking' } })
    expect(slow.serviceMin).toBeCloseTo(base.serviceMin * 1.5)
    expect(slow.travelMin).toBeCloseTo(base.travelMin)
    expect(walk.travelMin).toBeCloseTo(base.travelMin * 8)
  })

  it('formats clock time', () => {
    expect(formatTime(0)).toBe('12:00 AM')
    expect(formatTime(13 * 60 + 5)).toBe('01:05 PM')
  })
})

describe('reordering', () => {
  it('keeps the depot and visited stops in place', () => {
    const min = firstMovableIndex(started.destinations)
    expect(min).toBeGreaterThan(1)
    expect(moveStop(started.destinations, 1, min)).toBe(started.destinations)
    expect(moveStop(planned.destinations, 0, 2)).toBe(planned.destinations)
    expect(ids(optimizeOrder(started.destinations, true).slice(0, min))).toEqual(
      ids(started.destinations.slice(0, min)),
    )
  })

  it('moves a stop', () => {
    expect(ids(moveStop(planned.destinations, 1, 3))[3]).toBe(planned.destinations[1].id)
  })

  it('keeps a locked last stop last', () => {
    const end = planned.destinations.length - 1
    const last = planned.destinations[end].id
    expect(moveStop(planned.destinations, 1, end, true)).toBe(planned.destinations)
    expect(moveStop(planned.destinations, end, 1, true)).toBe(planned.destinations)
    const shuffled = [planned.destinations[0], ...planned.destinations.slice(1, end).reverse(), planned.destinations[end]]
    const optimized = optimizeOrder(shuffled, false, true)
    expect(optimized[end].id).toBe(last)
    expect(ids(optimized).sort()).toEqual(ids(shuffled).sort())
  })

  it('optimizes without losing stops and without making the route longer', () => {
    const optimized = { ...planned, destinations: optimizeOrder(planned.destinations, true) }
    expect(ids(optimized.destinations).sort()).toEqual(ids(planned.destinations).sort())
    expect(buildSchedule(optimized).distanceKm).toBeLessThanOrEqual(buildSchedule(planned).distanceKm)
  })
})

describe('time windows in the schedule', () => {
  const route = { ...planned, startMinutes: 540, destinations: planned.destinations.map((d) => ({ ...d, timeWindows: [] })) }
  const free = buildSchedule(route)
  const windows = (index: number, ...list: [number, number][]) =>
    buildSchedule({ ...route, destinations: route.destinations.map((d, i) => (i === index ? { ...d, timeWindows: list.map(([from, to]) => ({ from, to })) } : d)) })

  it('waits until a window opens and delays the rest', () => {
    const s = windows(1, [700, 760])
    expect(s.arrivals[1]).toBe(free.arrivals[1])
    expect(s.departures[1]).toBe(705)
    expect(s.arrivals[2]).toBeGreaterThan(free.arrivals[2])
    expect(s.waitMin).toBeCloseTo(s.waits[1])
    expect(s.durationMin).toBeCloseTo(s.travelMin + s.serviceMin + s.waitMin)
  })

  it('marks an arrival after the last window as late', () => {
    expect(windows(1, [300, 360]).late[1]).toBe(true)
    expect(windows(1, [300, 360], [700, 760]).late[1]).toBe(false)
    expect(free.late.every((l) => !l)).toBe(true)
  })
})
