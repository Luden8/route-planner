import { describe, expect, it } from 'vitest'
import { createMockRoutes } from '../testing'
import { isReported } from './math'
import type { Route } from './types'
import { REPORTED_STOP, applyEdit, applyStatus, applyVisitStatus, cancelDispatch, dispatchBlocker, dispatchRoute, editBlocker, erasesVisits, makeStartBlocker, windowsBlocker } from './rules'

const TODAY = '2026-12-07'
const routes = createMockRoutes(TODAY)
const started = routes.find((r) => r.status === 'started')!
const open: Route = { ...routes.find((r) => r.status === 'planned' && r.driver && r.vehicle)!, locked: false, dispatchedAt: null }

describe('lock', () => {
  const locked = { ...open, locked: true }

  it('rejects edits of the plan', () => {
    expect(applyEdit(locked, { name: 'Other' })).toBe(locked)
    expect(applyEdit(locked, { destinations: [] })).toBe(locked)
    expect(applyEdit(locked, { facility: 'Facility 0002', driver: 'Driver 0001' })).toBe(locked)
  })

  it('leaves open who the route is for, and dispatching', () => {
    expect(applyEdit(locked, { facility: 'Facility 0002', customer: null })).toMatchObject({ facility: 'Facility 0002', customer: null })
    expect(dispatchRoute(locked, TODAY)).toMatchObject({ dispatchedAt: TODAY, locked: true })
  })

  it('still allows a status change', () => {
    expect(applyStatus(locked, 'started').status).toBe('started')
  })
})

describe('dispatch', () => {
  it('needs a user and a vehicle', () => {
    expect(dispatchBlocker({ ...open, driver: null })).toBe('Assign a user first')
    expect(dispatchBlocker({ ...open, vehicle: null })).toBe('Assign a vehicle first')
  })

  it('does not lock the route and can be cancelled', () => {
    const sent = dispatchRoute(open, TODAY)
    expect(sent).toMatchObject({ dispatchedAt: TODAY, locked: false })
    expect(cancelDispatch(sent)).toMatchObject({ dispatchedAt: null, locked: false })
  })

  it('does not let a dispatched route lose its user or vehicle', () => {
    const unlocked = dispatchRoute(open, TODAY)
    expect(applyEdit(unlocked, { driver: null })).toBe(unlocked)
    expect(applyEdit(unlocked, { vehicle: null })).toBe(unlocked)
    expect(applyEdit(unlocked, { driver: 'Driver 0004' }).driver).toBe('Driver 0004')
  })
})

describe('visited destinations', () => {
  const unlocked = { ...started, locked: false }
  const reported = unlocked.destinations.find(isReported)!
  const pending = unlocked.destinations.find((d) => !d.isDepot && !isReported(d))!
  const without = (id: number) => unlocked.destinations.filter((d) => d.id !== id)

  it('cannot be removed, unlike pending ones', () => {
    expect(editBlocker(unlocked, { destinations: without(reported.id) })).toBe(REPORTED_STOP)
    expect(applyEdit(unlocked, { destinations: without(pending.id) }).destinations).toHaveLength(unlocked.destinations.length - 1)
  })

  it('lose their marks only through Planned, which asks first', () => {
    expect(erasesVisits(unlocked, 'planned')).toBe(true)
    expect(erasesVisits(unlocked, 'paused')).toBe(false)
    expect(erasesVisits(open, 'planned')).toBe(false)
    expect(applyStatus(unlocked, 'planned').destinations.some(isReported)).toBe(false)
  })
})

describe('visit status', () => {
  const stop = open.destinations[1]
  const status = (r: typeof open) => r.destinations[1].visitStatus

  it('is reported even on a locked route, and the first report starts a planned one', () => {
    const next = applyVisitStatus({ ...open, status: 'planned', locked: true }, stop.id, 'failed')
    expect([next.status, status(next)]).toEqual(['started', 'failed'])
    expect(applyVisitStatus(open, open.destinations[0].id, 'done')).toBe(open)
  })

  it('survives completing, and a pending stop reopens a completed route', () => {
    const completed = applyStatus(applyVisitStatus(open, stop.id, 'skipped'), 'completed')
    expect(status(completed)).toBe('skipped')
    expect(completed.destinations[2].visitStatus).toBe('done')
    expect(applyVisitStatus(completed, stop.id, 'pending').status).toBe('started')
  })
})

describe('time windows', () => {
  it('are up to two, in order, without overlapping', () => {
    expect(windowsBlocker([{ from: 600, to: 660 }, { from: 700, to: 760 }])).toBeNull()
    expect(windowsBlocker([{ from: 600, to: 600 }])).toBe('A time window must end after it starts')
    expect(windowsBlocker([{ from: 600, to: 700 }, { from: 650, to: 800 }])).toBe('Time windows must follow each other without overlapping')
  })

  it('keep their destination from becoming the start', () => {
    const windowed = { ...open.destinations[1], timeWindows: [{ from: 600, to: 660 }] }
    expect(makeStartBlocker(open, windowed)).toBe('A destination with time windows cannot be the start')
  })
})
