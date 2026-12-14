import { describe, expect, it } from 'vitest'
import { BLANK_CONTACT } from './contacts'
import { ORDER_VIEWS, canPlan, isOpen, matchesOrder, orderStop } from './orders'
import type { Order, OrderStatus } from './types'

const order = (id: number, status: OrderStatus, extra: Partial<Order> = {}): Order => ({
  id, status, scheduledFor: '2026-12-20', canceled: false, createdAt: '', routeId: '', routeName: '', routes: 0,
  contact: { ...BLANK_CONTACT, id, alias: `Order ${id}`, address: '1 Main St', lat: 29.8, lng: -95.4, weight: 3, firstName: 'Ann', phone: '555' },
  ...extra,
})

describe('orders', () => {
  it('makes a destination that remembers the order, not a contact', () => {
    const stop = orderStop(order(7, 'scheduled'))
    expect(stop).toMatchObject({ alias: 'Order 7', address: '1 Main St', lat: 29.8, lng: -95.4, orderId: 7, details: { weight: 3, phone: '555', customerName: 'Ann' } })
    expect(stop.contactId).toBeUndefined()
  })

  it('plans what is scheduled or failed, and changes all but what is closed', () => {
    const states: OrderStatus[] = ['new', 'scheduled', 'routed', 'closed', 'failed', 'canceled']
    expect(states.filter((status) => canPlan({ status }))).toEqual(['scheduled', 'failed'])
    expect(states.filter((status) => isOpen({ status }))).toEqual(['new', 'scheduled', 'routed', 'failed', 'canceled'])
  })

  it('puts every state in some list, and in All Orders', () => {
    const states: OrderStatus[] = ['new', 'scheduled', 'routed', 'closed', 'failed', 'canceled']
    for (const status of states) expect(ORDER_VIEWS.filter((v) => v.has.includes(status)).map((v) => v.key)).toContain('all')
    expect(ORDER_VIEWS.find((v) => v.key === 'open')!.has).toEqual(['new', 'scheduled'])
  })

  it('finds by number, route, address or person', () => {
    const o = order(12, 'routed', { routeName: 'North run' })
    for (const hit of ['12', 'north', 'main st', 'ann', '555', '']) expect(matchesOrder(o, hit)).toBe(true)
    for (const miss of ['99', 'south', 'bob']) expect(matchesOrder(o, miss)).toBe(false)
  })
})
