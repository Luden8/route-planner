import { Settings, X } from 'lucide-react'
import { MetricsTable, Status, metricsOf, progressOf, scheduleOf, type Route } from '@/entities/route'
import { formatDate, formatTime } from '@/shared/lib'

/** The right-hand panel: when the route runs and how it is doing against the plan. */
export function RouteInfoPanel({ route, hiddenMetrics, onChooseColumns, onClose }: {
  route: Route
  hiddenMetrics: string[]
  onChooseColumns: () => void
  onClose: () => void
}) {
  const end = route.startMinutes + scheduleOf(route).durationMin
  const line = (label: string, value: React.ReactNode) => (
    <div className="flex justify-between gap-2 border-b border-slate-100 px-4 py-2">
      <span>{label}</span>
      <span className="text-slate-900">{value}</span>
    </div>
  )
  return (
    <section aria-label="Route Info" className="absolute inset-y-0 right-0 z-20 flex w-80 shrink-0 flex-col border-l border-slate-200 bg-white shadow-xl xl:static xl:w-96 xl:shadow-none">
      <header className="flex items-center gap-1 border-b border-slate-200 px-4 py-3">
        <h2 className="mr-auto text-base font-semibold text-slate-900">Route Info</h2>
        <button type="button" aria-label="Choose columns" onClick={onChooseColumns} className="rounded p-1 hover:bg-slate-100">
          <Settings className="size-5" />
        </button>
        <button type="button" aria-label="Close panel" onClick={onClose} className="rounded p-1 hover:bg-slate-100">
          <X className="size-5" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">
        {line('Route Status', <Status status={route.status} />)}
        {line('Route Start Time', `${formatDate(route.date)} ${formatTime(route.startMinutes)}`)}
        {line('Predicted End Time', `${end >= 1440 ? `+${Math.floor(end / 1440)}d ` : ''}${formatTime(end)}`)}
        {line('Progress', `${progressOf(route)}%`)}
        <MetricsTable metrics={metricsOf(route)} unit={route.settings.distanceUnit} hidden={hiddenMetrics} />
        <p className="px-4 py-2 text-xs text-slate-500">Estimates: there is no GPS data, “Actual” covers the reported part of the route.</p>
      </div>
    </section>
  )
}
