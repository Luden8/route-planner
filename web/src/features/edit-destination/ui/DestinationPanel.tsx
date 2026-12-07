import { MapPin } from 'lucide-react'
import { useState, type InputHTMLAttributes } from 'react'
import { STOP_TYPE_LABELS, VISIT_LABELS, VISIT_STATUSES, type Destination, type RouteSettings, type StopPatch, type StopType, type VisitStatus } from '@/entities/route'
import { formatTime } from '@/shared/lib'
import { Row, Section, SidePanel, Toggle, inputClass } from '@/shared/ui'
import { Notes } from './Notes'
import { TimeWindows } from './TimeWindows'

type TextKey = 'alias' | 'address' | 'trackingNumber' | 'orderNo' | 'invoiceNo' | 'referenceNo'
type NumberKey = 'revenue' | 'cost' | 'cube' | 'pieces' | 'weight' | 'priority'

/** The API takes no negative numbers, and priority is a whole one. */
const amount = (text: string, whole = false) => {
  const n = Math.max(0, Number(text) || 0)
  return whole ? Math.round(n) : n
}

/** Keeps what is being typed and reports it on leaving the field or Enter. */
function DraftInput({ value, onCommit, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string | number
  onCommit: (value: string) => void
}) {
  return (
    <input
      {...props}
      // A new saved value starts a new draft.
      key={value}
      defaultValue={value}
      className={inputClass}
      onBlur={(e) => {
        if (e.target.value === String(value)) return
        onCommit(e.target.value)
        // What was typed may be corrected to the old value, which would not redraw the field.
        e.target.value = String(value)
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}

export function DestinationPanel({ destination: d, visit, settings, readOnly, onChange, onStatus, onAddNote, onRemoveNote, onClose }: {
  destination: Destination
  /** The plan for this stop: minutes from midnight and durations in minutes. */
  visit: { arrival: number; departure: number; wait: number; service: number; late: boolean }
  settings: RouteSettings
  /** A locked route: its data is fixed, visits are still reported. */
  readOnly: boolean
  onChange: (patch: StopPatch) => void
  onStatus: (status: VisitStatus) => void
  onAddNote: (text: string) => void
  onRemoveNote: (id: number) => void
  onClose: () => void
}) {
  const [showAll, setShowAll] = useState(true)
  const text = (label: string, key: TextKey) => (
    <Row label={label}>
      <DraftInput maxLength={500} value={d[key]} onCommit={(v) => onChange({ [key]: v })} />
    </Row>
  )
  const fact = (label: string, value: string) => (
    <Row label={label}>
      <input readOnly className={inputClass} value={value} />
    </Row>
  )
  const number = (label: string, key: NumberKey) => (
    <Row label={label}>
      <DraftInput type="number" min={0} value={d[key]} onCommit={(v) => onChange({ [key]: amount(v, key === 'priority') })} />
    </Row>
  )
  const locked = 'disabled:text-slate-400'

  return (
    <SidePanel
      title="Destination Info"
      icon={<MapPin className="size-5" />}
      onClose={onClose}
      actions={<span className="flex items-center gap-2">Show All<Toggle label="Show all fields" checked={showAll} onChange={setShowAll} /></span>}
    >
      <fieldset disabled={readOnly} className={locked}>
        <Section title="Address">
          {text('Alias', 'alias')}
          {text('Address', 'address')}
          <Row label="Lat & Lng">
            <input readOnly className={inputClass} value={`${d.lat.toFixed(6)}, ${d.lng.toFixed(6)}`} />
          </Row>
          <Row label="Service Category">
            <select className={inputClass} value={d.stopType} onChange={(e) => onChange({ stopType: e.target.value as StopType })}>
              {Object.entries(STOP_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </Row>
          <Row label="Service Time, min">
            <DraftInput type="number" min={0} value={Math.round(d.serviceSeconds / 60)} onCommit={(v) => onChange({ serviceSeconds: Math.round(amount(v) * 60) })} />
          </Row>
        </Section>
        {showAll && !d.isDepot && (
          <Section title="Order">
            {text('Tracking No', 'trackingNumber')}
            {text('Order ID', 'orderNo')}
            {text('Invoice No', 'invoiceNo')}
            {text('Reference No', 'referenceNo')}
            {number('Revenue, $', 'revenue')}
            {number('Cost, $', 'cost')}
            {number('Cube', 'cube')}
            {number('Pieces', 'pieces')}
            {number('Weight', 'weight')}
            {number('Priority (0 = top)', 'priority')}
          </Section>
        )}
        {!d.isDepot && (
          <Section title="Time Windows">
            <TimeWindows key={JSON.stringify(d.timeWindows)} value={d.timeWindows} onSave={(timeWindows) => onChange({ timeWindows })} />
          </Section>
        )}
      </fieldset>
      {!d.isDepot && (
        <Section title="Planned Visit Details">
          <Row label="Status">
            <select className={inputClass} value={d.visitStatus} onChange={(e) => onStatus(e.target.value as VisitStatus)}>
              {VISIT_STATUSES.map((status) => (
                <option key={status} value={status}>{VISIT_LABELS[status]}</option>
              ))}
            </select>
          </Row>
          {fact('Arrival Time', formatTime(visit.arrival))}
          {visit.wait >= 1 && fact('Wait Time', `${Math.round(visit.wait)} min`)}
          {fact('Departure Time', formatTime(visit.departure))}
          {fact('Time On Site', `${Math.round(visit.service)} min`)}
          {visit.late && <p className="text-xs text-red-700">Arrives after the time window has closed.</p>}
          {settings.serviceOverrideSeconds > 0 && <p className="text-xs text-amber-700">The route overrides service time for every destination.</p>}
        </Section>
      )}
      <Section title={`Notes (${d.notes.length})`}>
        <Notes notes={d.notes} onAdd={onAddNote} onRemove={onRemoveNote} />
      </Section>
    </SidePanel>
  )
}
