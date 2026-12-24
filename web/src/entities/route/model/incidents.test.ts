import { describe, expect, it } from 'vitest'
import { createMockRoutes } from '../testing'
import {
  DEFAULT_RULES, NO_INCIDENT_FILTERS, filterIncidents, formatClock, groupIncidents, incidentId, incidentsOf, parseIncidentId, positionAt, replayRate, replayWindow, rulesValid,
  type Incident,
} from './incidents'
import type { Fix, Route } from './types'

const route: Route = { ...createMockRoutes('2026-12-07').find((r) => r.status === 'planned')!, id: 'R1', name: 'North', driver: 'Ann', vehicle: 'Van 1' }
const depot = route.destinations[0]
/** Reports every 15 s, going north from the depot, at the speeds given. */
const drive = (speeds: number[], from = 36000, lat = depot.lat + 0.5): Fix[] => speeds.map((speedKmh, i) => ({ second: from + i * 15, lat: lat + i * 0.001, lng: depot.lng + 0.5, speedKmh }))

describe('speeding', () => {
  it('is one incident for a run of reports above the limit, with its top speed and how long it lasted', () => {
    const found = incidentsOf(route, drive([60, 95, 100, 98, 60]))
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ type: 'speeding', second: 36015, duration: 30, speedKmh: 100, severity: 'low', routeName: 'North', driver: 'Ann', vehicle: 'Van 1' })
  })
  it('is low by up to 15 km/h over the limit, medium from 15, high from 30', () => {
    const severity = (top: number) => incidentsOf(route, drive([60, top, 60]))[0].severity
    expect(severity(104)).toBe('low')
    expect(severity(105)).toBe('medium')
    expect(severity(119)).toBe('medium')
    expect(severity(120)).toBe('high')
  })
  it('is not found at the limit itself, and two runs are two incidents', () => {
    expect(incidentsOf(route, drive([90, 90, 90]))).toEqual([])
    expect(incidentsOf(route, drive([95, 60, 95]))).toHaveLength(2)
  })
  it('follows the limit of the rules', () => {
    expect(incidentsOf(route, drive([60, 70, 60]), { ...DEFAULT_RULES, speedLimitKmh: 50 })).toHaveLength(1)
  })
})

describe('braking and accelerating hard', () => {
  it('is the speed lost between two reports, per second', () => {
    // 54 km/h lost in 15 s is 1 m/s²: not enough. 108 km/h in 15 s is 2 m/s².
    expect(incidentsOf(route, drive([80, 26]))).toEqual([])
    const [braking] = incidentsOf(route, drive([108, 0]))
    expect(braking).toMatchObject({ type: 'harsh-braking', second: 36000, duration: 15, speedKmh: 108, severity: 'low' })
  })
  it('is medium from one and a half times the rule and high from twice', () => {
    expect(incidentsOf(route, drive([162, 0]))[0].severity).toBe('medium')
    expect(incidentsOf(route, drive([216, 0]))[0].severity).toBe('high')
  })
  it('finds the acceleration the same way, with the speed it ended at', () => {
    const [acceleration] = incidentsOf(route, drive([0, 108]))
    expect(acceleration).toMatchObject({ type: 'harsh-acceleration', speedKmh: 108 })
  })
  it('does not count reports too far apart: the phone was out of reach', () => {
    const fixes = drive([108, 0])
    fixes[1].second += 60
    // The top speed is not what is looked at here.
    expect(incidentsOf(route, fixes, { ...DEFAULT_RULES, speedLimitKmh: 200 })).toEqual([])
  })
})

describe('idling', () => {
  const still = (minutes: number, at: { lat: number; lng: number }): Fix[] =>
    Array.from({ length: minutes * 4 + 1 }, (_, i) => ({ second: 36000 + i * 15, ...at, speedKmh: 0 }))
  const away = { lat: depot.lat + 0.5, lng: depot.lng + 0.5 }
  it('is standing still for the time of the rule away from every stop', () => {
    expect(incidentsOf(route, still(9, away))).toEqual([])
    expect(incidentsOf(route, still(10, away))[0]).toMatchObject({ type: 'idling', duration: 600, speedKmh: 0, severity: 'low' })
  })
  it('is medium at twice the time and high at four times', () => {
    expect(incidentsOf(route, still(20, away))[0].severity).toBe('medium')
    expect(incidentsOf(route, still(40, away))[0].severity).toBe('high')
  })
  it('is not found at a stop, or at the start', () => {
    expect(incidentsOf(route, still(30, route.destinations[1]))).toEqual([])
    expect(incidentsOf(route, still(30, depot))).toEqual([])
    // Further than 200 m from the stop it is idling.
    expect(incidentsOf(route, still(30, { lat: route.destinations[1].lat + 0.003, lng: route.destinations[1].lng }))).toHaveLength(1)
  })
})

describe('the rules', () => {
  it('are valid inside their limits', () => {
    expect(rulesValid(DEFAULT_RULES)).toBe(true)
    expect(rulesValid({ ...DEFAULT_RULES, speedLimitKmh: 10 })).toBe(false)
    expect(rulesValid({ ...DEFAULT_RULES, idleMinutes: 0 })).toBe(false)
    expect(rulesValid({ ...DEFAULT_RULES, harshBraking: Number.NaN })).toBe(false)
  })
  it('name an incident by its route, type and second', () => {
    const id = incidentId('R1', 'speeding', 36015)
    expect(parseIncidentId(id)).toEqual({ routeId: 'R1', type: 'speeding', second: 36015 })
    expect(parseIncidentId('R1:flying:5')).toBeNull()
    expect(parseIncidentId('R1:speeding:x')).toBeNull()
    expect(parseIncidentId('')).toBeNull()
  })
})

const at = (patch: Partial<Incident>): Incident => ({
  id: 'x', routeId: 'R1', routeName: 'North', date: '2026-12-01', driver: 'Ann', vehicle: 'Van 1', type: 'speeding', severity: 'low', second: 1, duration: 10, speedKmh: 100, lat: 0, lng: 0, ...patch,
})

describe('filters and groups', () => {
  const all = [
    at({ id: 'a', severity: 'high', duration: 5 }),
    at({ id: 'b', severity: 'low', type: 'idling', duration: 700, driver: null, vehicle: null }),
    at({ id: 'c', severity: 'medium', type: 'harsh-braking', duration: 15, routeName: 'South', driver: 'Bob', vehicle: 'Van 2' }),
  ]
  const ids = (f: Partial<typeof NO_INCIDENT_FILTERS>) => filterIncidents(all, { ...NO_INCIDENT_FILTERS, ...f }).map((i) => i.id)
  it('keep everything while nothing is chosen, and what is chosen otherwise', () => {
    expect(ids({})).toEqual(['a', 'b', 'c'])
    expect(ids({ severities: ['high', 'low'] })).toEqual(['a', 'b'])
    expect(ids({ types: ['idling'] })).toEqual(['b'])
    expect(ids({ minDuration: 10 })).toEqual(['b', 'c'])
    expect(ids({ maxDuration: 15 })).toEqual(['a', 'c'])
    expect(ids({ vehicle: 'Van 2' })).toEqual(['c'])
    expect(ids({ driver: 'Ann' })).toEqual(['a'])
    expect(ids({ route: 'sou' })).toEqual(['c'])
  })
  it('group by severity from high to low, and by the rest from the biggest group', () => {
    expect(groupIncidents(all, 'severity').map((g) => g.name)).toEqual(['High', 'Medium', 'Low'])
    expect(groupIncidents(all, 'type').map((g) => g.name)).toEqual(['Harsh Braking', 'Idling', 'Speeding'])
    expect(groupIncidents(all, 'driver').map((g) => g.name)).toEqual(['(none)', 'Ann', 'Bob'])
    expect(groupIncidents(all, 'none')).toEqual([{ name: '', incidents: all }])
  })
})

describe('the replay', () => {
  const fixes = drive([40, 60, 80], 36000)
  it('finds the place between two reports', () => {
    expect(positionAt(fixes, 36007.5)).toMatchObject({ speedKmh: 50, second: 36007.5 })
    expect(positionAt(fixes, 0)).toBe(fixes[0])
    expect(positionAt(fixes, 99999)).toBe(fixes[2])
    expect(positionAt([], 5)).toBeNull()
  })
  it('shows three minutes either side, as far as the reports go', () => {
    expect(replayWindow({ second: 36000, duration: 0 }, fixes)).toEqual({ from: 36000, to: 36030 })
    const long = Array.from({ length: 100 }, (_, i) => ({ second: 36000 + i * 15, lat: 0, lng: 0, speedKmh: 0 }))
    expect(replayWindow({ second: 36600, duration: 30 }, long)).toEqual({ from: 36420, to: 36810 })
  })
  it('passes slower around the incident when the slow motion is on', () => {
    const incident = { second: 36000, duration: 10 }
    expect(replayRate(1, 35000, incident, true)).toBe(6)
    expect(replayRate(2, 35000, incident, true)).toBe(12)
    expect(replayRate(1, 36005, incident, true)).toBe(1.5)
    expect(replayRate(1, 36025, incident, true)).toBe(1.5)
    expect(replayRate(1, 36026, incident, true)).toBe(6)
    expect(replayRate(1, 36005, incident, false)).toBe(6)
  })
})

describe('the clock', () => {
  it('shows a second of the day with the seconds', () => {
    expect(formatClock(36015)).toBe('10:00:15 AM')
    expect(formatClock(0)).toBe('12:00:00 AM')
    expect(formatClock(43200 + 3599.9)).toBe('12:59:59 PM')
    expect(formatClock(82800)).toBe('11:00:00 PM')
  })
})
