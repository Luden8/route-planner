import { Activity, Info, Settings, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { MetricsTable, Status, metricsOf, progressOf, scheduleOf, type MetricLayout, type Route } from '@/entities/route'
import { formatDate, formatTime } from '@/shared/lib'
import { cx } from '@/shared/ui'
import { ActivityFeed } from './ActivityFeed'
import { VehicleUtilization } from './VehicleUtilization'

/** The right-hand panel: how the route is doing against the plan, and what has happened to it. */
export function RouteInfoPanel({ route, layout, onChooseColumns, onClose }: {
  route: Route
  layout: MetricLayout
  onChooseColumns: () => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<'info' | 'activity'>('info')
  const end = route.startMinutes + scheduleOf(route).durationMin
  const line = (label: string, value: ReactNode) => (
    <div className="flex justify-between gap-2 border-b border-slate-100 px-4 py-2">
      <span>{label}</span>
      <span className="text-slate-900">{value}</span>
    </div>
  )
  const tabButton = (key: typeof tab, label: string, icon: ReactNode) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === key}
      aria-label={label}
      title={label}
      onClick={() => setTab(key)}
      className={cx('border-b-2 px-2 py-1', tab === key ? 'border-brand-800 text-brand-800' : 'border-transparent hover:bg-slate-100')}
    >
      {icon}
    </button>
  )
  return (
    <section aria-label="Route Info" className="absolute inset-y-0 right-0 z-20 flex w-80 shrink-0 flex-col border-l border-slate-200 bg-white shadow-xl xl:static xl:w-96 xl:shadow-none">
      <header className="flex items-center gap-1 border-b border-slate-200 px-4 py-2">
        <div role="tablist" className="flex gap-1">
          {tabButton('info', 'Route info tab', <Info className="size-5" />)}
          {tabButton('activity', 'Activity tab', <Activity className="size-5" />)}
        </div>
        <h2 className="mr-auto ml-1 text-base font-semibold text-slate-900">{tab === 'info' ? 'Route Info' : 'Activity'}</h2>
        {tab === 'info' && (
          <button type="button" aria-label="Choose columns" onClick={onChooseColumns} className="rounded p-1 hover:bg-slate-100">
            <Settings className="size-5" />
          </button>
        )}
        <button type="button" aria-label="Close panel" onClick={onClose} className="rounded p-1 hover:bg-slate-100">
          <X className="size-5" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">
        {tab === 'activity' ? (
          <ActivityFeed route={route} />
        ) : (
          <>
            {line('Route Status', <Status status={route.status} />)}
            {line('Route Start Time', `${formatDate(route.date)} ${formatTime(route.startMinutes)}`)}
            {line('Predicted End Time', `${end >= 1440 ? `+${Math.floor(end / 1440)}d ` : ''}${formatTime(end)}`)}
            {line('Progress', `${progressOf(route)}%`)}
            <MetricsTable metrics={metricsOf(route)} unit={route.settings.distanceUnit} layout={layout} />
            <VehicleUtilization route={route} />
            <p className="px-4 py-2 text-xs text-slate-500">“Actual” covers the reported part of the route: reported times where there are any, estimates for the rest.</p>
          </>
        )}
      </div>
    </section>
  )
}
