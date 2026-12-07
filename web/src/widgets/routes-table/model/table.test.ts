import { describe, expect, it } from 'vitest'
import { createMockRoutes } from '@/entities/route/testing'
import { flattenGroups, groupRoutes, sortRoutes, type GroupBy } from './table'

const TODAY = '2026-12-07'
const routes = createMockRoutes(TODAY)

describe('table rows', () => {
  it('puts the most recently created route first, whatever its start date', () => {
    const old = { ...routes[routes.length - 1], id: 'fresh', createdAt: '2027-01-01T00:00' }
    expect(sortRoutes([...routes, old], { key: 'created', dir: -1 })[0].id).toBe('fresh')
  })

  it('flattens 1010 routes for the virtual table, grouped or not', () => {
    const many = createMockRoutes(TODAY, 1010)
    expect(many).toHaveLength(1010)
    expect(new Set(many.map((r) => r.id)).size).toBe(1010)
    for (const by of ['none', 'date', 'status', 'driver', 'vehicle'] as GroupBy[]) {
      const groups = groupRoutes(many, by)
      const items = flattenGroups(groups, new Set(), by !== 'none')
      const numbers = items.flatMap((i) => (i.kind === 'row' ? [i.number] : []))
      expect(numbers).toHaveLength(1010)
      expect(numbers[1009]).toBe(1010)
      // Each group adds a header and a sub-total row.
      expect(items).toHaveLength(1010 + (by === 'none' ? 0 : groups.length * 2))
      expect(new Set(items.map((i) => i.key)).size).toBe(items.length)
    }
  })

  it('hides rows of a collapsed group but keeps numbering', () => {
    const groups = groupRoutes(routes, 'date')
    const items = flattenGroups(groups, new Set([groups[0].key]), true)
    expect(items).toHaveLength(routes.length + groups.length * 2 - 1 - groups[0].routes.length)
    const first = items.find((i) => i.kind === 'row')!
    expect(first.kind === 'row' && first.number).toBe(groups[0].routes.length + 1)
  })

  it('groups by date, newest first, without losing routes', () => {
    const groups = groupRoutes(routes, 'date')
    expect(groups.reduce((n, g) => n + g.routes.length, 0)).toBe(routes.length)
    expect(groups.map((g) => g.key)).toEqual(groups.map((g) => g.key).sort().reverse())
  })
})
