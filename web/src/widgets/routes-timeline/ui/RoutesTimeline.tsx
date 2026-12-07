import { Coffee, EyeOff, Hourglass, House, Minus, Plus, SkipForward, X } from 'lucide-react'
import { Fragment, useState } from 'react'
import { STOP_TYPE_LABELS, VISIT_COLORS, VISIT_LABELS, formatWindows, metricsOf, outOfSequence, scheduleOf, type Route } from '@/entities/route'
import { formatDate, formatDuration, formatTime, routeHref } from '@/shared/lib'
import { cx } from '@/shared/ui'

const ZOOMS = [60, 90, 140, 220, 340]
const NAMES = 'w-56'
const PAD = 16

interface Hint {
  x: number
  y: number
  title: string
  lines: [string, string][]
}

/** One bar per route over the hours of a day. Dates are ignored: routes are compared by time. */
export function RoutesTimeline({ routes, onHide }: { routes: { route: Route; color: string }[]; onHide: (id: string) => void }) {
  const [zoom, setZoom] = useState(2)
  const [hint, setHint] = useState<Hint | null>(null)
  const hour = ZOOMS[zoom]
  const spans = routes.map(({ route }) => ({ from: route.startMinutes, to: route.startMinutes + scheduleOf(route).durationMin }))
  // From the earliest start to the latest finish; a working day when there is nothing to show.
  const first = spans.length ? Math.floor(Math.min(...spans.map((s) => s.from)) / 60) : 8
  const last = spans.length ? Math.ceil(Math.max(...spans.map((s) => s.to)) / 60) : 18
  const width = (last - first) * hour + PAD * 2
  const x = (minutes: number) => ((minutes - first * 60) / 60) * hour + PAD

  const show = (target: HTMLElement, title: string, lines: [string, string][]) => {
    const box = target.getBoundingClientRect()
    setHint({ x: Math.min(box.left, window.innerWidth - 300), y: window.innerHeight - box.top + 6, title, lines })
  }
  const hovering = (title: string, lines: [string, string][]) => ({
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => show(e.currentTarget, title, lines),
    onFocus: (e: React.FocusEvent<HTMLElement>) => show(e.currentTarget, title, lines),
    onMouseLeave: () => setHint(null),
    onBlur: () => setHint(null),
  })

  return (
    <section aria-label="Timeline" className="flex max-h-64 shrink-0 flex-col rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="min-h-0 overflow-auto" onScroll={() => setHint(null)}>
        <div style={{ width: width + 224 }}>
          <div className="sticky top-0 z-20 flex border-b border-slate-200 bg-slate-50">
            <div className={`${NAMES} sticky left-0 z-10 shrink-0 bg-slate-50 px-3 py-1.5 font-semibold`}>Route Name</div>
            <div className="relative h-8" style={{ width }}>
              {Array.from({ length: last - first }, (_, i) => (
                <span key={i} className="absolute top-1.5 border-l border-slate-300 pl-1 text-xs text-slate-500" style={{ left: i * hour + PAD }}>
                  {String((first + i) % 24).padStart(2, '0')}:00
                </span>
              ))}
            </div>
          </div>
          {routes.map(({ route, color }, n) => {
            const { arrivals, departures, waits, service, late, breaks } = scheduleOf(route)
            const outOfTurn = outOfSequence(route)
            const planned = metricsOf(route).planned
            return (
              <div key={route.id} className="flex h-12 border-b border-slate-100">
                <div className={`${NAMES} sticky left-0 z-10 flex shrink-0 items-center gap-2 bg-white pr-2`}>
                  <span className="h-8 w-1.5 shrink-0 rounded" style={{ backgroundColor: color }} />
                  <a
                    href={routeHref(route.id)}
                    className="min-w-0 flex-1"
                    {...hovering(route.name, [
                      ['User', route.driver ?? 'Unassigned'],
                      ['Scheduled for', `${formatDate(route.date)} ${formatTime(route.startMinutes)}`],
                      ['Contract', route.contract ?? '–'],
                      ['Destinations', String(planned.destinations)],
                      ['Planned Distance', `${planned.distanceKm.toFixed(1)} km`],
                      ['Planned Duration', formatDuration(planned.durationMin)],
                    ])}
                  >
                    <span className="block truncate">{route.name}</span>
                    <span className="block truncate text-xs text-slate-500">{route.driver ?? 'Unassigned'}</span>
                  </a>
                  <button type="button" aria-label={`Remove ${route.name} from timeline`} onClick={() => onHide(route.id)} className="text-slate-400 hover:text-slate-700">
                    <EyeOff className="size-4" />
                  </button>
                </div>
                <div className="relative" style={{ width }}>
                  <span className="absolute top-3 h-6 rounded opacity-20" style={{ left: x(spans[n].from), width: x(spans[n].to) - x(spans[n].from), backgroundColor: color }} />
                  {route.destinations.map((d, i) =>
                    breaks[i] > 0 ? (
                      <span
                        key={`break-${d.id}`}
                        role="img"
                        aria-label={`Break, ${breaks[i]} min`}
                        title={`Break ${breaks[i]} min, from ${formatTime(departures[i] - breaks[i])}`}
                        className="absolute top-3 flex h-6 items-center justify-center overflow-hidden rounded border border-slate-400 bg-white text-slate-700"
                        style={{ left: x(departures[i] - breaks[i]), width: (breaks[i] / 60) * hour }}
                      >
                        <Coffee className="size-3.5" />
                      </span>
                    ) : null,
                  )}
                  {route.destinations.map((d, i) => {
                    // Service starts when the wait for the window is over.
                    const from = arrivals[i] + waits[i]
                    return d.isDepot ? (
                      <span key={d.id} className="absolute top-3 grid size-6 -translate-x-1/2 place-items-center rounded border border-slate-300 bg-white" style={{ left: x(arrivals[i]) }}>
                        <House className="size-4" />
                      </span>
                    ) : (
                      <Fragment key={d.id}>
                        {waits[i] >= 1 && (
                          <span
                            title={`Wait ${Math.round(waits[i])} min`}
                            className="absolute top-3 flex h-6 items-center justify-center overflow-hidden text-slate-600"
                            style={{ left: x(arrivals[i]), width: (waits[i] / 60) * hour }}
                          >
                            <Hourglass className="size-3.5 shrink-0" />
                          </span>
                        )}
                        <button
                          type="button"
                          aria-label={`${d.alias}, ${formatTime(arrivals[i])}${outOfTurn[i] ? ', out of sequence' : ''}`}
                          className={cx('absolute top-3 flex h-6 min-w-5 items-center justify-center overflow-hidden rounded text-xs font-semibold text-white hover:z-10 hover:ring-2 hover:ring-slate-900', outOfTurn[i] && 'bg-[repeating-linear-gradient(45deg,#94a3b8_0_3px,#cbd5e1_3px_6px)]! text-slate-900!')}
                          style={{
                            left: x(from),
                            width: (service[i] / 60) * hour,
                            backgroundColor: d.visitStatus === 'failed' || d.visitStatus === 'skipped' ? VISIT_COLORS[d.visitStatus] : color,
                            opacity: d.visitStatus === 'done' ? 0.55 : 1,
                          }}
                          {...hovering(d.alias, [
                            ['Address', d.address],
                            ['Service Category', STOP_TYPE_LABELS[d.stopType]],
                            ['Status', VISIT_LABELS[d.visitStatus]],
                            ['Arrival', `${formatTime(arrivals[i])}${late[i] ? ' (late)' : ''}`],
                            ...(d.timeWindows.length ? [['Time Windows', formatWindows(d.timeWindows)] as [string, string]] : []),
                            ...(waits[i] >= 1 ? [['Wait Time', `${Math.round(waits[i])} min`] as [string, string]] : []),
                            ['Service Time', `${Math.round(service[i])} min`],
                            ...(breaks[i] > 0 ? [['Break Time', `${breaks[i]} min`] as [string, string]] : []),
                            ...(outOfTurn[i] ? [['Sequence', 'Out of sequence'] as [string, string]] : []),
                          ])}
                        >
                          {d.visitStatus === 'failed' ? <X className="size-3.5" /> : d.visitStatus === 'skipped' ? <SkipForward className="size-3.5" /> : i}
                        </button>
                        {late[i] && (
                          <span
                            role="img"
                            aria-label={`${d.alias}: missed time window`}
                            className="pointer-events-none absolute top-2 z-10 size-2.5 -translate-x-1/2 rounded-full border border-white bg-red-600"
                            style={{ left: x(from) + (service[i] / 60) * hour }}
                          />
                        )}
                      </Fragment>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
        {routes.length === 0 && <p className="py-6 text-center text-slate-400">Turn on the eye of a route to see its timeline.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 border-t border-slate-200 px-3 py-1 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1"><House className="size-3.5" />Depot</span>
        <span>Block: service time</span>
        <span>Band: whole route</span>
        <span>Faded: done</span>
        <span className="inline-flex items-center gap-1"><X className="size-3.5" style={{ color: VISIT_COLORS.failed }} />Failed</span>
        <span className="inline-flex items-center gap-1"><SkipForward className="size-3.5" style={{ color: VISIT_COLORS.skipped }} />Skipped</span>
        <span className="inline-flex items-center gap-1"><Hourglass className="size-3.5" />Wait</span>
        <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-full bg-red-600" />Missed time window</span>
        <span className="inline-flex items-center gap-1"><Coffee className="size-3.5" />Break</span>
        <span className="inline-flex items-center gap-1"><span className="size-3.5 rounded-sm bg-[repeating-linear-gradient(45deg,#94a3b8_0_3px,#cbd5e1_3px_6px)]" />Out of sequence</span>
        <span className="ml-auto">Zoom</span>
        <button type="button" aria-label="Zoom timeline out" disabled={zoom === 0} onClick={() => setZoom(zoom - 1)} className="rounded border border-slate-200 p-1 disabled:opacity-30"><Minus className="size-3.5" /></button>
        <button type="button" aria-label="Zoom timeline in" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom(zoom + 1)} className="rounded border border-slate-200 p-1 disabled:opacity-30"><Plus className="size-3.5" /></button>
      </div>
      {hint && (
        <div role="tooltip" className="pointer-events-none fixed z-50 w-72 rounded-md border border-slate-200 bg-white p-3 text-sm shadow-xl" style={{ left: hint.x, bottom: hint.y }}>
          <b className="text-slate-900">{hint.title}</b>
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
            {hint.lines.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-slate-500">{label}</dt>
                <dd className="text-right">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  )
}
