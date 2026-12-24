import { ArrowLeft, Radio } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  GROUPS, HEALTHY, LEVEL_LABELS, STATUS_LABELS, VISIT_LABELS, api, countStops, healthOf, levelOf, percent, unhealthy, watched, type ActivityEvent, type Grouping,
  type Level, type Ratio, type Route, useStore,
} from '@/entities/route'
import { formatDate, openRoute, toISODate } from '@/shared/lib'
import { Field, cx, inputClass } from '@/shared/ui'

const EVERY = 10_000
const PRIORITIES = { high: 'High', medium: 'Medium', low: 'Low' } as const
const LEVEL_STYLE: Record<Level, string> = {
  healthy: 'border-green-300 bg-green-50 text-green-800',
  'at-risk': 'border-amber-300 bg-amber-50 text-amber-800',
  critical: 'border-red-300 bg-red-50 text-red-800',
  none: 'border-slate-200 bg-white text-slate-500',
}
const panel = 'rounded-lg border border-slate-200 bg-white p-4 shadow-sm'

interface Snapshot {
  routes: Route[]
  events: ActivityEvent[]
  at: Date
}

/** The answers of the server for these days, asked again every few seconds. */
function useSnapshot(from: string, to: string, facility: string) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (to < from) return
    let current = true
    let timer: ReturnType<typeof setTimeout>
    const load = () =>
      Promise.all([api.list(), api.activity(from, to, facility || undefined)])
        .then(
          ([routes, events]) => current && (setSnapshot({ routes, events, at: new Date() }), setFailed(false)),
          () => current && setFailed(true),
        )
        .finally(() => {
          if (current) timer = setTimeout(load, EVERY)
        })
    void load()
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [from, to, facility])
  return { snapshot, failed }
}

/**
 * How the routes of some days are doing: the figures that say whether they are healthy, which routes are not,
 * what the drivers are up to, and what happened, the important things first.
 */
export function OperationsPage() {
  const { directory, today } = useStore()
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [facility, setFacility] = useState('')
  const [notStarted, setNotStarted] = useState(false)
  const [grouping, setGrouping] = useState<Grouping>('status')
  const { snapshot, failed } = useSnapshot(from, to, facility)
  const rangeError = to < from ? 'The last day is before the first' : null

  const now = snapshot ? snapshot.at.getHours() * 60 + snapshot.at.getMinutes() : 0
  const view = useMemo(() => {
    if (!snapshot) return null
    const all = watched(snapshot.routes, from, to, facility, true)
    const counted = watched(snapshot.routes, from, to, facility, notStarted)
    return { all, counted, health: healthOf(counted, today, now), weak: unhealthy(counted, today, now) }
  }, [snapshot, from, to, facility, notStarted, today, now])

  return (
    <main className="h-screen overflow-auto bg-slate-100 p-6 text-sm text-slate-700">
      <header className="mb-4 flex flex-wrap items-end gap-3">
        <a href="#/routes" aria-label="Back to routes" className="self-center rounded p-1.5 hover:bg-white"><ArrowLeft className="size-5" /></a>
        <h1 className="self-center text-2xl font-semibold text-slate-900">Operations Dashboard</h1>
        <Field label="Date Range"><input type="date" aria-label="From" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To"><input type="date" aria-label="To" className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label="Facility">
          <select className={inputClass} value={facility} onChange={(e) => setFacility(e.target.value)}>
            <option value="">All facilities</option>
            {directory.facilities.map((f) => <option key={f}>{f}</option>)}
          </select>
        </Field>
        <label className="flex items-center gap-2 pb-2">
          <input type="checkbox" checked={notStarted} onChange={(e) => setNotStarted(e.target.checked)} />
          Show Not Started
        </label>
        {rangeError && <span role="alert" className="pb-2 text-red-700">{rangeError}</span>}
        <div className="ml-auto flex items-center gap-3 pb-1">
          {snapshot && <span role="status" className="text-slate-500">Updated {snapshot.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>}
          <a href="#/live" className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 font-medium hover:bg-white"><Radio className="size-4" />Live</a>
        </div>
      </header>

      {failed && <p role="alert" className="mb-3 text-red-700">The figures could not be loaded; they are asked for again in a few seconds.</p>}
      {!view || !snapshot ? (
        !failed && <p className="text-slate-500">Loading…</p>
      ) : (
        <>
          <section aria-label="Health" className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tracker title="Performance Score" value={view.health.score} detail="Destinations, arrivals and sequence, weighed 50, 25 and 25" />
            <Tracker title="Destinations" value={percent(view.health.destinations)} ratio={view.health.destinations} detail="done of due" />
            <Tracker title="Arrival Time Adherence" value={percent(view.health.arrival)} ratio={view.health.arrival} detail="arrivals within their window" />
            <Tracker title="Continuous Sequence Adherence" value={percent(view.health.sequence)} ratio={view.health.sequence} detail="visits in their place" />
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <RoutesStatus routes={view.all} />
            <section aria-label="Destinations by Status" className={panel}>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">Destinations by {GROUPS[grouping]}</h2>
                <select aria-label="Group by" className={cx(inputClass, 'w-auto')} value={grouping} onChange={(e) => setGrouping(e.target.value as Grouping)}>
                  {Object.entries(GROUPS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </div>
              <Counts rows={countStops(view.all, grouping, (s) => VISIT_LABELS[s as keyof typeof VISIT_LABELS])} empty="There are no destinations on these days." />
            </section>
            <OrganizationHealth weak={view.weak} />
            <Feed events={snapshot.events} />
          </div>
        </>
      )}
    </main>
  )
}

function Tracker({ title, value, ratio, detail }: { title: string; value: number | null; ratio?: Ratio; detail: string }) {
  const level = levelOf(value)
  return (
    <section aria-label={title} className={cx('rounded-lg border p-4 shadow-sm', LEVEL_STYLE[level])}>
      <h2 className="font-medium">{title}</h2>
      <p className="my-1 text-3xl font-semibold">{value === null ? '–' : `${value}%`}</p>
      <p className="text-xs font-medium">{LEVEL_LABELS[level]}</p>
      <p className="mt-1 text-xs opacity-80">{ratio ? `${ratio.done} of ${ratio.total} ${detail}` : detail}</p>
    </section>
  )
}

function Counts({ rows, empty }: { rows: { name: string; count: number }[]; empty: string }) {
  const total = rows.reduce((sum, r) => sum + r.count, 0)
  if (total === 0) return <p className="text-slate-500">{empty}</p>
  return (
    <table className="w-full">
      <tbody>
        {rows.map((r) => (
          <tr key={r.name} className="border-b border-slate-100">
            <th scope="row" className="py-1 text-left font-normal">{r.name}</th>
            <td className="px-2 text-right font-medium text-slate-900">{r.count}</td>
            <td className="w-16 text-right text-slate-500">{Math.round((r.count * 100) / total)}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function RoutesStatus({ routes }: { routes: Route[] }) {
  const rows = Object.entries(STATUS_LABELS).map(([status, name]) => ({ name, count: routes.filter((r) => r.status === status).length }))
  return (
    <section aria-label="Routes Status" className={panel}>
      <h2 className="mb-2 font-semibold text-slate-900">Routes Status</h2>
      <Counts rows={rows} empty="There are no routes on these days." />
    </section>
  )
}

function OrganizationHealth({ weak }: { weak: ReturnType<typeof unhealthy> }) {
  return (
    <section aria-label="Organization Health" className={panel}>
      <h2 className="mb-2 font-semibold text-slate-900">Organization Health</h2>
      {weak.length === 0 ? (
        <p className="text-slate-500">Every route is healthy (from {HEALTHY}%).</p>
      ) : (
        <table className="w-full">
          <thead>
            <tr className="border-b border-slate-200 text-left">
              <th scope="col" className="py-1">Route</th>
              <th scope="col" className="px-2">User</th>
              <th scope="col" className="px-2 text-right">Score</th>
              <th scope="col" className="px-2">Health</th>
            </tr>
          </thead>
          <tbody>
            {weak.map(({ route, health }) => {
              const level = levelOf(health.score)
              return (
                <tr key={route.id} className="border-b border-slate-100">
                  <th scope="row" className="py-1 text-left font-medium">
                    <button type="button" onClick={() => openRoute(route.id)} className="text-left text-slate-900 hover:underline">{route.name}</button>
                  </th>
                  <td className="px-2">{route.driver ?? 'Unassigned'}</td>
                  <td className="px-2 text-right">{health.score}%</td>
                  <td className="px-2"><span className={cx('rounded border px-1.5 py-0.5 text-xs', LEVEL_STYLE[level])}>{LEVEL_LABELS[level]}</span></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}

function Feed({ events }: { events: ActivityEvent[] }) {
  const [priority, setPriority] = useState<'all' | keyof typeof PRIORITIES>('all')
  const [text, setText] = useState('')
  const needle = text.trim().toLowerCase()
  const shown = events.filter(
    (e) => (priority === 'all' || e.priority === priority) && (!needle || [e.text, e.routeName, e.driver ?? ''].some((s) => s.toLowerCase().includes(needle))),
  )
  return (
    <section aria-label="Activity Feed" className={panel}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-semibold text-slate-900">Activity Feed</h2>
        <select aria-label="Priority" className={cx(inputClass, 'w-auto')} value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)}>
          <option value="all">All priorities</option>
          {Object.entries(PRIORITIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <input aria-label="Filter events" placeholder="Filter" className={cx(inputClass, 'w-36')} value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      {shown.length === 0 && <p className="text-slate-500">Nothing has happened.</p>}
      <div className="max-h-[28rem] overflow-auto">
        {(Object.keys(PRIORITIES) as (keyof typeof PRIORITIES)[]).map((p) => {
          const group = shown.filter((e) => e.priority === p)
          if (group.length === 0) return null
          const days = [...new Set(group.map((e) => toISODate(new Date(e.at))))]
          return (
            <section key={p} aria-label={`${PRIORITIES[p]} priority`} className="mb-3">
              <h3 className={cx('mb-1 font-medium', p === 'high' ? 'text-red-700' : p === 'medium' ? 'text-amber-700' : 'text-slate-500')}>{PRIORITIES[p]}</h3>
              {days.map((day) => (
                <div key={day}>
                  <p className="bg-slate-50 px-2 py-0.5 text-xs text-slate-500">{formatDate(day)}</p>
                  <ul>
                    {group.filter((e) => toISODate(new Date(e.at)) === day).map((e, i) => {
                      const at = new Date(e.at)
                      return (
                        <li key={`${e.at}-${i}`} className="border-b border-slate-100 px-2 py-1.5">
                          <p className="text-slate-900">{e.text}</p>
                          <p className="text-xs text-slate-500">
                            <button type="button" onClick={() => openRoute(e.routeId)} className="font-medium hover:underline">{e.routeName}</button>
                            {e.driver && ` • ${e.driver}`} • {String(at.getHours()).padStart(2, '0')}:{String(at.getMinutes()).padStart(2, '0')}
                          </p>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
            </section>
          )
        })}
      </div>
    </section>
  )
}
