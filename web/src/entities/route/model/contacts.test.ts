import { describe, expect, it } from 'vitest'
import { createDestination, createMockRoutes } from '../testing'
import { matchesContact, stopOf, visitsOf } from './contacts'
import type { Contact, Route, VisitStatus } from './types'

const ann: Contact = {
  id: 7, alias: 'Cafe', address: '1 Main St', lat: 29.8, lng: -95.4, group: 'North', firstName: 'Ann', lastName: 'Lee',
  phone: '+1 713 555 0100', email: 'ann@example.com', referenceNo: 'C-7', stopType: 'PICKUP', serviceSeconds: 900, priority: 2,
  pieces: 3, weight: 10, cube: 1, revenue: 25, timeWindows: [{ from: 600, to: 720 }], custom: [{ name: 'Gate', value: '12' }],
}

describe('a destination made from a contact', () => {
  it('carries what the contact says and which one it was', () => {
    expect(stopOf(ann)).toEqual({
      alias: 'Cafe', address: '1 Main St', lat: 29.8, lng: -95.4, contactId: 7,
      details: {
        customerName: 'Ann Lee', phone: '+1 713 555 0100', email: 'ann@example.com', referenceNo: 'C-7', stopType: 'PICKUP',
        serviceSeconds: 900, priority: 2, pieces: 3, weight: 10, cube: 1, revenue: 25,
        timeWindows: [{ from: 600, to: 720 }], custom: [{ name: 'Gate', value: '12' }],
      },
    })
  })
})

describe('what the routes know about contacts', () => {
  const on = (base: Route, id: string, date: string, ...statuses: VisitStatus[]): Route => ({
    ...base, id, date,
    destinations: [base.destinations[0], ...statuses.map((visitStatus, i) => ({ ...createDestination(100 + i, 'x', 'y', 29, -95), contactId: 7, visitStatus }))],
  })
  const [base] = createMockRoutes('2026-12-07', 1)

  it('counts routes and visits, and keeps the latest of each', () => {
    const routes = [on(base, 'r1', '2026-12-01', 'done', 'failed'), on(base, 'r2', '2026-12-03', 'done'), on(base, 'r3', '2026-12-09', 'pending'), base]
    expect(visitsOf(routes).get(7)).toEqual({ routes: 3, visits: 2, lastVisit: '2026-12-03', lastRoute: { id: 'r3', name: base.name, date: '2026-12-09' } })
    expect(visitsOf(routes).size).toBe(1)
  })
})

describe('searching the address book', () => {
  it.each(['cafe', 'MAIN st', 'north', 'ann lee', '555 0100', '@example', 'c-7', 'gate', '12'])('finds by %s', (query) => {
    expect(matchesContact(ann, query)).toBe(true)
  })
  it('says no to what the contact does not hold', () => {
    expect(matchesContact(ann, 'oak')).toBe(false)
    expect(matchesContact(ann, '  ')).toBe(true)
  })
})
