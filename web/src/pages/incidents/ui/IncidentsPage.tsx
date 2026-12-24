import { ArrowLeft, Copy, Download, MapPin, RefreshCw, Settings2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  INCIDENT_GROUPS, INCIDENT_TYPES, NO_INCIDENT_FILTERS, SEVERITIES, SEVERITY_COLORS, SEVERITY_LABELS, api, filterIncidents, formatClock, formatSeconds, groupIncidents, incidentsOf, rangeOf,
  useStore, useTrackSet, type Incident, type IncidentFilters, type IncidentGrouping, type IncidentType, type Route, type Severity,
} from '@/entities/route'
import { downloadCsv, formatDate, routeHref } from '@/shared/lib'
import { MapView, type MapTrack } from '@/shared/map'
import { Button, Field, cx, inputClass } from '@/shared/ui'
import { Replay } from './Replay'
import { RulesDialog } from './RulesDialog'
import { useRules } from './useRules'

/** Only this many rows are drawn; the filters narrow the rest down. */
const SHOWN = 500
const panel = 'rounded-lg border border-slate-200 bg-white p-4 shadow-sm'
const occurred = (i: Incident) => `${formatDate(i.date)} ${formatClock(i.second)}`
const clock = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

function toggled<T>(list: T[], item: T, on: boolean): T[] {
  return on ? [...list, item] : list.filter((x) => x !== item)
}

/** Seconds typed into a field: empty is no limit. */
const seconds = (text: string) => (text.trim() === '' || Number.isNaN(Number(text)) ? null : Math.max(0, Number(text)))

/** What went wrong on the routes of some days, from the positions the drivers reported, with the map and a replay of each. */
export function IncidentsPage({ replay }: { replay: string | null }) {
  const { today } = useStore()
  const [range, setRange] = useState(() => rangeOf('week', today))
  const [rules, setRules] = useRules()
  const [filters, setFilters] = useState<IncidentFilters>(NO_INCIDENT_FILTERS)
  const [grouping, setGrouping] = useState<IncidentGrouping>('none')
  const [routes, setRoutes] = useState<Route[] | null>(null)
  const [syncedAt, setSyncedAt] = useState<Date | null>(null)
  const [failed, setFailed] = useState(false)
  const [again, setAgain] = useState(0)
  const [chosenId, setChosenId] = useState<string | null>(null)
  const [map, setMap] = useState(true)
  const [editing, setEditing] = useState(false)
  const [copied, setCopied] = useState(false)

  const load = useCallback(() => {
    api.list().then((list) => (setRoutes(list), setSyncedAt(new Date()), setFailed(false), setAgain((n) => n + 1)), () => setFailed(true))
  }, [])
  useEffect(load, [load])

  const rangeError = range.to < range.from ? 'The last day is before the first' : null
  const inRange = useMemo(() => (routes && !rangeError ? routes.filter((r) => !r.recurrence && r.date >= range.from && r.date <= range.to) : []), [routes, range, rangeError])
  const { tracks, loading, failed: unread } = useTrackSet(inRange, again)
  const all = useMemo(
    () => inRange.flatMap((r) => incidentsOf(r, tracks[r.id] ?? [], rules)).sort((a, b) => b.date.localeCompare(a.date) || b.second - a.second),
    [inRange, tracks, rules],
  )
  const shown = useMemo(() => filterIncidents(all, filters), [all, filters])
  const groups = useMemo(() => groupIncidents(shown, grouping), [shown, grouping])
  const onRoutes = new Set(shown.map((i) => i.routeId)).size
  const chosen = shown.find((i) => i.id === chosenId) ?? null
  const drivers = [...new Set(all.flatMap((i) => (i.driver ? [i.driver] : [])))].sort()
  const vehicles = [...new Set(all.flatMap((i) => (i.vehicle ? [i.vehicle] : [])))].sort()
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_INCIDENT_FILTERS)

  const tracksOnMap = useMemo<MapTrack[]>(
    () => [{
      key: 'incidents',
      color: '#2563eb',
      line: [],
      pins: shown.slice(0, SHOWN).map((i) => ({
        key: i.id, lat: i.lat, lng: i.lng, text: '!', label: `${INCIDENT_TYPES[i.type]}, ${SEVERITY_LABELS[i.severity]}, ${i.routeName}`, color: SEVERITY_COLORS[i.severity], raised: i.id === chosenId,
      })),
    }],
    [shown, chosenId],
  )

  const set = (patch: Partial<IncidentFilters>) => setFilters({ ...filters, ...patch })
  const openReplay = (id: string) => (window.location.hash = `#/incidents?replay=${encodeURIComponent(id)}`)
  const download = () =>
    downloadCsv(`incidents-${range.from}-${range.to}`, [
      ['Event Type', 'Severity', 'Route', 'Driver', 'Vehicle', 'Date', 'Occurred', 'Duration (s)', 'Speed (km/h)', 'Latitude', 'Longitude'],
      ...shown.map((i) => [INCIDENT_TYPES[i.type], SEVERITY_LABELS[i.severity], i.routeName, i.driver ?? '', i.vehicle ?? '', i.date, formatClock(i.second), i.duration, Math.round(i.speedKmh), i.lat, i.lng]),
    ])
  const copy = (i: Incident) =>
    navigator.clipboard.writeText(`${i.lat.toFixed(5)}, ${i.lng.toFixed(5)}`).then(
      () => (setCopied(true), setTimeout(() => setCopied(false), 2000)),
      () => {},
    )

  return (
    <main className="flex h-screen flex-col bg-slate-100 text-sm text-slate-700">
      <header className="flex flex-wrap items-end gap-3 p-6 pb-3">
        <a href="#/routes" aria-label="Back to routes" className="self-center rounded p-1.5 hover:bg-white"><ArrowLeft className="size-5" /></a>
        <h1 className="self-center text-2xl font-semibold text-slate-900">Incident Center</h1>
        <Field label="Date Range"><input type="date" aria-label="From" className={inputClass} value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
        <Field label="To"><input type="date" aria-label="To" className={inputClass} value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
        <Field label="Group By">
          <select aria-label="Group by" className={inputClass} value={grouping} onChange={(e) => setGrouping(e.target.value as IncidentGrouping)}>
            {Object.entries(INCIDENT_GROUPS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </Field>
        {rangeError && <span role="alert" className="pb-2 text-red-700">{rangeError}</span>}
        <div className="ml-auto flex items-center gap-2 pb-1">
          {syncedAt && !loading && <span role="status" className="text-slate-500">Data synced {clock(syncedAt)}</span>}
          <Button type="button" onClick={load}><RefreshCw className="size-4" />Refresh</Button>
          <Button type="button" aria-pressed={map} onClick={() => setMap(!map)}><MapPin className="size-4" />{map ? 'Hide Map' : 'Show Map'}</Button>
          <Button type="button" aria-label="Incident Settings" onClick={() => setEditing(true)}><Settings2 className="size-4" />Settings</Button>
          <Button type="button" onClick={download} disabled={shown.length === 0}><Download className="size-4" />Download</Button>
        </div>
      </header>

      {failed && <p role="alert" className="px-6 pb-2 text-red-700">The routes could not be loaded; press Refresh to try again.</p>}
      {unread > 0 && !loading && <p role="alert" className="px-6 pb-2 text-red-700">The positions of {unread} {unread === 1 ? 'route' : 'routes'} could not be read, so their incidents are missing.</p>}

      <div className="flex min-h-0 flex-1 gap-4 px-6 pb-6">
        <aside aria-label="Filters" className={cx(panel, 'w-60 shrink-0 space-y-4 overflow-auto')}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Filters</h2>
            {filtered && <button type="button" onClick={() => setFilters(NO_INCIDENT_FILTERS)} className="text-brand-700 hover:underline">Clear all</button>}
          </div>
          <fieldset>
            <legend className="mb-1 font-medium text-slate-900">Severity</legend>
            {SEVERITIES.map((s) => (
              <label key={s} className="flex items-center gap-2 py-0.5">
                <input type="checkbox" checked={filters.severities.includes(s)} onChange={(e) => set({ severities: toggled<Severity>(filters.severities, s, e.target.checked) })} />
                <span className="size-2.5 rounded-full" style={{ backgroundColor: SEVERITY_COLORS[s] }} />{SEVERITY_LABELS[s]}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend className="mb-1 font-medium text-slate-900">Incident Types</legend>
            {(Object.entries(INCIDENT_TYPES) as [IncidentType, string][]).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 py-0.5">
                <input type="checkbox" checked={filters.types.includes(key)} onChange={(e) => set({ types: toggled(filters.types, key, e.target.checked) })} />{label}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend className="mb-1 font-medium text-slate-900">Duration, s</legend>
            <div className="flex gap-2">
              <input type="number" min={0} aria-label="Minimum duration" placeholder="Min" className={inputClass} value={filters.minDuration ?? ''} onChange={(e) => set({ minDuration: seconds(e.target.value) })} />
              <input type="number" min={0} aria-label="Maximum duration" placeholder="Max" className={inputClass} value={filters.maxDuration ?? ''} onChange={(e) => set({ maxDuration: seconds(e.target.value) })} />
            </div>
          </fieldset>
          <Field label="Vehicle">
            <select className={inputClass} value={filters.vehicle} onChange={(e) => set({ vehicle: e.target.value })}>
              <option value="">All vehicles</option>
              {vehicles.map((v) => <option key={v}>{v}</option>)}
            </select>
          </Field>
          <Field label="Driver">
            <select className={inputClass} value={filters.driver} onChange={(e) => set({ driver: e.target.value })}>
              <option value="">All drivers</option>
              {drivers.map((d) => <option key={d}>{d}</option>)}
            </select>
          </Field>
          <Field label="Route"><input className={inputClass} placeholder="Name or ID" value={filters.route} onChange={(e) => set({ route: e.target.value })} /></Field>
        </aside>

        <section aria-label="Incidents" className={cx(panel, 'flex min-w-0 flex-1 flex-col p-0')}>
          <p role="status" className="border-b border-slate-200 px-4 py-2 text-slate-500">
            {loading ? 'Looking for incidents…' : `${shown.length} ${shown.length === 1 ? 'incident' : 'incidents'}${filtered ? ` of ${all.length}` : ''}${shown.length > 0 ? ` on ${onRoutes} ${onRoutes === 1 ? 'route' : 'routes'}` : ''}`}
            {shown.length > SHOWN && `; the first ${SHOWN} are listed`}
          </p>
          <div className="min-h-0 flex-1 overflow-auto">
            {!loading && shown.length === 0 && <p className="p-4 text-slate-500">{filtered ? 'No incident fits the filters.' : 'No incidents on the routes of these days.'}</p>}
            {shown.length > 0 && <IncidentTable groups={groups} chosenId={chosenId} onChoose={setChosenId} />}
          </div>
        </section>

        {(map || chosen) && (
          <div className="flex w-[28rem] shrink-0 flex-col gap-4">
            {map && (
              <div className={cx(panel, 'relative min-h-64 flex-1 overflow-hidden p-0')}>
                <MapView tracks={tracksOnMap} refit={`${range.from}${range.to}${shown.length}`} onPin={setChosenId} />
              </div>
            )}
            {chosen && (
              <section aria-label="Incident Details" className={panel}>
                <h2 className="mb-2 flex items-center gap-2 font-semibold text-slate-900">
                  <span className="size-3 rounded-full" style={{ backgroundColor: SEVERITY_COLORS[chosen.severity] }} />{INCIDENT_TYPES[chosen.type]}
                </h2>
                <dl className="grid grid-cols-[7rem_1fr] gap-y-1">
                  <dt className="text-slate-500">Severity</dt><dd>{SEVERITY_LABELS[chosen.severity]}</dd>
                  <dt className="text-slate-500">Occurred</dt><dd>{occurred(chosen)}</dd>
                  <dt className="text-slate-500">Duration</dt><dd>{formatSeconds(chosen.duration)}</dd>
                  <dt className="text-slate-500">Speed</dt><dd>{chosen.type === 'idling' ? '–' : `${Math.round(chosen.speedKmh)} km/h`}</dd>
                  <dt className="text-slate-500">Route</dt><dd><a href={routeHref(chosen.routeId)} className="hover:underline">{chosen.routeName}</a></dd>
                  <dt className="text-slate-500">Driver</dt><dd>{chosen.driver ?? '–'}</dd>
                  <dt className="text-slate-500">Vehicle</dt><dd>{chosen.vehicle ?? '–'}</dd>
                  <dt className="text-slate-500">Coordinates</dt>
                  <dd className="flex items-center gap-1">
                    {chosen.lat.toFixed(5)}, {chosen.lng.toFixed(5)}
                    <button type="button" aria-label="Copy coordinates" onClick={() => copy(chosen)} className="rounded p-1 hover:bg-slate-100"><Copy className="size-3.5" /></button>
                    {copied && <span role="status" className="text-green-700">Copied</span>}
                  </dd>
                </dl>
                <Button type="button" variant="primary" className="mt-3" onClick={() => openReplay(chosen.id)}>Open Replay</Button>
              </section>
            )}
          </div>
        )}
      </div>

      {editing && <RulesDialog rules={rules} onSave={setRules} onClose={() => setEditing(false)} />}
      {replay && <Replay id={replay} rules={rules} onClose={() => (window.location.hash = '#/incidents')} />}
    </main>
  )
}

function IncidentTable({ groups, chosenId, onChoose }: { groups: { name: string; incidents: Incident[] }[]; chosenId: string | null; onChoose: (id: string) => void }) {
  let left = SHOWN
  return (
    <table aria-label="Incident list" className="w-full">
      <thead className="sticky top-0 bg-white">
        <tr className="border-b border-slate-200 text-left">
          {['Event Type', 'Severity', 'Route', 'Driver', 'Vehicle', 'Occurred', 'Duration', 'Speed'].map((h) => <th key={h} scope="col" className="px-3 py-2 font-medium whitespace-nowrap">{h}</th>)}
        </tr>
      </thead>
      {groups.map((group) => {
        const rows = group.incidents.slice(0, Math.max(0, left))
        left -= rows.length
        if (rows.length === 0) return null
        return (
          <tbody key={group.name}>
            {group.name && (
              <tr className="bg-slate-50">
                <th colSpan={8} scope="colgroup" className="px-3 py-1 text-left font-semibold text-slate-900">{group.name} <span className="font-normal text-slate-500">({group.incidents.length})</span></th>
              </tr>
            )}
            {rows.map((i) => (
              <tr key={i.id} aria-selected={i.id === chosenId} className={cx('border-b border-slate-100', i.id === chosenId && 'bg-brand-50')}>
                <th scope="row" className="px-3 py-1.5 text-left font-medium whitespace-nowrap">
                  <button type="button" onClick={() => onChoose(i.id)} className="text-left text-slate-900 hover:underline">{INCIDENT_TYPES[i.type]}</button>
                </th>
                <td className="px-3 whitespace-nowrap"><span className="mr-1.5 inline-block size-2.5 rounded-full" style={{ backgroundColor: SEVERITY_COLORS[i.severity] }} />{SEVERITY_LABELS[i.severity]}</td>
                <td className="px-3 whitespace-nowrap"><a href={routeHref(i.routeId)} className="hover:underline">{i.routeName}</a></td>
                <td className="px-3 whitespace-nowrap">{i.driver ?? '–'}</td>
                <td className="px-3 whitespace-nowrap">{i.vehicle ?? '–'}</td>
                <td className="px-3 whitespace-nowrap">{occurred(i)}</td>
                <td className="px-3 whitespace-nowrap">{formatSeconds(i.duration)}</td>
                <td className="px-3 whitespace-nowrap">{i.type === 'idling' ? '–' : `${Math.round(i.speedKmh)} km/h`}</td>
              </tr>
            ))}
          </tbody>
        )
      })}
    </table>
  )
}
