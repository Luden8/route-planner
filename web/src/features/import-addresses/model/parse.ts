// From the cells of a file to destinations that can be added.
import { MAX_PAIR_LABEL, MAX_SKILLS, MAX_SKILL_LEN, MAX_WINDOWS, MAX_WINDOW_DAYS, parseSkills, STOP_TYPE_LABELS, windowsBlocker, type StopPatch, type StopType, type TimeWindow } from '@/entities/route'
import { parsePoint } from '@/shared/lib'

/** What a column can hold, with the headings that are recognized by themselves. */
export const FIELDS = {
  alias: ['Alias', 'alias', 'name', 'destination', 'destination name'],
  address: ['Address', 'address', 'street', 'street address', 'full address', 'address 1'],
  city: ['City', 'city', 'town'],
  state: ['State', 'state'],
  zip: ['ZIP', 'zip', 'zip code', 'postal code', 'postcode'],
  lat: ['Latitude', 'lat', 'latitude'],
  lng: ['Longitude', 'lng', 'lon', 'long', 'longitude'],
  stopType: ['Type', 'type', 'stop type', 'service category'],
  serviceType: ['Service Type', 'service type'],
  service: ['Service Time, min', 'service time', 'service time, min', 'service time (min)', 'service minutes'],
  windows: ['Time Windows', 'time windows', 'time window'],
  windowFrom: ['Window From', 'window from', 'window start', 'time window start'],
  windowTo: ['Window To', 'window to', 'window end', 'time window end'],
  customerName: ['Customer', 'customer', 'customer name', 'contact'],
  firstName: ['First Name', 'first name'],
  lastName: ['Last Name', 'last name'],
  group: ['Group', 'group', 'group id', 'address group'],
  phone: ['Phone', 'phone', 'phone number'],
  email: ['Email', 'email', 'e-mail'],
  orderNo: ['Order ID', 'order id', 'order', 'order no', 'order number'],
  weight: ['Weight', 'weight'],
  cube: ['Cube', 'cube', 'volume'],
  pieces: ['Pieces', 'pieces', 'quantity', 'qty'],
  revenue: ['Revenue', 'revenue'],
  cost: ['Cost', 'cost'],
  priority: ['Priority', 'priority'],
  pickup: ['Pickup', 'pickup', 'pick up', 'pickup id'],
  skills: ['Required Skills', 'required skills', 'skills', 'required skill'],
  dropoff: ['Dropoff', 'dropoff', 'drop off', 'drop-off', 'dropoff id'],
  scheduled: ['Scheduled For', 'scheduled for', 'scheduled', 'scheduled date', 'schedule', 'date', 'delivery date'],
  note: ['Notes', 'notes', 'note', 'instructions', 'comment'],
} as const
export type Field = keyof typeof FIELDS
export const FIELD_NAMES = Object.keys(FIELDS) as Field[]

/** Which column holds each field. */
export type Mapping = Partial<Record<Field, number>>

const plain = (heading: string) => heading.toLowerCase().replace(/[_\s]+/g, ' ').trim()

export function guessMapping(headings: string[]): Mapping {
  const mapping: Mapping = {}
  for (const field of FIELD_NAMES) {
    const [, ...names] = FIELDS[field]
    const at = headings.findIndex((h) => (names as readonly string[]).includes(plain(h)))
    if (at >= 0) mapping[field] = at
  }
  return mapping
}

/** "9", "9:30", "09:30 PM", "5pm" as minutes from midnight, or null. */
export function parseTime(text: string): number | null {
  const found = /^(\d{1,2})(?::(\d{2}))?\s*([ap])?\.?m?\.?$/i.exec(text.trim())
  if (!found) return null
  const [, h, m = '0', half] = found
  let hours = Number(h)
  if (half) {
    if (hours < 1 || hours > 12) return null
    hours = (hours % 12) + (half.toLowerCase() === 'p' ? 12 : 0)
  }
  const minutes = Number(m)
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null
}

/** "9:30 AM", or "Day 1 9:30 AM" for a later day; without a day it is `fallback`'s. Null when it is no time. */
function parseDayTime(text: string, fallback = 0): number | null {
  const found = /^\s*day\s*(\d+)\s+(.+)$/i.exec(text)
  const time = parseTime(found ? found[2] : text)
  const day = found ? Number(found[1]) : fallback
  return time === null || day >= MAX_WINDOW_DAYS ? null : day * 1440 + time
}

/** "10:00 AM – 11:00 AM, 1pm-3pm, Day 1 9am-12pm", or null when any part is not a window. The end takes the day of the start. */
export function parseWindows(text: string): TimeWindow[] | null {
  const windows = text.split(',').map((part) => {
    const [first, second, rest] = part.split(/[–—-]/)
    if (second === undefined || rest !== undefined) return null
    const from = parseDayTime(first)
    const to = from === null ? null : parseDayTime(second, Math.floor(from / 1440))
    return from === null || to === null ? null : { from, to }
  })
  return windows.every((w) => w !== null) && windows.length <= MAX_WINDOWS ? windows : null
}

/** "2026-12-20" or "12/20/2026" as year-month-day, or null when it is no day. */
export function parseDay(text: string): string | null {
  const found = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text.trim()) ?? /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim())
  if (!found) return null
  const iso = found[1].length === 4
  const [year, month, day] = iso ? [found[1], found[2], found[3]] : [found[3], found[1], found[2]]
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  const valid = date.getUTCFullYear() === Number(year) && date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day)
  return valid ? `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}` : null
}

export interface Draft {
  /** Line of the file, the heading being the first. */
  row: number
  alias: string
  /** The name the file gives, empty when it gives none. */
  name: string
  person: { firstName: string; lastName: string }
  group: string
  address: string
  /** What to search for when the file has no coordinates. */
  query: string
  point: { lat: number; lng: number } | null
  details: StopPatch
  /** The day an order is for, empty when the file gives none. */
  scheduledFor: string
  note: string
  /** What the file says that could not be understood and is left out. */
  problems: string[]
}

const NUMBERS = ['weight', 'cube', 'pieces', 'revenue', 'cost', 'priority'] as const

export function toDrafts(rows: string[][], mapping: Mapping): Draft[] {
  const [headings = [], ...lines] = rows
  const order = headings.indexOf('#')
  return lines.flatMap((cells, i) => {
    const get = (field: Field) => (mapping[field] === undefined ? '' : (cells[mapping[field]!] ?? '').trim())
    // Our own export lists the start as number 0; a new route has a start of its own.
    if (order >= 0 && cells[order] === '0' && get('alias') === 'Start') return []

    const problems: string[] = []
    const details: StopPatch = {}
    const address = get('address')
    const query = [address, get('city'), get('state'), get('zip')].filter(Boolean).join(', ')

    let point: Draft['point'] = null
    if (get('lat') || get('lng')) {
      point = parsePoint(`${get('lat')}, ${get('lng')}`)
      if (!point) problems.push('coordinates')
    }

    const type = get('stopType')
    if (type) {
      const known = (Object.keys(STOP_TYPE_LABELS) as StopType[]).find((k) => plain(k) === plain(type) || plain(STOP_TYPE_LABELS[k]) === plain(type))
      if (known) details.stopType = known
      else problems.push('type')
    }

    // The line is one end of a pair: the pickup and its drop-off name the same label.
    const [pickup, dropoff] = [get('pickup'), get('dropoff')]
    if (pickup && dropoff) problems.push('pickup and drop-off in one line')
    else if (pickup || dropoff) {
      if ((pickup || dropoff).length <= MAX_PAIR_LABEL) {
        details.stopType = pickup ? 'PICKUP' : 'DELIVERY'
        details.pair = pickup || dropoff
      } else problems.push('pair label')
    }

    const skills = get('skills')
    if (skills) {
      const named = skills.split(/[,;\n]/).map((n) => n.trim()).filter(Boolean)
      if (named.some((n) => n.length > MAX_SKILL_LEN) || new Set(named.map((n) => n.toLowerCase())).size > MAX_SKILLS) problems.push('skills')
      else details.skills = parseSkills(skills)
    }

    const service = get('service')
    if (service) {
      if (Number(service) >= 0 && Number(service) <= 1440) details.serviceSeconds = Math.round(Number(service) * 60)
      else problems.push('service time')
    }

    const combined = get('windows') || (get('windowFrom') || get('windowTo') ? `${get('windowFrom')}-${get('windowTo')}` : '')
    if (combined) {
      const windows = parseWindows(combined)
      if (windows && !windowsBlocker(windows)) details.timeWindows = windows
      else problems.push('time window')
    }

    for (const field of NUMBERS) {
      const value = get(field)
      if (!value) continue
      const number = Number(value.replace(/[$,\s]/g, ''))
      if (Number.isFinite(number) && number >= 0) details[field] = field === 'priority' ? Math.round(number) : number
      else problems.push(field)
    }
    for (const field of ['customerName', 'phone', 'email', 'orderNo', 'serviceType'] as const) {
      if (get(field)) details[field] = get(field).slice(0, 500)
    }

    let scheduledFor = ''
    if (get('scheduled')) {
      const day = parseDay(get('scheduled'))
      if (day) scheduledFor = day
      else problems.push('scheduled date')
    }

    const person = { firstName: get('firstName').slice(0, 500), lastName: get('lastName').slice(0, 500) }
    const full = [person.firstName, person.lastName].filter(Boolean).join(' ')
    if (full && !details.customerName) details.customerName = full.slice(0, 500)

    return [{
      name: get('alias').slice(0, 200),
      person,
      group: get('group').slice(0, 500),
      row: i + 2,
      alias: (get('alias') || `Destination ${i + 1}`).slice(0, 200),
      address: query,
      query,
      point,
      details,
      scheduledFor,
      note: get('note').slice(0, 2000),
      problems,
    }]
  })
}
