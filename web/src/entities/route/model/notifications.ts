// What customers are told about their stop: the events that call for a message, the variables a message
// can hold, and what became of each message. The server writes the messages; the names are here.
import type { NotificationChannel, NotificationEvent, NotificationRecord } from './types'

export const NOTIFICATION_EVENTS: Record<NotificationEvent, string> = {
  scheduled: 'Scheduled',
  'next-stop': 'Next Stop',
  'geofence-entered': 'Geofence Entered',
  'geofence-left': 'Geofence Left',
  completed: 'Completed',
  skipped: 'Skipped',
  failed: 'Failed',
}

/** What makes each one go out, in a few words. */
export const NOTIFICATION_WHEN: Record<NotificationEvent, string> = {
  scheduled: 'The route is dispatched',
  'next-stop': 'The stop is the next one to visit',
  'geofence-entered': 'The driver is found at the stop from the positions',
  'geofence-left': 'The driver is found to have left the stop',
  completed: 'The stop is marked Done',
  skipped: 'The stop is marked Skipped',
  failed: 'The stop is marked Failed',
}

export const NOTIFICATION_CHANNELS: Record<NotificationChannel, string> = { sms: 'SMS', email: 'Email' }

export const NOTIFICATION_STATUS: Record<NotificationRecord['status'], string> = {
  recorded: 'Recorded',
  'no-recipient': 'No recipient',
  'outside-hours': 'Outside sending hours',
}

/** The variables of a message, as the server knows them; `custom_fields.<name>` is a field of the stop. */
export const VARIABLES = [
  'name', 'first_name', 'last_name', 'email', 'phone', 'address', 'alias',
  'order_no', 'tracking_number', 'invoice_no', 'reference_no', 'sequence_no',
  'weight', 'cost', 'cube', 'pieces', 'revenue',
  'arrival_time_formatted', 'arrival_date_formatted', 'projected_eta_time_formatted', 'time_window_start', 'time_window_end',
  'now_date', 'now_time_formatted', 'driver_name', 'route_name', 'tracking_link', 'driver_rating_short_link',
] as const

export const MAX_TEXT = 1000
export const MAX_SUBJECT = 200

const variable = /\{\{\s*([A-Za-z0-9_.]+)\s*\}\}/g

/** The variables written in the text that no message can fill. */
export function unknownVariables(text: string): string[] {
  const known = (name: string) => (VARIABLES as readonly string[]).includes(name) || (name.startsWith('custom_fields.') && name.length > 'custom_fields.'.length)
  return [...new Set([...text.matchAll(variable)].map((m) => m[1]).filter((name) => !known(name)))]
}

/** Minutes from midnight as "08:00". */
export const hoursText = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
