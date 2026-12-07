import { Pencil, Route as RouteIcon } from 'lucide-react'
import { LOCKED, useStore, type Route } from '@/entities/route'
import { StatusMenu } from '@/features/change-route-status'
import type { DialogState } from '@/features/manage-routes'
import { TIME_ZONE } from '@/shared/config'
import { formatDate, formatTime, timeZoneName } from '@/shared/lib'
import { Row, Section, SidePanel } from '@/shared/ui'

export function RoutePropertiesPanel({ route, onClose, onDialog }: { route: Route; onClose: () => void; onDialog: (dialog: DialogState) => void }) {
  const store = useStore()
  const editable = (label: string, value: string | null, kind: DialogState['kind']) => (
    <Row label={label}>
      <button
        type="button"
        disabled={route.locked}
        title={route.locked ? LOCKED : `Change ${label.toLowerCase()}`}
        onClick={() => onDialog({ kind, ids: [route.id] })}
        className="flex items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-1.5 text-left text-slate-900 hover:border-brand-600 disabled:bg-slate-50 disabled:hover:border-slate-200"
      >
        <span className="truncate">{value ?? <span className="text-slate-400">Not assigned</span>}</span>
        <Pencil className="size-4 shrink-0 text-slate-500" />
      </button>
    </Row>
  )
  const fixed = (label: string, value: string) => (
    <Row label={label}>
      <span className="rounded-md bg-slate-50 px-3 py-1.5">{value}</span>
    </Row>
  )
  return (
    <SidePanel title="Route Properties" icon={<RouteIcon className="size-5" />} onClose={onClose}>
      <Section title="General">
        <Row label="Route Name">
          <button type="button" disabled={route.locked} onClick={() => onDialog({ kind: 'rename', ids: [route.id] })} className="truncate rounded-md border border-slate-200 px-3 py-1.5 text-left text-slate-900 disabled:bg-slate-50">
            {route.name}
          </button>
        </Row>
        <div className="grid grid-cols-[8rem_1fr] items-center gap-2">
          <span className="text-slate-500">Route Status</span>
          <span><StatusMenu route={route} /></span>
        </div>
        {fixed('Time Zone', timeZoneName(route.date, TIME_ZONE))}
        {editable('Scheduled For', `${formatDate(route.date)} ${formatTime(route.startMinutes)}`, 'schedule')}
        {fixed('Dispatched', route.dispatchedAt ? formatDate(route.dispatchedAt) : 'No')}
        <Row label="Lock">
          <button type="button" onClick={() => store.setLocked(route.id, !route.locked)} className="rounded-md border border-slate-200 px-3 py-1.5 text-left">
            {route.locked ? 'Locked — unlock' : 'Unlocked — lock'}
          </button>
        </Row>
      </Section>
      <Section title="Assignment">
        {editable('User', route.driver, 'driver')}
        {editable('Vehicle', route.vehicle, 'vehicle')}
        {editable('Facility', route.facility, 'facility')}
      </Section>
      <Section title="Customer">{editable('Contract', route.contract, 'contract')}</Section>
    </SidePanel>
  )
}
