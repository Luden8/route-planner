import { Clock, Filter } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, type Route, type RouteEvent } from '@/entities/route'
import { formatDate, formatTime, toISODate } from '@/shared/lib'
import { inputClass } from '@/shared/ui'

/** The kinds of the server, grouped the way one looks for them. */
const FILTERS = {
  all: { label: 'All events', kinds: [] },
  visits: { label: 'Visits', kinds: ['visit', 'late', 'proof', 'sequence', 'geofence'] },
  stops: { label: 'Destinations', kinds: ['stops'] },
  notes: { label: 'Notes', kinds: ['note'] },
  messages: { label: 'Messages to the driver', kinds: ['voice'] },
  route: { label: 'Route changes', kinds: ['route', 'status', 'schedule', 'assignment', 'dispatch', 'lock', 'settings', 'share'] },
}

export function ActivityFeed({ route }: { route: Route }) {
  const [events, setEvents] = useState<RouteEvent[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState<keyof typeof FILTERS>('all')

  // The route is replaced when the server has answered a change, which is when there is news.
  useEffect(() => {
    let current = true
    api.events(route.id).then(
      (list) => current && (setEvents(list), setFailed(false)),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [route])

  if (failed) return <p role="alert" className="px-4 py-3 text-red-700">The history could not be loaded.</p>
  if (!events) return <p className="px-4 py-3 text-slate-400">Loading…</p>

  const kinds: string[] = FILTERS[filter].kinds
  const days = new Map<string, RouteEvent[]>()
  for (const e of events.filter((e) => !kinds.length || kinds.includes(e.kind))) {
    const day = toISODate(new Date(e.at))
    days.set(day, [...(days.get(day) ?? []), e])
  }
  return (
    <>
      <label className="flex items-center gap-2 border-b border-slate-200 px-4 py-2">
        <Filter className="size-4" />
        <select aria-label="Filter events" className={inputClass} value={filter} onChange={(e) => setFilter(e.target.value as keyof typeof FILTERS)}>
          {Object.entries(FILTERS).map(([key, f]) => <option key={key} value={key}>{f.label}</option>)}
        </select>
      </label>
      {days.size === 0 && <p className="px-4 py-3 text-slate-400">Nothing has happened yet.</p>}
      {[...days].map(([day, list]) => (
        <section key={day}>
          <h3 className="bg-slate-50 px-4 py-1.5 text-slate-500">{formatDate(day)}</h3>
          <ul>
            {list.map((e, i) => {
              const at = new Date(e.at)
              return (
                <li key={`${e.at}-${i}`} className="border-b border-slate-100 px-4 py-2">
                  <p className={e.kind === 'late' ? 'text-red-700' : 'text-slate-900'}>{e.text}</p>
                  <p className="flex items-center gap-1 text-xs text-slate-500"><Clock className="size-3" />{formatTime(at.getHours() * 60 + at.getMinutes())}{e.by && ` • ${e.by}`}</p>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </>
  )
}
