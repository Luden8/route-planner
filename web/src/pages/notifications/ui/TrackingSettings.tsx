import { ExternalLink } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import {
  CUSTOM_FIELD_PREFIX, GALLERY_MODES, MAX_ORDER_TITLE, MAX_TRACKING_PHONE, ORDER_FIELDS, orderFieldLabel, useStore,
  type TrackingPageSettings,
} from '@/entities/route'
import { fromTimeInput, toTimeInput } from '@/shared/lib'
import { Button, Field, Modal, Toggle, inputClass } from '@/shared/ui'

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="mb-3 font-semibold text-slate-900">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-3">
      <Toggle label={label} checked={checked} onChange={onChange} />
      <div>
        <div className="font-medium text-slate-800">{label}</div>
        {hint && <div className="text-slate-500">{hint}</div>}
      </div>
    </div>
  )
}

/** A length of time, written as hours and minutes. */
function Clock({ label, value, max, onChange, hint }: { label: string; value: number; max: number; onChange: (minutes: number) => void; hint?: string }) {
  return (
    <div className="w-72">
      <Field label={label}>
        <input
          key={value}
          type="time"
          aria-label={label}
          className={inputClass}
          defaultValue={toTimeInput(value)}
          onBlur={(e) => {
            const minutes = e.target.value ? Math.min(fromTimeInput(e.target.value), max) : value
            e.target.value = toTimeInput(minutes)
            if (minutes !== value) onChange(minutes)
          }}
        />
      </Field>
      {hint && <p className="mt-1 text-slate-500">{hint}</p>}
    </div>
  )
}

function Hours({ label, value, onChange, hint }: { label: string; value: number; onChange: (hours: number) => void; hint: string }) {
  return (
    <div className="w-72">
      <Field label={label}>
        <input aria-label={label} type="number" min={0} max={8760} className={inputClass} value={value} onChange={(e) => onChange(Math.max(0, Math.min(8760, Math.floor(Number(e.target.value) || 0))))} />
      </Field>
      <p className="mt-1 text-slate-500">{hint}</p>
    </div>
  )
}

/** How the page where a customer follows an order looks, and when it hides things. */
export function TrackingSettings() {
  const { directory, setTrackingPage } = useStore()
  const saved = directory.trackingPage
  const [draft, setDraft] = useState<TrackingPageSettings>(saved)
  const [fields, setFields] = useState(false)
  // What the server kept, such as an address without its last slash, takes the place of what was typed.
  useEffect(() => setDraft(saved), [saved])
  const set = <K extends keyof TrackingPageSettings>(key: K, value: TrackingPageSettings[K]) => setDraft((d) => ({ ...d, [key]: value }))
  const changed = JSON.stringify(draft) !== JSON.stringify(saved)
  const badBase = draft.baseUrl.trim() !== '' && !/^https?:\/\/[^\s/]+/i.test(draft.baseUrl.trim())
  const badLogo = draft.logoUrl.trim() !== '' && !/^https?:\/\/[^\s/]+/i.test(draft.logoUrl.trim())

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" disabled={!changed || badLogo || badBase} onClick={() => setTrackingPage({ ...draft, logoUrl: draft.logoUrl.trim(), baseUrl: draft.baseUrl.trim(), phone: draft.phone.trim(), orderTitle: draft.orderTitle.trim() })}>
          Save Tracking Page
        </Button>
        {changed && <Button onClick={() => setDraft(saved)}>Discard Changes</Button>}
        <a href="#/track" target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium hover:bg-slate-50">
          Open Your Customer Portal <ExternalLink className="size-4" />
        </a>
      </div>

      <Block title="Page Address">
        <div className="max-w-xl">
          <Field label="Address of the Pages for Customers">
            <input aria-label="Address of the Pages for Customers" className={inputClass} maxLength={500} placeholder="https://track.example.com" value={draft.baseUrl} onChange={(e) => set('baseUrl', e.target.value)} />
          </Field>
          {badBase && <p role="alert" className="mt-1 text-red-700">The address is a web address that begins with http:// or https://.</p>}
          <p className="mt-1 text-slate-500">
            The links <code>{'{{tracking_link}}'}</code> and <code>{'{{driver_rating_short_link}}'}</code> in a message begin with it. Empty leaves them as a path.
          </p>
        </div>
      </Block>

      <Block title="Logo">
        <div className="max-w-xl">
          <Field label="Logo Image URL">
            <input aria-label="Logo Image URL" className={inputClass} maxLength={500} placeholder="https://example.com/logo.png" value={draft.logoUrl} onChange={(e) => set('logoUrl', e.target.value)} />
          </Field>
          {badLogo && <p role="alert" className="mt-1 text-red-700">The logo is a web address that begins with http:// or https://.</p>}
          <p className="mt-1 text-slate-500">The picture must be at a public address. It is shown at the top of the page.</p>
        </div>
      </Block>

      <Block title="Driver">
        <Switch label="Show Driver's Name" checked={!draft.hideDriverName} onChange={(v) => set('hideDriverName', !v)} />
        <div className="max-w-xs">
          <Field label="Phone Number">
            <input aria-label="Phone Number" className={inputClass} maxLength={MAX_TRACKING_PHONE} placeholder="Nothing is shown while it is empty" value={draft.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
        </div>
      </Block>

      <Block title="Map">
        <Switch label="Display Destination Address" hint="The address and the customer's place on the map." checked={!draft.hideAddress} onChange={(v) => set('hideAddress', !v)} />
      </Block>

      <Block title="Order Information">
        <div className="max-w-xs">
          <Field label="Custom Title">
            <input aria-label="Custom Title" className={inputClass} maxLength={MAX_ORDER_TITLE} placeholder="Order Information" value={draft.orderTitle} onChange={(e) => set('orderTitle', e.target.value)} />
          </Field>
        </div>
        <p className="text-slate-500">
          Shown: {draft.orderFields.length > 0 ? draft.orderFields.map(orderFieldLabel).join(', ') : 'nothing'}.
        </p>
        <Button onClick={() => setFields(true)}>Manage Order Information</Button>
      </Block>

      <Block title="Gallery Settings">
        <Switch label="Enable Gallery" hint="The photos the driver took at the stop." checked={draft.gallery !== 'off'} onChange={(v) => set('gallery', v ? 'all' : 'off')} />
        {draft.gallery !== 'off' && (
          <div role="radiogroup" aria-label="Images" className="flex flex-wrap gap-4">
            {(['all', 'first', 'last'] as const).map((mode) => (
              <label key={mode} className="flex items-center gap-2">
                <input type="radio" name="gallery" className="size-4 accent-brand-800" checked={draft.gallery === mode} onChange={() => set('gallery', mode)} />
                {GALLERY_MODES[mode]}
              </label>
            ))}
          </div>
        )}
        <Switch label="Show Note Details" hint="The notes written at the stop." checked={draft.showNotes} onChange={(v) => set('showNotes', v)} />
      </Block>

      <Block title="General Tracking Page Settings">
        <div className="flex flex-wrap gap-6">
          <Clock label="ETA Padding (HH:MM)" value={draft.etaPadding} max={720} onChange={(v) => set('etaPadding', v)} hint="Added to the arrival time to make a window." />
          <Clock label="Time to Arrival to Show Driver on Map (HH:MM)" value={draft.driverWithin} max={1440} onChange={(v) => set('driverWithin', v)} hint="00:00 shows the driver as soon as the route starts." />
        </div>
        <div className="flex flex-wrap gap-6">
          <Hours label="Tracking Page Expiration (Hours)" value={draft.expireHours} onChange={(v) => set('expireHours', v)} hint="Hours after the visit when the details are hidden. 0 keeps them." />
          <Hours label="Hide Customer Location After (Hours)" value={draft.hideAddressHours} onChange={(v) => set('hideAddressHours', v)} hint="Hours after the visit when the address is hidden. 0 keeps it." />
        </div>
        <div className="max-w-xs">
          <Field label="Arrival Time">
            <select aria-label="Arrival Time" className={inputClass} value={draft.etaSource} onChange={(e) => set('etaSource', e.target.value as TrackingPageSettings['etaSource'])}>
              <option value="planned">Planned ETA</option>
              <option value="predicted">Predicted ETA</option>
            </select>
          </Field>
          <p className="mt-1 text-slate-500">Predicted moves the plan by how late the driver was at the last stop they reported.</p>
        </div>
      </Block>

      {fields && <FieldsDialog chosen={draft.orderFields} onSave={(list) => set('orderFields', list)} onClose={() => setFields(false)} />}
    </div>
  )
}

function FieldsDialog({ chosen, onSave, onClose }: { chosen: string[]; onSave: (fields: string[]) => void; onClose: () => void }) {
  const [list, setList] = useState(chosen)
  const [own, setOwn] = useState('')
  const toggle = (key: string, on: boolean) => setList((l) => (on ? [...l, key] : l.filter((k) => k !== key)))
  const customs = list.filter((k) => k.startsWith(CUSTOM_FIELD_PREFIX))
  const ownKey = `${CUSTOM_FIELD_PREFIX}${own.trim()}`
  const add = () => {
    if (own.trim() && !list.includes(ownKey)) setList([...list, ownKey])
    setOwn('')
  }
  return (
    <Modal title="Manage Order Information" onClose={onClose} onSubmit={() => (onSave(list), onClose())}>
      <p className="text-slate-500">The customer sees the ticked fields, in the order they were ticked. A field with nothing in it is left out.</p>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {Object.entries(ORDER_FIELDS).map(([key, label]) => (
          <li key={key}>
            <label className="flex items-center gap-2">
              <input type="checkbox" className="size-4 accent-brand-800" checked={list.includes(key)} onChange={(e) => toggle(key, e.target.checked)} />
              {label}
            </label>
          </li>
        ))}
        {customs.map((key) => (
          <li key={key}>
            <label className="flex items-center gap-2">
              <input type="checkbox" className="size-4 accent-brand-800" checked onChange={() => toggle(key, false)} />
              {orderFieldLabel(key)} <span className="text-xs text-slate-400">own field</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Field label="Own field of the stop">
            <input
              aria-label="Own field of the stop"
              className={inputClass}
              maxLength={100}
              value={own}
              onChange={(e) => setOwn(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
            />
          </Field>
        </div>
        <Button onClick={add} disabled={!own.trim()}>Add Field</Button>
      </div>
    </Modal>
  )
}
