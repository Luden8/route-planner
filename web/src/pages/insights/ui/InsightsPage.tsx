import { ArrowLeft, Download, RefreshCw, Settings2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CATEGORIES, ENTITY_COLUMNS, INSIGHT_SECTIONS, NO_FILTERS, PERIODS, PRESETS, SLA_CATEGORIES, api, arrangeSections, figuresOf, insightRoutes, rangeOf, rowsOf, sortRows,
  type Category, type Column, type InsightFilters, type Period, type Preset, type Route, type Row, useStore,
} from '@/entities/route'
import { MetricColumnsDrawer, useMetricLayout } from '@/features/choose-metrics'
import { downloadCsv, routeHref } from '@/shared/lib'
import { Button, Drawer, Field, Modal, cx, inputClass } from '@/shared/ui'
import { InsightsTable, TONES, type Sort } from './InsightsTable'

const SUMMARY = ['routes', 'destinations', 'completedPct', 'windowSuccess', 'sequence', 'timeDeviation', 'revenueDone', 'cost', 'profit']
const time = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

interface Snapshot {
  routes: Route[]
  at: Date
}

/** What the routes of some days came to: the figures of the whole, and of each time frame and facility, user, vehicle or route. */
export function InsightsPage() {
  const { directory, today } = useStore()
  const [preset, setPreset] = useState<Preset | 'custom'>('month')
  const [range, setRange] = useState(() => rangeOf('month', today))
  const [by, setBy] = useState<Period>('day')
  const [category, setCategory] = useState<Category>('summary')
  const [filters, setFilters] = useState<InsightFilters>(NO_FILTERS)
  const [sort, setSort] = useState<Sort | null>(null)
  const [layout, setLayout] = useMetricLayout('insights-layout')
  const [settings, setSettings] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [drilled, setDrilled] = useState<Row | null>(null)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    api.list().then((routes) => (setSnapshot({ routes, at: new Date() }), setFailed(false)), () => setFailed(true))
  }, [])
  useEffect(load, [load])

  const rangeError = range.to < range.from ? 'The last day is before the first' : null
  const sections = useMemo(
    () => arrangeSections(INSIGHT_SECTIONS, layout.order).map((s) => ({ ...s, rows: s.rows.filter((c) => !layout.hidden.includes(c.key)) })).filter((s) => s.rows.length > 0),
    [layout],
  )
  const view = useMemo(() => {
    if (!snapshot || rangeError) return null
    const now = snapshot.at.getHours() * 60 + snapshot.at.getMinutes()
    const routes = insightRoutes(snapshot.routes, range.from, range.to, filters, today, now)
    const column = INSIGHT_SECTIONS.flatMap((s) => s.rows).find((c) => c.key === sort?.key) ?? null
    return {
      routes,
      total: figuresOf(routes, directory.vehicles),
      rows: sortRows(rowsOf(routes, category, by, directory.vehicles), column, sort?.descending ?? false),
    }
  }, [snapshot, rangeError, range, filters, today, category, by, sort, directory.vehicles])

  const choose = (next: Preset) => {
    setPreset(next)
    setRange(rangeOf(next, today))
  }
  const dates = (next: Partial<typeof range>) => {
    setPreset('custom')
    setRange((r) => ({ ...r, ...next }))
  }
  const filter = (key: keyof InsightFilters) => (e: { target: { value: string } }) => setFilters((f) => ({ ...f, [key]: e.target.value }))
  const sortBy = (key: string) => setSort((s) => (s?.key === key ? (s.descending ? null : { key, descending: true }) : { key, descending: false }))
  const select = (label: string, key: keyof InsightFilters, options: readonly string[]) => (
    <Field label={label}>
      <select className={inputClass} value={filters[key]} onChange={filter(key)}>
        <option value="">All</option>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </Field>
  )
  const summary = SUMMARY.map((key) => INSIGHT_SECTIONS.flatMap((s) => s.rows).find((c) => c.key === key)!)

  return (
    <main className="flex h-screen flex-col gap-3 bg-slate-100 p-6 text-sm text-slate-700">
      <header className="flex flex-wrap items-end gap-3">
        <a href="#/routes" aria-label="Back to routes" className="self-center rounded p-1.5 hover:bg-white"><ArrowLeft className="size-5" /></a>
        <h1 className="self-center text-2xl font-semibold text-slate-900">Business Insights</h1>
        <Field label="Date Range">
          <select className={inputClass} value={preset} onChange={(e) => e.target.value !== 'custom' && choose(e.target.value as Preset)}>
            {Object.entries(PRESETS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            <option value="custom">Custom</option>
          </select>
        </Field>
        <Field label="From"><input type="date" aria-label="From" className={inputClass} value={range.from} onChange={(e) => dates({ from: e.target.value })} /></Field>
        <Field label="To"><input type="date" aria-label="To" className={inputClass} value={range.to} onChange={(e) => dates({ to: e.target.value })} /></Field>
        <Field label="Group by">
          <select className={inputClass} value={by} onChange={(e) => setBy(e.target.value as Period)}>
            {Object.entries(PERIODS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </Field>
        {rangeError && <span role="alert" className="pb-2 text-red-700">{rangeError}</span>}
        <div className="ml-auto flex items-center gap-2 pb-1">
          {snapshot && <span role="status" className="text-slate-500">Data synced {time(snapshot.at)}</span>}
          <Button aria-label="Refresh" title="Refresh" onClick={load}><RefreshCw className="size-4" /></Button>
          <Button aria-label="Table Settings" title="Table Settings" onClick={() => setSettings(true)}><Settings2 className="size-4" /></Button>
          <Button onClick={() => setExporting(true)} disabled={!view}><Download className="size-4" />Download</Button>
        </div>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        {select('Facility', 'facility', directory.facilities)}
        {select('User', 'user', directory.drivers)}
        {select('Crew', 'crew', directory.crews)}
        {select('Vehicle', 'vehicle', directory.vehicles.map((v) => v.name))}
        {select('SLA Category', 'sla', SLA_CATEGORIES)}
        <Field label="Route"><input aria-label="Route" placeholder="Name or ID" className={cx(inputClass, 'w-44')} value={filters.route} onChange={filter('route')} /></Field>
        <Button onClick={() => setFilters(NO_FILTERS)}>Clear all</Button>
      </div>

      {failed && <p role="alert" className="text-red-700">The figures could not be loaded. Press Refresh to try again.</p>}
      {!view || !snapshot ? (
        !failed && !rangeError && <p className="text-slate-500">Loading…</p>
      ) : (
        <>
          <section aria-label="Performance Summary" className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-3 lg:grid-cols-9">
            {summary.map((c) => {
              const value = c.value(view.total)
              return (
                <div key={c.key} role="group" aria-label={c.label} title={c.hint}>
                  <p className="text-xs leading-tight text-slate-500">{c.label}</p>
                  <p className="mt-0.5 text-xl font-semibold text-slate-900">
                    {value === null ? <span className="text-slate-400">–</span> : <span className={cx('rounded px-1.5', c.tone && TONES[c.tone(value)])}>{c.format(value)}</span>}
                  </p>
                </div>
              )
            })}
          </section>

          <div role="tablist" aria-label="Category" className="inline-flex w-fit rounded-md bg-white p-0.5 shadow-sm">
            {(Object.entries(CATEGORIES) as [Category, string][]).map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={category === key} onClick={() => setCategory(key)} className={cx('rounded px-3 py-1.5 font-medium', category === key ? 'bg-brand-800 text-white' : 'hover:bg-slate-100')}>
                {label}
              </button>
            ))}
          </div>
          {view.rows.length === 0 ? (
            <p className="rounded-lg border border-slate-200 bg-white p-6 text-slate-500">There are no routes on these days.</p>
          ) : (
            <InsightsTable category={category} sections={sections} rows={view.rows} sort={sort} onSort={sortBy} onDrill={setDrilled} />
          )}
        </>
      )}

      {settings && <MetricColumnsDrawer sections={INSIGHT_SECTIONS} layout={layout} onApply={setLayout} onClose={() => setSettings(false)} />}
      {exporting && view && <ExportDialog sections={sections} category={category} rows={view.rows} name={`Business Insights ${range.from} – ${range.to}`} onClose={() => setExporting(false)} />}
      {drilled && (
        <Drawer title={`Routes of ${drilled.cells.join(' ')}`} width="max-w-md" onClose={() => setDrilled(null)} footer={<Button onClick={() => setDrilled(null)}>Close</Button>}>
          <ul className="flex-1 overflow-auto px-5 py-3">
            {drilled.routes.map((r) => (
              <li key={r.id} className="border-b border-slate-100 py-2">
                <a href={routeHref(r.id)} className="font-medium text-brand-800 hover:underline">{r.name}</a>
                <p className="text-xs text-slate-500">{r.date} • {r.driver ?? 'Unassigned'}</p>
              </li>
            ))}
          </ul>
        </Drawer>
      )}
    </main>
  )
}

/** The columns to put in a file: the ones on the screen to begin with. */
function ExportDialog({ sections, category, rows, name, onClose }: { sections: { title: string; rows: Column[] }[]; category: Category; rows: Row[]; name: string; onClose: () => void }) {
  const all = sections.flatMap((s) => s.rows)
  const [chosen, setChosen] = useState(() => new Set(all.map((c) => c.key)))
  const toggle = (key: string, on: boolean) => setChosen((c) => new Set(on ? [...c, key] : [...c].filter((k) => k !== key)))
  const columns = all.filter((c) => chosen.has(c.key))
  const submit = () => {
    const round = (n: number | null) => (n === null ? '' : Math.round(n * 100) / 100)
    downloadCsv(name, [
      [...ENTITY_COLUMNS[category], ...columns.map((c) => c.label)],
      ...rows.map((r) => [...r.cells, ...columns.map((c) => round(c.value(r.figures)))]),
    ])
    onClose()
  }
  return (
    <Modal title="Export Data as File" wide submitLabel="Export" submitDisabled={columns.length === 0} onClose={onClose} onSubmit={submit}>
      <div className="flex gap-3">
        <Button onClick={() => setChosen(new Set(all.map((c) => c.key)))}>Select All</Button>
        <Button onClick={() => setChosen(new Set())}>Clear</Button>
      </div>
      <div className="max-h-96 overflow-auto">
        {sections.map((s) => (
          <fieldset key={s.title} className="border-t border-slate-100 py-2">
            <legend className="px-1 font-semibold text-slate-900">{s.title}</legend>
            {s.rows.map((c) => (
              <label key={c.key} className="flex items-center gap-2 py-0.5 pl-3">
                <input type="checkbox" className="size-4 accent-brand-800" checked={chosen.has(c.key)} onChange={(e) => toggle(c.key, e.target.checked)} />
                {c.label}
              </label>
            ))}
          </fieldset>
        ))}
      </div>
    </Modal>
  )
}
