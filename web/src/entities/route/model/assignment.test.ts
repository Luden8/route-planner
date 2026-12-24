import { describe, expect, it } from 'vitest'
import { assignBlocker, daysOf, proposeAssignments, routesOfDay } from './assignment'
import { LOCKED } from './rules'
import { DEFAULT_SETTINGS, type Route } from './types'

const route = (id: string, patch: Partial<Route> = {}): Route =>
  ({ id, name: id, date: '2026-12-24', startMinutes: 540, status: 'planned', driver: null, vehicle: null, facility: null, locked: false, dispatchedAt: null, destinations: [], settings: DEFAULT_SETTINGS, ...patch }) as unknown as Route

describe('days', () => {
  it('are one to seven', () => {
    expect(daysOf('2026-12-24', '2026-12-24')).toEqual(['2026-12-24'])
    expect(daysOf('2026-12-29', '2027-01-02')).toEqual(['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
    expect(daysOf('2026-12-24', '2026-12-30')).toHaveLength(7)
    expect(daysOf('2026-12-24', '2026-12-31')).toBeNull()
    expect(daysOf('2026-12-24', '2026-12-23')).toBeNull()
    expect(daysOf('', '2026-12-23')).toBeNull()
  })
  it('list their routes by start', () => {
    const list = [route('b', { startMinutes: 600 }), route('a', { startMinutes: 480 }), route('x', { date: '2026-12-25' })]
    expect(routesOfDay(list, '2026-12-24').map((r) => r.id)).toEqual(['a', 'b'])
  })
})

describe('assignBlocker', () => {
  it('names the reason', () => {
    expect(assignBlocker(route('a', { driver: 'Ann' }), 'driver', 'Ann')).toBe('It is there already')
    expect(assignBlocker(route('a', { locked: true }), 'driver', 'Ann')).toBe(LOCKED)
    expect(assignBlocker(route('a', { locked: true }), 'facility', 'North')).toBeNull()
    expect(assignBlocker(route('a', { dispatchedAt: '2026-12-24', driver: 'Ann' }), 'driver', null)).toBe('A dispatched route needs a user')
    expect(assignBlocker(route('a', { dispatchedAt: '2026-12-24', driver: 'Ann' }), 'driver', 'Bob')).toBeNull()
    expect(assignBlocker(route('a', { status: 'completed' }), 'driver', 'Ann')).toBe('A completed route is not assigned again')
    expect(assignBlocker(route('a'), 'vehicle', 'Van')).toBeNull()
  })
})

describe('proposeAssignments', () => {
  it('spreads the routes of a day over the names, counting what they already have', () => {
    const list = [route('r1', { driver: 'Ann' }), route('r2'), route('r3'), route('r4'), route('r5', { date: '2026-12-25' })]
    const got = proposeAssignments(list, 'driver', ['Ann', 'Bob', 'Cy']).map((p) => [p.route.id, p.to])
    expect(got).toEqual([['r2', 'Bob'], ['r3', 'Cy'], ['r4', 'Ann'], ['r5', 'Bob']])
  })
  it('leaves out the routes that are assigned, locked, or done, and does nothing without names', () => {
    const list = [route('a', { driver: 'Ann' }), route('b', { locked: true }), route('c', { status: 'completed' }), route('d')]
    expect(proposeAssignments(list, 'driver', ['Ann', 'Bob']).map((p) => [p.route.id, p.to])).toEqual([['d', 'Bob']])
    expect(proposeAssignments(list, 'driver', [])).toEqual([])
    expect(proposeAssignments([route('f', { locked: true })], 'facility', ['North']).map((p) => p.route.id)).toEqual(['f'])
  })
})
