import { Activity, Ban, BookUser, CalendarClock, CalendarDays, ChartColumn, ChartGantt, CheckCircle2, ChevronDown, Clock, Columns3, Filter, Gauge, Group as GroupIcon, Hexagon, LogOut, Map as MapIcon, MapPinned, PackageCheck, PanelRight, Radio, Search, Settings, SlidersHorizontal, Star, Timer, TriangleAlert, Upload, Bell, UserCog, Users, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { MetricsTable, sumMetrics, useStore } from '@/entities/route'
import { session } from '@/entities/session'
import { MetricColumnsDrawer, useMetricLayout } from '@/features/choose-metrics'
import { CompareDialog } from '@/features/compare-routes'
import { DATE_FIELDS, DATE_PRESETS, DateMenu, EMPTY_FILTERS, FilterPanel, VIEW_MODES, countFilters, filterRoutes, presetRange, type DateField, type DatePreset, type DateRange, type ViewMode } from '@/features/filter-routes'
import { ImportDialog } from '@/features/import-addresses'
import { RouteDialog, type DialogState } from '@/features/manage-routes'
import { formatDate, formatDuration, openManifest, openRoute } from '@/shared/lib'
import { Button, Menu, MenuList, Popover, cx } from '@/shared/ui'
import { DestinationsTable } from '@/widgets/destinations-table'
import { RoutesMap } from '@/widgets/routes-map'
import { Metrics, summarize } from '@/widgets/routes-metrics'
import { COLUMNS, DEFAULT_LAYOUT, GROUP_BY, HIDDEN_BY_DEFAULT, RoutesTable, sortRoutes, useColumnLayout, type GroupBy, type Sort, type SortKey } from '@/widgets/routes-table'
import { RoutesTimeline } from '@/widgets/routes-timeline'

/** One colour per route on the map; also the limit of how many can be there. */
const COLORS = ['#ea580c', '#2563eb', '#65a30d', '#9333ea', '#db2777', '#0891b2', '#b45309', '#4f46e5', '#047857', '#dc2626']

const AVERAGES = { destinations: 'Average Destinations Per Route', distance: 'Average Distance Per Route', duration: 'Average Duration Per Route' } as const

export function RoutesListPage() {
  const store = useStore()
  const [mode, setMode] = useState<ViewMode>('dispatch')
  const [dateField, setDateField] = useState<DateField>('start')
  const [preset, setPreset] = useState<DatePreset>('all')
  const [custom, setCustom] = useState<DateRange>({ from: store.today, to: store.today })
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [groupBy, setGroupBy] = useState<GroupBy>('date')
  const [sort, setSort] = useState<Sort>({ key: 'start', dir: -1 })
  const [hidden, setHidden] = useState<SortKey[]>(HIDDEN_BY_DEFAULT)
  const [columnLayout, setColumnLayout] = useColumnLayout()
  const [comparing, setComparing] = useState(false)
  const [importing, setImporting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [showMetrics, setShowMetrics] = useState(true)
  const [showMap, setShowMap] = useState(false)
  const [showTimeline, setShowTimeline] = useState(false)
  const [showPanel, setShowPanel] = useState(false)
  const [showDestinations, setShowDestinations] = useState(false)
  const [choosingMetrics, setChoosingMetrics] = useState(false)
  const [metricLayout, setMetricLayout] = useMetricLayout()
  const [average, setAverage] = useState<keyof typeof AVERAGES>('destinations')
  const [shown, setShown] = useState<Record<string, string>>({})
  const [dialog, setDialog] = useState<DialogState | null>(null)

  const range = preset === 'custom' ? custom : presetRange(preset, store.today)
  const rows = useMemo(
    () => sortRoutes(filterRoutes(store.routes, { search, filters, range, dateField, mode, today: store.today }), sort),
    [store.routes, store.today, search, filters, range?.from, range?.to, dateField, mode, sort],
  )
  const summary = useMemo(() => summarize(rows), [rows])
  // Actions only ever apply to rows that are currently visible.
  const picked = useMemo(() => rows.filter((r) => selected.has(r.id)).map((r) => r.id), [rows, selected])
  const activeFilters = countFilters(filters)
  const onMap = useMemo(() => rows.filter((r) => shown[r.id]).map((route) => ({ route, color: shown[route.id] })), [rows, shown])
  const panelRoutes = useMemo(() => (picked.length ? rows.filter((r) => selected.has(r.id)) : rows), [rows, picked, selected])
  const panelMetrics = useMemo(() => (showPanel ? sumMetrics(panelRoutes) : null), [showPanel, panelRoutes])
  const eyes = showMap || showTimeline

  const changeMode = (next: ViewMode) => {
    setMode(next)
    setGroupBy(next === 'dispatch' ? 'date' : 'none')
    setSort({ key: next === 'recent' ? 'created' : 'start', dir: -1 })
  }

  const toggleShown = (id: string) =>
    setShown((current) => {
      const next = { ...current }
      if (next[id]) delete next[id]
      else {
        const free = COLORS.find((c) => !Object.values(next).includes(c))
        if (free) next[id] = free
      }
      return next
    })
  /** Opening the map or the timeline with nothing chosen shows the first routes of the list. */
  const seedShown = () =>
    setShown((current) => (Object.keys(current).length ? current : Object.fromEntries(rows.slice(0, 3).map((r, i) => [r.id, COLORS[i]]))))

  const toggle = (label: string, on: boolean, flip: () => void, icon: ReactNode) => (
    <button type="button" aria-label={label} title={label} aria-pressed={on} onClick={flip} className={cx('rounded-md p-2 hover:bg-white', on && 'bg-white text-brand-800')}>
      {icon}
    </button>
  )
  const averageValue = () => {
    if (!rows.length) return '0'
    if (average === 'destinations') return (summary.stops / rows.length).toFixed(2)
    const sum = sumMetrics(rows).planned
    return average === 'distance' ? `${(sum.distanceKm / rows.length).toFixed(1)} km` : formatDuration(sum.durationMin / rows.length)
  }

  return (
    <main className="flex h-screen flex-col bg-slate-100 text-sm text-slate-700">
      <header className="flex flex-wrap items-center gap-3 px-6 py-3">
        <h1 className="text-2xl font-semibold text-slate-900">Routes</h1>
        <span className="h-6 w-px bg-slate-300" />
        <Menu
          className="font-semibold"
          label={VIEW_MODES[mode]}
          items={(Object.keys(VIEW_MODES) as ViewMode[]).map((m) => ({ label: VIEW_MODES[m], checked: m === mode, onSelect: () => changeMode(m) }))}
        />
        <Popover
          trigger={(isOpen, toggleOpen) => (
            <button type="button" aria-expanded={isOpen} onClick={toggleOpen} className="inline-flex items-center gap-2 rounded-md px-2 py-1 hover:bg-white">
              <CalendarDays className="size-4" />
              <span>
                {DATE_FIELDS[dateField]}:{' '}
                <b className="text-brand-800">
                  {preset === 'custom' ? `${formatDate(custom.from)} – ${formatDate(custom.to)}` : DATE_PRESETS[preset]}
                </b>
              </span>
              <ChevronDown className="size-3.5" />
            </button>
          )}
        >
          {(close) => (
            <DateMenu
              field={dateField}
              preset={preset}
              custom={custom}
              onField={setDateField}
              onPick={(p, r) => {
                setPreset(p)
                if (r) setCustom(r)
                close()
              }}
            />
          )}
        </Popover>
        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1">
          {toggle('Toggle metrics', showMetrics, () => setShowMetrics((v) => !v), <Gauge className="size-5" />)}
          {toggle('Toggle timeline', showTimeline, () => { seedShown(); setShowTimeline((v) => !v) }, <ChartGantt className="size-5" />)}
          {toggle('Toggle map', showMap, () => { seedShown(); setShowMap((v) => !v) }, <MapIcon className="size-5" />)}
          {toggle('Toggle metrics panel', showPanel, () => setShowPanel((v) => !v), <PanelRight className="size-5" />)}
          <Button variant="ghost" aria-label="Log out" title="Log out" onClick={() => void session.logout().then(() => window.location.reload())}><LogOut className="size-4" /></Button>
          <a href="#/live" className="inline-flex items-center whitespace-nowrap gap-1.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-white"><Radio className="size-4" />Live</a>
          <a href="#/contacts" className="inline-flex items-center whitespace-nowrap gap-1.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-white"><BookUser className="size-4" />Address Book</a>
          <a href="#/orders" className="inline-flex items-center whitespace-nowrap gap-1.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-white"><PackageCheck className="size-4" />Orders</a>
          <a href="#/territories" className="inline-flex items-center whitespace-nowrap gap-1.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-white"><Hexagon className="size-4" />Territories</a>
          <a href="#/avoidance-zones" className="inline-flex items-center whitespace-nowrap gap-1.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-white"><Ban className="size-4" />Avoidance Zones</a>
          <a href="#/profiles" className="inline-flex items-center whitespace-nowrap gap-1.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-white"><SlidersHorizontal className="size-4" />Profiles</a>
          <a href="#/service-rules" className="inline-flex items-center whitespace-nowrap gap-1.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-white"><Timer className="size-4" />Service Rules</a>
          <a href="#/operations" className="inline-flex items-center whitespace-nowrap gap-1.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-white"><Activity className="size-4" />Operations</a>
          <a href="#/insights" className="inline-flex items-center whitespace-nowrap gap-1.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-white"><ChartColumn className="size-4" />Insights</a>
          <a href="#/incidents" className="inline-flex items-center whitespace-nowrap gap-1.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-white"><TriangleAlert className="size-4" />Incidents</a>
          <a href="#/notifications" className="inline-flex items-center whitespace-nowrap gap-1.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-white"><Bell className="size-4" />Notifications</a>
          <a href="#/ratings" className="inline-flex items-center whitespace-nowrap gap-1.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-white"><Star className="size-4" />Ratings</a>
          <a href="#/assignments" className="inline-flex items-center whitespace-nowrap gap-1.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-white"><UserCog className="size-4" />Assignments</a>
          <a href="#/templates" className="inline-flex items-center whitespace-nowrap gap-1.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-white"><CalendarClock className="size-4" />Route Templates</a>
          <a href="#/team" className="inline-flex items-center whitespace-nowrap gap-1.5 rounded-md px-3 py-2 text-sm font-medium hover:bg-white"><Users className="size-4" />Team</a>
          <Button className="px-4 py-2" onClick={() => setImporting(true)}><Upload className="size-4" />Import</Button>
          <Button variant="primary" className="px-4 py-2" onClick={() => setDialog({ kind: 'create', ids: [] })}>
            Plan New Route
          </Button>
        </div>
      </header>

      <div className="mx-6 mb-4 flex min-h-0 flex-1 gap-3">
        <div className={cx('flex min-w-0 flex-col gap-3', showMap ? 'w-1/2' : 'flex-1')}>
          <section className="flex min-h-0 flex-1 flex-col rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2">
              {picked.length > 0 ? (
                <>
                  <b>{picked.length} selected</b>
                  <Button variant="ghost" onClick={() => setSelected(new Set())}><X className="size-4" />Clear Selection</Button>
                  <Button variant="ghost" onClick={() => setDialog({ kind: 'dispatch', ids: picked })}><CheckCircle2 className="size-4" />Dispatch</Button>
                  <Button variant="ghost" onClick={() => setDialog({ kind: 'schedule', ids: picked })}><Clock className="size-4" />Reschedule</Button>
                  <Menu
                    label="Bulk Actions"
                    items={[
                      { label: 'Merge Selected Routes', onSelect: () => setDialog({ kind: 'merge', ids: picked }), disabled: picked.length < 2, hint: picked.length < 2 ? 'Choose at least two routes' : undefined },
                      { label: 'Compare Selected Routes', onSelect: () => setComparing(true), disabled: picked.length < 2, hint: picked.length < 2 ? 'Choose at least two routes' : undefined },
                      { label: 'Re-Optimize Routes', onSelect: () => setDialog({ kind: 'optimize', ids: picked }) },
                      { label: 'Reverse Routes', onSelect: () => setDialog({ kind: 'reverse', ids: picked }) },
                      { label: 'Assign User', onSelect: () => setDialog({ kind: 'driver', ids: picked }) },
                      { label: 'Assign Vehicle', onSelect: () => setDialog({ kind: 'vehicle', ids: picked }) },
                      { label: 'Assign Facility', onSelect: () => setDialog({ kind: 'facility', ids: picked }) },
                      { label: 'View Manifest', onSelect: () => openManifest(picked) },
                      { label: 'Manage Custom Data', onSelect: () => setDialog({ kind: 'custom', ids: picked }) },
                      'separator',
                      { label: 'Assign Customer', onSelect: () => setDialog({ kind: 'customer', ids: picked }) },
                      { label: 'Assign Contract', onSelect: () => setDialog({ kind: 'contract', ids: picked }) },
                      { label: 'Duplicate', onSelect: () => store.duplicate(picked) },
                      'separator',
                      { label: 'Remove Routes', onSelect: () => setDialog({ kind: 'remove', ids: picked }) },
                    ]}
                  />
                </>
              ) : (
                <>
                  <label className="flex w-72 items-center gap-2 rounded-md border border-slate-200 px-3 py-1.5 focus-within:border-brand-600">
                    <Search className="size-4 text-slate-400" />
                    <input
                      aria-label="Search routes"
                      placeholder="Search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="w-full outline-none"
                    />
                  </label>
                  <Popover
                    trigger={(isOpen, toggleOpen) => (
                      <Button variant="ghost" aria-expanded={isOpen} onClick={toggleOpen}>
                        <Filter className="size-4" />Filters
                        {activeFilters > 0 && <span className="rounded-full bg-brand-800 px-1.5 text-xs text-white">{activeFilters}</span>}
                        <ChevronDown className="size-3.5" />
                      </Button>
                    )}
                  >
                    {(close) => (
                      <FilterPanel
                        value={filters}
                        routes={store.routes}
                        onApply={(f) => {
                          setFilters(f)
                          close()
                        }}
                      />
                    )}
                  </Popover>
                  {!showDestinations && (
                    <Menu
                      label={<><GroupIcon className="size-4" />Group by: <b className="text-brand-800">{GROUP_BY[groupBy]}</b></>}
                      items={(Object.keys(GROUP_BY) as GroupBy[]).map((g) => ({ label: GROUP_BY[g], checked: g === groupBy, onSelect: () => setGroupBy(g) }))}
                    />
                  )}
                </>
              )}
              <div className="ml-auto flex items-center gap-2">
                <Button variant="ghost" aria-pressed={showDestinations} onClick={() => setShowDestinations((v) => !v)}>
                  <MapPinned className="size-4" />{showDestinations ? 'View Routes' : 'View Destinations'}
                </Button>
                {!showDestinations && (
                  <Popover
                    align="right"
                    trigger={(isOpen, toggleOpen) => (
                      <Button variant="ghost" aria-expanded={isOpen} onClick={toggleOpen}><Columns3 className="size-4" />Columns</Button>
                    )}
                  >
                    {() => (
                      <MenuList
                        close={() => {}}
                        items={[
                          ...COLUMNS.slice(1).map((c) => ({
                            label: c.label,
                            checked: !hidden.includes(c.key),
                            onSelect: () => setHidden((h) => (h.includes(c.key) ? h.filter((k) => k !== c.key) : [...h, c.key])),
                          })),
                          'separator' as const,
                          { label: 'Reset order and widths', onSelect: () => setColumnLayout(DEFAULT_LAYOUT) },
                        ]}
                      />
                    )}
                  </Popover>
                )}
              </div>
            </div>

            {showDestinations ? (
              <DestinationsTable routes={rows} />
            ) : (
              <>
                {showMetrics && <Metrics summary={summary} />}
                <RoutesTable
                  rows={rows}
                  groupBy={groupBy}
                  hidden={hidden}
                  layout={columnLayout}
                  onLayout={setColumnLayout}
                  sort={sort}
                  onSort={setSort}
                  selected={selected}
                  onSelect={setSelected}
                  showException={mode === 'exceptions'}
                  onDialog={setDialog}
                  resetScroll={JSON.stringify([search, filters, preset, custom, dateField, mode, sort, groupBy])}
                  shown={eyes ? shown : undefined}
                  onToggleShown={toggleShown}
                  onShowOnMap={(id) => {
                    // This route alone: adding it to the others could exceed the limit of colours.
                    setShown((current) => ({ [id]: current[id] ?? COLORS[0] }))
                    setShowMap(true)
                  }}
                />
                <footer className="flex justify-between border-t border-slate-200 px-4 py-1">
                  <span className="py-1"><b>{rows.length}</b> records found</span>
                  <Menu
                    align="right"
                    label={<>{AVERAGES[average]}: <b>{averageValue()}</b></>}
                    items={(Object.keys(AVERAGES) as (keyof typeof AVERAGES)[]).map((key) => ({ label: AVERAGES[key], checked: key === average, onSelect: () => setAverage(key) }))}
                  />
                </footer>
              </>
            )}
          </section>
          {showTimeline && <RoutesTimeline routes={onMap} onHide={toggleShown} />}
        </div>

        {showMap && <RoutesMap routes={onMap} />}

        {panelMetrics && (
          <aside aria-label="Route Metrics" className="flex w-96 shrink-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
            <header className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
              <h2 className="mr-auto text-base font-semibold text-slate-900">Route Metrics</h2>
              <span className="text-xs">{panelRoutes.length} {picked.length ? 'Selected ' : ''}Routes</span>
              <button type="button" aria-label="Choose columns" onClick={() => setChoosingMetrics(true)} className="rounded p-1 hover:bg-slate-100">
                <Settings className="size-5" />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-auto">
              <MetricsTable metrics={panelMetrics} unit="km" layout={metricLayout} />
              <p className="px-4 py-2 text-xs text-slate-500">“Actual” covers the reported part of each route.</p>
            </div>
          </aside>
        )}
      </div>

      {importing && <ImportDialog onClose={() => setImporting(false)} onDone={openRoute} />}
      {comparing && <CompareDialog routes={rows.filter((r) => selected.has(r.id))} onClose={() => setComparing(false)} />}
      {choosingMetrics && <MetricColumnsDrawer layout={metricLayout} onApply={setMetricLayout} onClose={() => setChoosingMetrics(false)} />}
      {dialog && <RouteDialog state={dialog} onClose={() => setDialog(null)} onCreated={openRoute} onRemoved={() => setSelected(new Set())} />}
    </main>
  )
}
