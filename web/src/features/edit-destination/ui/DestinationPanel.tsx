import { MapPin } from 'lucide-react'
import { useState, type InputHTMLAttributes } from 'react'
import { MAX_PAIR_LABEL, trackingLink, formatSkills, parseSkills, STOP_TYPE_LABELS, TimeWindows, VISIT_LABELS, VISIT_STATUSES, type Destination, type RouteSettings, type StopPatch, type StopType, type VisitStatus, type VisitTimes } from '@/entities/route'
import { formatDayTime, fromTimeInput, parsePoint, toTimeInput } from '@/shared/lib'
import { CustomFields, Row, Section, SidePanel, Toggle, inputClass } from '@/shared/ui'
import { AddressField } from './AddressField'
import { Notes } from './Notes'
import { Proofs } from './Proofs'

type TextKey = 'alias' | 'trackingNumber' | 'orderNo' | 'invoiceNo' | 'referenceNo' | 'serviceType' | 'serviceCode' | 'customerName' | 'phone' | 'email'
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

export function DestinationPanel({ destination: d, visit, settings, readOnly, onChange, onStatus, onAddNote, onRemoveNote, pictureUrl, onRemoveProof, onClose }: {
  destination: Destination
  /** The plan for this stop: minutes from midnight and durations in minutes. */
  visit: { arrival: number; departure: number; wait: number; service: number; late: boolean }
  settings: RouteSettings
  /** A locked route: its data is fixed, visits are still reported. */
  readOnly: boolean
  onChange: (patch: StopPatch) => void
  onStatus: (status: VisitStatus, times?: VisitTimes) => void
  onAddNote: (text: string) => void
  onRemoveNote: (id: number) => void
  /** Where the picture of a proof is. */
  pictureUrl: (proofId: number) => string
  onRemoveProof: (proofId: number) => void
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
  const reported = d.visitStatus !== 'pending'
  const clock = (label: string, key: 'arrivedAt' | 'departedAt') => {
    const value = d[key]
    return (
      <Row label={label}>
        <DraftInput
          type="time"
          value={value === null ? '' : toTimeInput(value)}
          onCommit={(v) => onStatus(d.visitStatus, { [key]: v ? fromTimeInput(v) : null })}
        />
      </Row>
    )
  }
  const onSite = d.arrivedAt !== null && d.departedAt !== null ? d.departedAt - d.arrivedAt : null
  const over = onSite === null ? 0 : onSite - Math.round(visit.service)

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
          <AddressField destination={d} onChange={onChange} />
          <Row label="Lat & Lng">
            <DraftInput
              readOnly={reported}
              title={reported ? 'A reported destination cannot be relocated' : undefined}
              value={`${d.lat.toFixed(6)}, ${d.lng.toFixed(6)}`}
              onCommit={(v) => {
                const point = parsePoint(v)
                if (point) onChange(point)
              }}
            />
          </Row>
          <Row label="Service Category">
            <select className={inputClass} value={d.stopType} onChange={(e) => onChange({ stopType: e.target.value as StopType })}>
              {Object.entries(STOP_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </Row>
          <Row label="Pair">
            <DraftInput
              maxLength={MAX_PAIR_LABEL}
              placeholder="Same as its pickup or drop-off"
              value={d.pair}
              onCommit={(v) => onChange({ pair: v.trim() })}
            />
          </Row>
          <Row label="Required Skills">
            <DraftInput
              placeholder="Skills of the driver or the vehicle, separated by commas"
              value={formatSkills(d.skills)}
              onCommit={(v) => onChange({ skills: parseSkills(v) })}
            />
          </Row>
          {text('Service Type', 'serviceType')}
          {text('Service Code', 'serviceCode')}
          <Row label="Service Time, min">
            <DraftInput type="number" min={0} value={Math.round(d.serviceSeconds / 60)} onCommit={(v) => onChange({ serviceSeconds: Math.round(amount(v) * 60) })} />
          </Row>
        </Section>
        {showAll && !d.isDepot && (
          <Section title="Customer">
            {text('Name', 'customerName')}
            {text('Phone', 'phone')}
            {text('Email', 'email')}
          </Section>
        )}
        {showAll && !d.isDepot && (
          <Section title="Order">
            {text('Tracking No', 'trackingNumber')}
            {d.trackingNumber.trim() !== '' && (
              <Row label="Tracking Page">
                <a href={trackingLink(d.trackingNumber.trim(), window.location.origin)} target="_blank" rel="noreferrer" className="text-brand-600 underline">
                  Open the tracking page
                </a>
              </Row>
            )}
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
        {showAll && !d.isDepot && (
          <Section title="Custom Data">
            <CustomFields value={d.custom} readOnly={readOnly} onChange={(custom) => onChange({ custom })} />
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
          {fact('Arrival Time', formatDayTime(visit.arrival))}
          {visit.wait >= 1 && fact('Wait Time', `${Math.round(visit.wait)} min`)}
          {fact('Departure Time', formatDayTime(visit.departure))}
          {fact('Time On Site', `${Math.round(visit.service)} min`)}
          {visit.late && <p className="text-xs text-red-700">Arrives after the time window has closed.</p>}
          {settings.serviceOverrideSeconds > 0 && <p className="text-xs text-amber-700">The route overrides service time for every destination.</p>}
        </Section>
      )}
      {!d.isDepot && reported && (
        <Section title="Reported Visit Details">
          {clock('Arrived At', 'arrivedAt')}
          {clock('Departed At', 'departedAt')}
          {onSite !== null && (
            <Row label="Reported On Site">
              <span className="px-3">
                {onSite} min{' '}
                <b className={over > 0 ? 'text-red-700' : 'text-go-600'}>{over > 0 ? `+${over}` : over}m</b>
              </span>
            </Row>
          )}
        </Section>
      )}
      {d.proofs.length > 0 && (
        <Section title={`Proof of Delivery (${d.proofs.length})`}>
          <Proofs proofs={d.proofs} pictureUrl={pictureUrl} onRemove={onRemoveProof} />
        </Section>
      )}
      <Section title={`Notes (${d.notes.length})`}>
        <Notes notes={d.notes} onAdd={onAddNote} onRemove={onRemoveNote} />
      </Section>
    </SidePanel>
  )
}
