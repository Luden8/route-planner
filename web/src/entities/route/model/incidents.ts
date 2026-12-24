// Safety incidents found in the positions a driver's phone reported: driving too fast, braking or
// accelerating hard, standing still away from every stop. Route4Me takes them from telematics
// devices and cameras; we have only the phone, so the rules are ours and the office can change them.
import { metersBetween } from './territories'
import type { Fix, Route } from './types'

export const INCIDENT_TYPES = {
  speeding: 'Speeding',
  'harsh-braking': 'Harsh Braking',
  'harsh-acceleration': 'Harsh Acceleration',
  idling: 'Idling',
} as const
export type IncidentType = keyof typeof INCIDENT_TYPES

export const SEVERITIES = ['high', 'medium', 'low'] as const
export type Severity = (typeof SEVERITIES)[number]
export const SEVERITY_LABELS: Record<Severity, string> = { high: 'High', medium: 'Medium', low: 'Low' }
/** The colours of the pins: red, orange and yellow. */
export const SEVERITY_COLORS: Record<Severity, string> = { high: '#dc2626', medium: '#ea580c', low: '#eab308' }

export interface IncidentRules {
  /** Faster than this is speeding. */
  speedLimitKmh: number
  /** Speed lost between two reports, per second, from which braking is harsh. */
  harshBraking: number
  harshAcceleration: number
  /** Standing still this long away from the stops is idling. */
  idleMinutes: number
}

/** A phone reports about every quarter of a minute, so the braking is an average over that time. */
export const DEFAULT_RULES: IncidentRules = { speedLimitKmh: 90, harshBraking: 2, harshAcceleration: 2, idleMinutes: 10 }

export const RULE_LIMITS = {
  speedLimitKmh: { min: 20, max: 200 },
  harshBraking: { min: 0.5, max: 10 },
  harshAcceleration: { min: 0.5, max: 10 },
  idleMinutes: { min: 1, max: 240 },
} as const

export const rulesValid = (rules: IncidentRules) =>
  (Object.keys(RULE_LIMITS) as (keyof IncidentRules)[]).every((key) => rules[key] >= RULE_LIMITS[key].min && rules[key] <= RULE_LIMITS[key].max)

/** Two reports further apart than this say nothing about braking: the phone was out of reach. */
export const MAX_GAP = 30
/** A stop within this many metres explains standing still. */
export const NEAR_STOP = 200
/** Slower than this is standing still. */
const STILL_KMH = 1

export interface Incident {
  /** The same for the same event whenever it is found again: the route, the type and the second. */
  id: string
  routeId: string
  routeName: string
  /** The route date. */
  date: string
  driver: string | null
  vehicle: string | null
  type: IncidentType
  severity: Severity
  /** From midnight of the route date. */
  second: number
  /** Seconds. */
  duration: number
  /** The top speed of speeding, the speed before braking or after accelerating, 0 when idling. */
  speedKmh: number
  lat: number
  lng: number
}

export const incidentId = (routeId: string, type: IncidentType, second: number) => `${routeId}:${type}:${second}`

/** `id` as a route, a type and a second; null when it is not one. */
export function parseIncidentId(id: string): { routeId: string; type: IncidentType; second: number } | null {
  const [routeId, type, second, ...rest] = id.split(':')
  if (!routeId || rest.length > 0 || !(type in INCIDENT_TYPES) || !/^\d+$/.test(second ?? '')) return null
  return { routeId, type: type as IncidentType, second: Number(second) }
}

/** How hard it was against the line of the rule: the report says half as much again, or twice as much. */
const bySize = (size: number, rule: number): Severity => (size >= rule * 2 ? 'high' : size >= rule * 1.5 ? 'medium' : 'low')

/** Over the limit by 30 km/h is high, by 15 medium. */
const bySpeed = (over: number): Severity => (over >= 30 ? 'high' : over >= 15 ? 'medium' : 'low')

/** Standing for twice as long as the rule says is medium, four times high. */
const byWait = (seconds: number, rule: number): Severity => (seconds >= rule * 4 ? 'high' : seconds >= rule * 2 ? 'medium' : 'low')

/** What went wrong on a route, in the order it happened. */
export function incidentsOf(route: Route, fixes: Fix[], rules: IncidentRules = DEFAULT_RULES): Incident[] {
  const found: Incident[] = []
  const add = (type: IncidentType, severity: Severity, at: Fix, duration: number, speedKmh: number) =>
    found.push({
      id: incidentId(route.id, type, at.second),
      routeId: route.id,
      routeName: route.name,
      date: route.date,
      driver: route.driver,
      vehicle: route.vehicle,
      type,
      severity,
      second: at.second,
      duration,
      speedKmh,
      lat: at.lat,
      lng: at.lng,
    })
  const sorted = [...fixes].sort((a, b) => a.second - b.second)

  // Speeding: a run of reports above the limit is one incident.
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].speedKmh <= rules.speedLimitKmh) continue
    let end = i
    while (end + 1 < sorted.length && sorted[end + 1].speedKmh > rules.speedLimitKmh && sorted[end + 1].second - sorted[end].second <= MAX_GAP) end++
    const run = sorted.slice(i, end + 1)
    const top = run.reduce((a, b) => (b.speedKmh > a.speedKmh ? b : a))
    add('speeding', bySpeed(top.speedKmh - rules.speedLimitKmh), run[0], run[run.length - 1].second - run[0].second, top.speedKmh)
    i = end
  }

  // Braking and accelerating hard: the change of speed between two reports.
  for (let i = 0; i + 1 < sorted.length; i++) {
    const [a, b] = [sorted[i], sorted[i + 1]]
    const seconds = b.second - a.second
    if (seconds <= 0 || seconds > MAX_GAP) continue
    const lost = (a.speedKmh - b.speedKmh) / 3.6 / seconds
    if (lost >= rules.harshBraking) add('harsh-braking', bySize(lost, rules.harshBraking), a, seconds, a.speedKmh)
    const gained = -lost
    if (gained >= rules.harshAcceleration) add('harsh-acceleration', bySize(gained, rules.harshAcceleration), a, seconds, b.speedKmh)
  }

  // Idling: a run of reports of standing still, long enough, away from every stop.
  const wait = rules.idleMinutes * 60
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].speedKmh >= STILL_KMH) continue
    let end = i
    while (end + 1 < sorted.length && sorted[end + 1].speedKmh < STILL_KMH && sorted[end + 1].second - sorted[end].second <= MAX_GAP * 10) end++
    const [first, last] = [sorted[i], sorted[end]]
    const seconds = last.second - first.second
    const atAStop = route.destinations.some((d) => metersBetween(d, first) <= NEAR_STOP)
    if (seconds >= wait && !atAStop) add('idling', byWait(seconds, wait), first, seconds, 0)
    i = end
  }
  return found.sort((a, b) => a.second - b.second || a.type.localeCompare(b.type))
}

export interface IncidentFilters {
  severities: Severity[]
  types: IncidentType[]
  /** Seconds; null is no limit. */
  minDuration: number | null
  maxDuration: number | null
  vehicle: string
  driver: string
  route: string
}

export const NO_INCIDENT_FILTERS: IncidentFilters = { severities: [], types: [], minDuration: null, maxDuration: null, vehicle: '', driver: '', route: '' }

/** An empty list of severities or types means every one. */
export function filterIncidents(incidents: Incident[], f: IncidentFilters): Incident[] {
  const needle = f.route.trim().toLowerCase()
  return incidents.filter(
    (i) =>
      (f.severities.length === 0 || f.severities.includes(i.severity)) &&
      (f.types.length === 0 || f.types.includes(i.type)) &&
      (f.minDuration === null || i.duration >= f.minDuration) &&
      (f.maxDuration === null || i.duration <= f.maxDuration) &&
      (!f.vehicle || i.vehicle === f.vehicle) &&
      (!f.driver || i.driver === f.driver) &&
      (!needle || i.routeName.toLowerCase().includes(needle) || i.routeId.toLowerCase() === needle),
  )
}

export const INCIDENT_GROUPS = { none: 'None', severity: 'Severity', type: 'Incident Type', vehicle: 'Vehicle', driver: 'Driver' } as const
export type IncidentGrouping = keyof typeof INCIDENT_GROUPS

const NONE = '(none)'
const groupName = (i: Incident, by: IncidentGrouping) =>
  by === 'severity' ? SEVERITY_LABELS[i.severity] : by === 'type' ? INCIDENT_TYPES[i.type] : by === 'vehicle' ? (i.vehicle ?? NONE) : by === 'driver' ? (i.driver ?? NONE) : ''

/** The incidents in groups, the biggest first; severities from high to low. */
export function groupIncidents(incidents: Incident[], by: IncidentGrouping): { name: string; incidents: Incident[] }[] {
  if (by === 'none') return [{ name: '', incidents }]
  const groups = new Map<string, Incident[]>()
  for (const i of incidents) groups.set(groupName(i, by), [...(groups.get(groupName(i, by)) ?? []), i])
  const rows = [...groups].map(([name, list]) => ({ name, incidents: list }))
  const rank = (name: string) => SEVERITIES.findIndex((s) => SEVERITY_LABELS[s] === name)
  return rows.sort((a, b) => (by === 'severity' ? rank(a.name) - rank(b.name) : b.incidents.length - a.incidents.length || a.name.localeCompare(b.name)))
}

/** Where the vehicle was `second`, between the two reports around it. */
export function positionAt(fixes: Fix[], second: number): Fix | null {
  if (fixes.length === 0) return null
  if (second <= fixes[0].second) return fixes[0]
  const last = fixes[fixes.length - 1]
  if (second >= last.second) return last
  const next = fixes.findIndex((f) => f.second >= second)
  const [a, b] = [fixes[next - 1], fixes[next]]
  const t = (second - a.second) / (b.second - a.second)
  return { second, lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t, speedKmh: a.speedKmh + (b.speedKmh - a.speedKmh) * t }
}

/** How long a replay shows of the time before the incident and after it, in seconds. */
export const REPLAY_AROUND = 180
/** Real seconds of a replay stand for this many seconds of the drive, at the speed 1×. */
export const REPLAY_PACE = 6
export const REPLAY_SPEEDS = [0.25, 0.5, 1, 2] as const
/** The moments around the incident that the slow motion covers, in seconds. */
export const SLOW_MOTION_AROUND = 15
export const SLOW_MOTION_FACTOR = 0.25

/** The part of the drive a replay shows. */
export function replayWindow(incident: Pick<Incident, 'second' | 'duration'>, fixes: Fix[]): { from: number; to: number } {
  const first = fixes[0]?.second ?? incident.second
  const last = fixes[fixes.length - 1]?.second ?? incident.second
  return { from: Math.max(first, incident.second - REPLAY_AROUND), to: Math.min(last, incident.second + incident.duration + REPLAY_AROUND) }
}

/** How much of the drive passes in one second of the replay: slower around the incident when the slow motion is on. */
export function replayRate(speed: number, second: number, incident: Pick<Incident, 'second' | 'duration'>, slowMotion: boolean): number {
  const near = second >= incident.second - SLOW_MOTION_AROUND && second <= incident.second + incident.duration + SLOW_MOTION_AROUND
  return REPLAY_PACE * speed * (slowMotion && near ? SLOW_MOTION_FACTOR : 1)
}

/** Seconds as "12 s" or "4 min 05 s". */
export function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds} s`
  return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`
}

/** A second of the day as "10:00:15 AM". */
export function formatClock(second: number): string {
  const whole = Math.floor(second)
  const [h, m, s] = [Math.floor(whole / 3600) % 24, Math.floor(whole / 60) % 60, whole % 60]
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(h % 12 || 12)}:${pad(m)}:${pad(s)} ${h < 12 ? 'AM' : 'PM'}`
}
