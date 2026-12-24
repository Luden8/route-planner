import { useState, type ReactNode } from 'react'
import { BLANK_CONTACT } from '../model/contacts'
import { windowsBlocker } from '../model/rules'
import { STOP_TYPE_LABELS, type Contact, type Geofence, type NewContact, type StopType } from '../model/types'
import { AddressSearch } from './AddressSearch'
import { TimeWindows } from './TimeWindows'
import { parsePoint } from '@/shared/lib'
import { Button, CustomFields, Drawer, Field, inputClass } from '@/shared/ui'

const TEXTS = [['firstName', 'First Name'], ['lastName', 'Last Name'], ['phone', 'Phone'], ['email', 'Email'], ['group', 'Group'], ['referenceNo', 'Reference Number']] as const
const NUMBERS = [['priority', 'Priority'], ['pieces', 'Pieces'], ['weight', 'Weight'], ['cube', 'Cube'], ['revenue', 'Revenue']] as const
const grid = 'grid gap-3 sm:grid-cols-2'
const heading = 'pt-2 text-base font-semibold text-slate-900'

/** A new contact, or the changes of one. Nothing is kept until Save. */
export function ContactDrawer({ contact, title, extra, geofence, blocked, onSave, onClose }: {
  /** What is edited, without its id; null starts from a blank one. */
  contact: NewContact | null
  title?: string
  /** More to fill in, shown after the address. */
  extra?: ReactNode
  /** Edits the area of the client, if the page can: it gets the area and the place of the client. */
  geofence?: (props: { value: Geofence | undefined; at: { lat: number; lng: number } | null; onChange: (value: Geofence | undefined) => void }) => ReactNode
  /** Why it cannot be saved yet, if it cannot, apart from what the drawer itself sees wrong. */
  blocked?: boolean
  /** Resolves to whether it was saved. */
  onSave: (contact: NewContact) => Promise<boolean>
  onClose: () => void
}) {
  const [draft, setDraft] = useState<NewContact>(() => {
    if (!contact) return BLANK_CONTACT
    const { id: _, ...rest } = contact as Contact
    return rest
  })
  const [coords, setCoords] = useState(contact ? `${contact.lat}, ${contact.lng}` : '')
  const [saving, setSaving] = useState(false)
  const set = (change: Partial<NewContact>) => setDraft((d) => ({ ...d, ...change }))
  const point = parsePoint(coords)
  const ready = draft.address.trim() !== '' && point !== null && !windowsBlocker(draft.timeWindows) && !saving && !blocked

  const save = () => {
    if (!point) return
    setSaving(true)
    void onSave({ ...draft, ...point }).then((ok) => {
      setSaving(false)
      if (ok) onClose()
    })
  }

  return (
    <Drawer
      title={title ?? (contact ? 'Edit Address' : 'Add Address')}
      width="max-w-xl"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!ready} onClick={save}>Save</Button>
        </>
      }
    >
      <div className="min-w-0 flex-1 space-y-3 overflow-auto p-5 text-sm">
        <AddressSearch
          onPick={(place) => {
            set({ address: place.label.slice(0, 200) })
            setCoords(`${place.lat.toFixed(6)}, ${place.lng.toFixed(6)}`)
          }}
        />
        <Field label="Alias"><input maxLength={200} placeholder="Takes the address when empty" className={inputClass} value={draft.alias} onChange={(e) => set({ alias: e.target.value })} /></Field>
        <Field label="Address"><input maxLength={200} className={inputClass} value={draft.address} onChange={(e) => set({ address: e.target.value })} /></Field>
        <Field label="Lat & Lng"><input placeholder="29.7648, -95.3604" className={inputClass} value={coords} onChange={(e) => setCoords(e.target.value)} /></Field>

        {extra}

        <h3 className={heading}>Contact</h3>
        <div className={grid}>
          {TEXTS.map(([key, label]) => (
            <Field key={key} label={label}><input maxLength={500} className={inputClass} value={draft[key]} onChange={(e) => set({ [key]: e.target.value })} /></Field>
          ))}
        </div>

        <h3 className={heading}>Order</h3>
        <div className={grid}>
          <Field label="Type">
            <select className={inputClass} value={draft.stopType} onChange={(e) => set({ stopType: e.target.value as StopType })}>
              {Object.entries(STOP_TYPE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </Field>
          <Field label="Service Time, min">
            <input type="number" min={0} max={1440} className={inputClass} value={draft.serviceSeconds / 60} onChange={(e) => set({ serviceSeconds: Math.round(Math.min(1440, Math.max(0, Number(e.target.value) || 0)) * 60) })} />
          </Field>
          {NUMBERS.map(([key, label]) => (
            <Field key={key} label={label}>
              <input
                type="number"
                min={0}
                className={inputClass}
                value={draft[key] || ''}
                onChange={(e) => {
                  const value = Math.max(0, Number(e.target.value) || 0)
                  set({ [key]: key === 'priority' ? Math.round(value) : value })
                }}
              />
            </Field>
          ))}
        </div>

        <h3 className={heading}>Time Windows</h3>
        <TimeWindows live value={draft.timeWindows} onSave={(timeWindows) => set({ timeWindows })} />

        {geofence && (
          <>
            <h3 className={heading}>Geofence</h3>
            {geofence({ value: draft.geofence, at: point, onChange: (value) => set({ geofence: value }) })}
          </>
        )}

        <h3 className={heading}>Custom Data</h3>
        <CustomFields
          value={draft.custom}
          onChange={(changes) =>
            set({
              custom: changes.reduce(
                (all, { name, value }) => [...all.filter((f) => f.name !== name), ...(value ? [{ name, value }] : [])],
                draft.custom,
              ),
            })
          }
        />
      </div>
    </Drawer>
  )
}
