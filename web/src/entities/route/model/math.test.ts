import { describe, expect, it } from 'vitest'
import { formatTime } from '@/shared/lib'
import { createMockRoutes } from '../testing'
import { bundleGroups, buildSchedule, firstMovableIndex, hasRoadsFor, moveStop, optimizeOrder } from './math'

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

  it('shifts the stops by the pre-trip time and lengthens the route by both extra times', () => {
    const base = buildSchedule(planned)
    const extra = buildSchedule({ ...planned, settings: { ...planned.settings, preTripMinutes: 30, postTripMinutes: 15 } })
    expect(extra.arrivals[0]).toBe(base.arrivals[0])
    expect(extra.arrivals[1]).toBe(base.arrivals[1] + 30)
    expect(extra.durationMin).toBeCloseTo(base.durationMin + 45)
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

describe('bundles', () => {
  const stops = planned.destinations.map((d) => ({ ...d, address: `${d.id} Somewhere` }))
  const route = (bundleBy: 'none' | 'address' | 'coordinates', first = 240, next = 60) => ({
    ...planned,
    destinations: stops.map((d, i) => ({ ...d, address: i === 2 || i === 4 ? '  1 MAIN  street' : d.address, serviceSeconds: 300 })),
    settings: { ...planned.settings, roundTrip: false, serviceOverrideSeconds: 0, serviceSlowdown: 0, bundleBy, bundleFirstSeconds: first, bundleNextSeconds: next },
  })

  it('numbers the destinations that share an address, and never the depot', () => {
    expect(bundleGroups(route('address').destinations, 'address')).toEqual(stops.map((_, i) => (i === 2 || i === 4 ? 0 : -1)))
    expect(bundleGroups(route('address').destinations, 'none').every((g) => g === -1)).toBe(true)
    const same = route('address').destinations.map((d) => ({ ...d, address: 'x' }))
    expect(bundleGroups(same, 'address')[0]).toBe(-1)
  })

  it('gives the first of a bundle one time and the others another, 0 keeping their own', () => {
    expect(buildSchedule(route('address')).service.map(Math.round).slice(2, 5)).toEqual([4, 5, 1])
    expect(buildSchedule(route('address', 0, 0)).service.slice(2, 5).map(Math.round)).toEqual([5, 5, 5])
    expect(buildSchedule(route('none')).service.slice(2, 5).map(Math.round)).toEqual([5, 5, 5])
  })

  it('leaves the override of the route first', () => {
    const over = route('address')
    over.settings.serviceOverrideSeconds = 600
    expect(buildSchedule(over).service.slice(1).every((s) => s === 10)).toBe(true)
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
    expect(s.durationMin).toBeCloseTo(s.travelMin + s.serviceMin + s.waitMin + s.breakMin)
  })

  it('takes a break where its measure is reached, as often as it repeats', () => {
    const plain = buildSchedule({ ...route, breaks: [] })
    const s = buildSchedule({ ...route, breaks: [{ type: 'stop', after: 2, minutes: 30, repeats: 2 }] })
    expect(s.breaks.slice(0, 7)).toEqual([0, 0, 30, 0, 30, 0, 0])
    expect(s.departures[2]).toBe(plain.departures[2] + 30)
    expect(s.durationMin).toBeCloseTo(plain.durationMin + 60)
  })

  it('marks an arrival after the last window as late', () => {
    expect(windows(1, [300, 360]).late[1]).toBe(true)
    expect(windows(1, [300, 360], [700, 760]).late[1]).toBe(false)
    expect(free.late.every((l) => !l)).toBe(true)
  })
})

describe('roads', () => {
  const [start, stop] = planned.destinations
  const route = { ...planned, destinations: [start, stop], settings: { ...planned.settings, roundTrip: true, travelSlowdown: 0 } }
  const there = { from: start.id, to: stop.id, km: 10, min: 12 }
  const back = { from: stop.id, to: start.id, km: 14, min: 20 }

  it('replace the estimate leg by leg, in the direction driven', () => {
    const both = buildSchedule({ ...route, roads: [there, back] })
    expect([both.distanceKm, both.travelMin]).toEqual([24, 32])
    const one = buildSchedule({ ...route, roads: [there] })
    expect(one.distanceKm).toBeCloseTo(10 + buildSchedule(route).distanceKm / 2)
  })

  it('give their time to cars only, with the slowdown', () => {
    const slow = buildSchedule({ ...route, roads: [there, back], settings: { ...route.settings, travelSlowdown: 50 } })
    expect(slow.travelMin).toBe(48)
    const walk = buildSchedule({ ...route, roads: [there, back], settings: { ...route.settings, travelMode: 'walking' } })
    expect(walk.travelMin).toBe((24 / 5) * 60)
  })

  it('are drawn only while they match the order of the stops', () => {
    expect(hasRoadsFor({ ...route, roads: [there, back] })).toBe(true)
    expect(hasRoadsFor({ ...route, roads: [] })).toBe(false)
    expect(hasRoadsFor({ ...route, roads: [there, back], settings: { ...route.settings, roundTrip: false } })).toBe(false)
  })
})
