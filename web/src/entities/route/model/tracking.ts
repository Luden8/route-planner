import { formatTime } from '@/shared/lib'
import type { TrackedOrder, TrackedStatus, TrackingPageSettings } from './types'

/** What the tracking page says of an order. */
export const TRACKED_STATUS: Record<TrackedStatus, string> = {
  preparing: 'Preparing',
  'on-its-way': 'On Its Way',
  done: 'Done',
  'not-delivered': 'Not Delivered',
}

export const TRACKED_HELP: Record<TrackedStatus, string> = {
  preparing: 'The route has not started yet.',
  'on-its-way': 'The driver has started the route.',
  done: 'The order was delivered.',
  'not-delivered': 'The driver could not deliver the order.',
}

/** The things of an order the page may show, by their name on the server. */
export const ORDER_FIELDS: Record<string, string> = {
  order_no: 'Order No',
  invoice_no: 'Invoice No',
  reference_no: 'Reference No',
  customer_name: 'Customer',
  alias: 'Alias',
  service_type: 'Service Type',
  pieces: 'Pieces',
  weight: 'Weight',
  cube: 'Cube',
}

export const CUSTOM_FIELD_PREFIX = 'custom_fields.'

export const GALLERY_MODES: Record<TrackingPageSettings['gallery'], string> = {
  off: 'Off',
  all: 'All Images',
  first: 'First Image',
  last: 'Last Image',
}

export const MAX_TRACKING_PHONE = 40
export const MAX_ORDER_TITLE = 100

/** The name of a field as the page shows it. */
export function orderFieldLabel(key: string): string {
  return ORDER_FIELDS[key] ?? key.slice(CUSTOM_FIELD_PREFIX.length)
}

/** The address a customer opens to follow the order. */
export function trackingLink(number: string, origin: string): string {
  return `${origin}/#/track/${encodeURIComponent(number)}`
}

/** The expected arrival: a time, or a window when the team pads it; empty once the stop is visited. */
export function arrivalText(order: Pick<TrackedOrder, 'from' | 'to'>): string {
  if (order.from === undefined) return ''
  if (order.to === undefined || order.to === order.from) return formatTime(order.from)
  return `${formatTime(order.from)} – ${formatTime(order.to)}`
}

/** "30 minutes", "2 hours", "1 hour 30 minutes" for a length of time the settings are given in. */
export function spanText(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`
  return [h > 0 && part(h, 'hour'), m > 0 && part(m, 'minute')].filter(Boolean).join(' ') || '0 minutes'
}
