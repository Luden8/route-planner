// Orders: how they are told apart in the list, and what they give to a destination.
import type { ImportStop } from '../api/routeApi'
import { BLANK_CONTACT, matchesContact, stopOf } from './contacts'
import type { NewOrder, Order, OrderStatus } from './types'

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  new: 'New', scheduled: 'Scheduled', routed: 'Routed', closed: 'Closed', failed: 'Failed', canceled: 'Canceled',
}

/** The lists the orders page offers, each of the orders in some of the states. */
export const ORDER_VIEWS: { key: string; label: string; has: OrderStatus[] }[] = [
  { key: 'open', label: 'Open', has: ['new', 'scheduled'] },
  { key: 'plan', label: 'Plan Routes', has: ['scheduled'] },
  { key: 'progress', label: 'In Progress', has: ['routed'] },
  { key: 'closed', label: 'Closed', has: ['closed'] },
  { key: 'failed', label: 'Failed', has: ['failed'] },
  { key: 'canceled', label: 'Canceled', has: ['canceled'] },
  { key: 'all', label: 'All Orders', has: ['new', 'scheduled', 'routed', 'closed', 'failed', 'canceled'] },
]

export const BLANK_ORDER: NewOrder = { contact: BLANK_CONTACT, scheduledFor: '' }

/** A failed order is tried again in a new route. */
export const canPlan = (o: Pick<Order, 'status'>) => o.status === 'scheduled' || o.status === 'failed'

/** What can still be changed: a closed order is done. */
export const isOpen = (o: Pick<Order, 'status'>) => o.status !== 'closed'

/** A destination made from an order. It is a copy that remembers the order. */
export function orderStop(o: Order): ImportStop {
  const { contactId: _, ...stop } = stopOf(o.contact)
  return { ...stop, orderId: o.id }
}

export function matchesOrder(o: Order, query: string): boolean {
  const wanted = query.trim().toLowerCase()
  return !wanted || String(o.id) === wanted || o.routeName.toLowerCase().includes(wanted) || matchesContact(o.contact, query)
}
