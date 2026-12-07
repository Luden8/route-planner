import { CheckCircle2, Eye, EyeOff, Lock, LockOpen } from 'lucide-react'
import type { ReactNode } from 'react'
import { LOCKED, Status, dispatchBlocker, exceptionOf, lateCount, progressOf, scheduleOf, stopCount, useStore, visitCount, type Route } from '@/entities/route'
import { useRouteMenu, type DialogState } from '@/features/manage-routes'
import { formatDate, formatDuration, formatTime, openRoute, routeHref } from '@/shared/lib'
import { Bar, Button, Menu, cx } from '@/shared/ui'
import { LEADING, SHOWN, TRAILING, type Column } from '../model/columns'
import type { SortKey } from '../model/table'
import { ROW_HEIGHT, column } from './GroupRows'

export function RouteRow({ route: r, number, index, columns, selected, showException, onToggle, onDialog, shown, onToggleShown, onShowOnMap }: {
  route: Route
  number: number
  index: number
  columns: Column[]
  selected: boolean
  showException: boolean
  onToggle: () => void
  onDialog: (dialog: DialogState) => void
  /** The route's colour on the map, null when it is not there, undefined without the column. */
  shown?: string | null
  onToggleShown: () => void
  onShowOnMap: (id: string) => void
}) {
  const store = useStore()
  const menu = useRouteMenu(onDialog, onShowOnMap)
  const assign = (kind: 'driver' | 'vehicle', label: string) => (
    <Button disabled={r.locked} title={r.locked ? LOCKED : undefined} onClick={() => onDialog({ kind, ids: [r.id] })}>{label}</Button>
  )
  const cell: Record<SortKey, () => ReactNode> = {
    name: () => (
      <span className="inline-flex items-center gap-2">
        <a href={routeHref(r.id)} className="hover:text-brand-600 hover:underline">{r.name}</a>
        {showException && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">{exceptionOf(r, store.today)}</span>}
      </span>
    ),
    driver: () => r.driver ?? assign('driver', 'Assign User'),
    vehicle: () => r.vehicle ?? assign('vehicle', 'Assign Vehicle'),
    status: () => <Status status={r.status} />,
    progress: () => (
      <span className="inline-flex items-center gap-2">
        <Bar value={progressOf(r)} className="w-16" />
        <span className="w-10">{progressOf(r)}%</span>
      </span>
    ),
    start: () => `${formatDate(r.date)} ${formatTime(r.startMinutes)}`,
    destinations: () => stopCount(r),
    facility: () => r.facility ?? '–',
    contract: () => r.contract ?? '–',
    customer: () => r.customer ?? '–',
    distance: () => `${scheduleOf(r).distanceKm.toFixed(1)} km`,
    duration: () => formatDuration(scheduleOf(r).durationMin),
    failed: () => visitCount(r, 'failed'),
    skipped: () => visitCount(r, 'skipped'),
    late: () => lateCount(r),
  }
  const blocker = dispatchBlocker(r)

  return (
    <div
      role="row"
      data-index={index}
      style={{ height: ROW_HEIGHT }}
      className={cx('flex items-center border-b border-slate-100', selected ? 'bg-brand-50' : 'hover:bg-slate-50')}
    >
      <div role="cell" style={column(LEADING[0])} className="px-2 text-center">{number}</div>
      <div role="cell" style={column(LEADING[1])} className="px-2">
        <input type="checkbox" aria-label={`Select ${r.name}`} className="size-4 accent-brand-800" checked={selected} onChange={onToggle} />
      </div>
      <div role="cell" style={column(LEADING[2])} className="px-2">
        <button type="button" aria-label={r.locked ? 'Unlock route' : 'Lock route'} onClick={() => store.setLocked(r.id, !r.locked)}>
          {r.locked ? <Lock className="size-4" /> : <LockOpen className="size-4 text-slate-300" />}
        </button>
      </div>
      {shown !== undefined && (
        <div role="cell" style={column(SHOWN)} className="px-2">
          <button type="button" aria-label={shown ? `Hide ${r.name} from map` : `Show ${r.name} on map`} aria-pressed={!!shown} onClick={onToggleShown}>
            {shown ? <Eye className="size-4" style={{ color: shown }} /> : <EyeOff className="size-4 text-slate-300" />}
          </button>
        </div>
      )}
      <div role="cell" style={column(LEADING[3])} className="px-2">
        <span className="inline-flex items-stretch rounded-md border border-slate-200">
          <button type="button" onClick={() => openRoute(r.id)} className="px-3 py-1 font-medium hover:bg-slate-50">Open</button>
          <Menu className="h-full rounded-l-none border-l border-slate-200" label={<span className="sr-only">Actions for {r.name}</span>} items={menu(r)} />
        </span>
      </div>
      {columns.map((c) => (
        <div role="cell" key={c.key} style={column(c.width, c.fixed)} className="truncate px-2">{cell[c.key]()}</div>
      ))}
      <div role="cell" style={column(TRAILING)} className="px-2">
        {r.dispatchedAt ? (
          formatDate(r.dispatchedAt)
        ) : (
          <Button disabled={!!blocker} title={blocker ?? undefined} onClick={() => store.dispatch([r.id])}><CheckCircle2 className="size-4" />Dispatch</Button>
        )}
      </div>
    </div>
  )
}
