import { ArrowLeft, Building2, CalendarClock, CalendarDays, MessageSquareText, CheckCircle2, FileText, Lock, Truck, User } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { LOCKED, dispatchBlocker, reverseBlocker, reverseEntireBlocker, useStore, type Route, type RoutePatch } from '@/entities/route'
import { StatusMenu } from '@/features/change-route-status'
import { MessageDriverDialog } from '@/features/message-driver'
import { DeleteRouteDialog, exportRoute, type DialogState } from '@/features/manage-routes'
import { TIME_ZONE } from '@/shared/config'
import { formatDate, formatTime, openManifest, openRouteList, timeZoneName } from '@/shared/lib'
import { Button, Menu } from '@/shared/ui'

export function RouteHeader({ route, listShown, infoShown, onToggleList, onToggleInfo, onProperties, onFit, onOpenSettings, onPickDestination, onDynamicInsert, onImport, onOptimize, onReverse, onDialog }: {
  route: Route
  listShown: boolean
  infoShown: boolean
  onToggleList: () => void
  onToggleInfo: () => void
  onProperties: () => void
  onFit: () => void
  onOpenSettings: () => void
  onPickDestination: () => void
  onDynamicInsert: () => void
  onImport: () => void
  onOptimize: () => void
  onReverse: () => void
  onDialog: (dialog: DialogState) => void
}) {
  const store = useStore()
  const [deleting, setDeleting] = useState(false)
  const [messaging, setMessaging] = useState(false)
  const locked = route.locked
  const lock = { disabled: locked, hint: locked ? LOCKED : undefined }
  const blocker = dispatchBlocker(route)
  const reversal = reverseBlocker(route)
  const entireReversal = reverseEntireBlocker(route)
  const dispatchAction = route.dispatchedAt
    ? { label: 'Cancel Dispatch', onSelect: () => store.cancelDispatch(route.id) }
    : { label: 'Dispatch', onSelect: () => store.dispatch([route.id]), disabled: !!blocker, hint: blocker ?? undefined }
  const update = (patch: RoutePatch) => store.update(route.id, patch)
  const ask = (kind: DialogState['kind']) => () => onDialog({ kind, ids: [route.id] })

  /** A button that shows who or what is assigned and changes it. */
  const assignment = (label: string, icon: ReactNode, value: string | null, options: string[], onChange: (v: string | null) => void, required = false, fixed = false) => {
    const content = (
      <span className="inline-flex items-center gap-2">
        {icon}
        <span className={value ? 'text-slate-900' : 'text-slate-500'}>{value ?? `Assign ${label}`}</span>
      </span>
    )
    const frame = 'h-9 whitespace-nowrap rounded-md border border-slate-200 px-2'
    if (fixed) {
      return <span aria-label={label} title={LOCKED} className={`inline-flex items-center bg-slate-50 opacity-60 ${frame}`}>{content}</span>
    }
    return (
      <Menu
        caret={false}
        className={frame}
        label={content}
        items={[
          ...options.map((option) => ({ label: option, checked: option === value, onSelect: () => onChange(option) })),
          'separator' as const,
          { label: 'Unassigned', checked: !value, onSelect: () => onChange(null), disabled: required, hint: required ? 'A dispatched route needs it' : undefined },
        ]}
      />
    )
  }
  const fact = (label: string, value: ReactNode) => (
    <div className="border-l border-slate-200 pl-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="whitespace-nowrap">{value}</div>
    </div>
  )

  return (
    <>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-200 px-3 py-2">
        <a href="#/routes" aria-label="Back to routes" className="rounded p-1.5 hover:bg-slate-100">
          <ArrowLeft className="size-5" />
        </a>
        <div className="mr-auto min-w-0">
          <h1 title={route.name} className="max-w-80 truncate text-xl font-semibold text-slate-900">{route.name}</h1>
          <nav className="-ml-2 flex">
            <Menu caret={false} label="File" items={[
              { label: 'Duplicate Route', onSelect: () => { store.duplicate([route.id]); openRouteList() } },
              { label: 'Print', onSelect: () => window.print() },
              { label: 'Export CSV', onSelect: () => exportRoute(route) },
              { label: 'View Manifest', onSelect: () => openManifest([route.id]) },
              { label: 'Share', onSelect: ask('share') },
              { label: 'Create Route Template', onSelect: ask('template'), disabled: !!route.recurrence, hint: route.recurrence ? 'This is a template already' : undefined },
            ]} />
            <Menu caret={false} label="Edit" items={[
              { label: 'Open Route Settings', onSelect: onOpenSettings },
              { label: 'Assign User', onSelect: ask('driver'), ...lock },
              { label: 'Assign Crew', onSelect: ask('crew'), ...lock },
              { label: 'Assign Vehicle', onSelect: ask('vehicle'), ...lock },
              { label: 'Assign Facility', onSelect: ask('facility') },
              { label: 'Assign Contract', onSelect: ask('contract') },
              { label: 'Assign Customer', onSelect: ask('customer') },
              { label: 'Reschedule', onSelect: ask('schedule'), ...lock },
              'separator',
              { label: locked ? 'Unlock Route' : 'Lock Route', onSelect: () => store.setLocked(route.id, !locked) },
              { label: 'Delete This Route', onSelect: () => setDeleting(true), ...lock },
            ]} />
            <Menu caret={false} label="View" items={[
              { label: 'Destination List', checked: listShown, onSelect: onToggleList },
              { label: 'Route Info', checked: infoShown, onSelect: onToggleInfo },
              { label: 'Route Properties', checked: false, onSelect: onProperties },
              { label: 'Fit Route on Map', checked: false, onSelect: onFit },
            ]} />
            <Menu caret={false} label="Insert" items={[
              { label: 'Destination (pick on map)', onSelect: onPickDestination, ...lock },
              { label: 'Destination by Address', onSelect: ask('address'), ...lock },
              { label: 'Destinations from File', onSelect: onImport, ...lock },
              { label: 'Break', onSelect: ask('breaks'), ...lock },
            ]} />
            <Menu caret={false} label="Route" items={[
              { label: 'Re-Optimize', onSelect: onOptimize, ...lock },
              { label: 'Reverse Route', onSelect: onReverse, disabled: !!reversal, hint: reversal ?? undefined },
              { label: 'Reverse Entire Route', onSelect: () => store.reverseEntire(route.id), disabled: !!entireReversal, hint: entireReversal ?? undefined },
              { label: 'Apply Service Time Rules', onSelect: () => store.applyServiceRules(route.id), disabled: route.locked || store.directory.serviceRules.length === 0, hint: route.locked ? LOCKED : store.directory.serviceRules.length === 0 ? 'There are no service time rules' : undefined },
              { label: 'Refresh Directions', onSelect: () => store.refreshRoads([route.id]), ...lock },
            ]} />
            <Menu caret={false} label="Operations" items={[dispatchAction, { label: 'Dynamic Insert', onSelect: onDynamicInsert }]} />
          </nav>
        </div>

        <div>
          <div className="px-2 text-xs text-slate-500">Route Status</div>
          <StatusMenu route={route} />
        </div>
        {fact('Time Zone', timeZoneName(route.date, TIME_ZONE))}
        <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
          <CalendarDays className="size-4" />
          <button type="button" disabled={locked} title={locked ? LOCKED : 'Reschedule'} onClick={ask('schedule')} className="text-left enabled:hover:text-brand-600">
            <span className="block text-xs text-slate-500">{route.status === 'planned' ? 'Scheduled for' : 'Started at'}</span>
            <span className="block whitespace-nowrap">{formatDate(route.date)} {formatTime(route.startMinutes)}</span>
          </button>
        </div>
        <button type="button" aria-label="Message the driver" title="Message the Driver" onClick={() => setMessaging(true)} className="relative rounded p-1.5 hover:bg-slate-100">
          <MessageSquareText className="size-5" />
          {!!route.messages?.length && <span className="absolute -top-0.5 -right-0.5 rounded-full bg-brand-800 px-1 text-[10px] leading-4 text-white">{route.messages.length}</span>}
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {assignment('User', <User className="size-4" />, route.driver, store.directory.drivers, (v) => update({ driver: v }), !!route.dispatchedAt, locked)}
          {assignment('Vehicle', <Truck className="size-4" />, route.vehicle, store.directory.vehicles.map((v) => v.name), (v) => update({ vehicle: v }), !!route.dispatchedAt, locked)}
          {assignment('Facility', <Building2 className="size-4" />, route.facility, store.directory.facilities, (v) => update({ facility: v }))}
          {assignment('Contract', <FileText className="size-4" />, route.contract, store.directory.contracts, (v) => update({ contract: v }))}
          {route.dispatchedAt ? (
            <div className="flex items-center gap-2">
              <CheckCircle2 className="size-5" />
              <div>
                <div className="text-xs text-slate-500">Dispatched</div>
                <div className="whitespace-nowrap">{formatDate(route.dispatchedAt)}</div>
              </div>
            </div>
          ) : (
            <Button variant="primary" className="px-4" disabled={!!blocker} title={blocker ?? undefined} onClick={() => store.dispatch([route.id])}>Dispatch</Button>
          )}
        </div>
      </header>

      {route.recurrence && (
        <div role="status" className="flex items-center gap-2 border-b border-sky-200 bg-sky-50 px-4 py-1.5 text-sky-800">
          <CalendarClock className="size-4" />
          Route template: it is never driven, and makes routes on the days of its schedule.
          <a href="#/templates" className="underline">Open Route Templates</a>
        </div>
      )}

      {locked && (
        <div role="status" className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-amber-800">
          <Lock className="size-4" />
          Route is locked.
          <button type="button" className="underline" onClick={() => store.setLocked(route.id, false)}>Unlock</button>
          {route.dispatchedAt && <button type="button" className="underline" onClick={() => store.cancelDispatch(route.id)}>Cancel Dispatch</button>}
        </div>
      )}
      {deleting && <DeleteRouteDialog route={route} onClose={() => setDeleting(false)} />}
      {messaging && <MessageDriverDialog route={route} onClose={() => setMessaging(false)} />}
    </>
  )
}
