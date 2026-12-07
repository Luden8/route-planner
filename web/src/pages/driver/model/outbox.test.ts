import { describe, expect, it } from 'vitest'
import { createMockRoutes } from '@/entities/route/testing'
import { ApiError } from '@/shared/api'
import { withReports, worthRetrying, type Report } from './outbox'

const route = createMockRoutes('2026-12-07').find((r) => r.status === 'planned')!
const [, first] = route.destinations

describe('reports waiting to be sent', () => {
  it('show on the route as if they had arrived, a note only once', () => {
    const waiting: Report[] = [
      { kind: 'visit', routeId: route.id, stopId: first.id, status: 'done', times: { arrivedAt: 600, departedAt: 610 } },
      { kind: 'note', routeId: route.id, stopId: first.id, text: 'left at the door' },
      { kind: 'note', routeId: route.id, stopId: first.id, text: 'left at the door' },
      { kind: 'status', routeId: 'another', status: 'completed' },
    ]
    const [shown] = withReports([route], waiting)
    expect(shown.status).toBe('started')
    expect(shown.destinations[1]).toMatchObject({ visitStatus: 'done', arrivedAt: 600 })
    expect(shown.destinations[1].notes.filter((n) => n.text === 'left at the door')).toHaveLength(1)
  })

  it('are kept unless the server refused them for good', () => {
    expect(worthRetrying(new TypeError('Failed to fetch'))).toBe(true)
    expect(worthRetrying(new ApiError('Internal error', 500))).toBe(true)
    expect(worthRetrying(new ApiError('Log in first', 401))).toBe(true)
    expect(worthRetrying(new ApiError('Route not found', 404))).toBe(false)
    expect(worthRetrying(new ApiError('The driver cannot leave before arriving', 409))).toBe(false)
  })
})
