import { Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BREAK_TYPES, LOCKED, MAX_BREAKS, MAX_BREAK_MINUTES, dispatchBlocker, editBlocker, mergeBlocker, reverseBlocker, useStore, type Break, type BreakType, type RoutePatch } from '@/entities/route'
import { EQUIPMENT } from '@/shared/config'
import { addDays, formatDate, fromTimeInput, toTimeInput } from '@/shared/lib'
import { Button, Field, Modal, Select, inputClass } from '@/shared/ui'
import { AddAddressDialog } from './AddAddressDialog'
import { ShareDialog } from './ShareDialog'

export interface DialogState {
  kind:
    | 'create' | 'rename' | 'driver' | 'vehicle' | 'facility' | 'contract' | 'customer' | 'crew' | 'equipment' | 'custom' | 'breaks'
    | 'schedule' | 'dispatch' | 'remove' | 'optimize' | 'reverse' | 'merge' | 'repeat' | 'template' | 'share' | 'address'
  ids: string[]
}

type FormKind = Exclude<DialogState['kind'], 'share' | 'address'>

const TITLES: Record<FormKind, string> = {
  create: 'Plan New Route',
  rename: 'Rename Route',
  driver: 'Assign User',
  vehicle: 'Assign Vehicle',
  facility: 'Assign Facility',
  contract: 'Assign Contract',
  customer: 'Assign Customer',
  crew: 'Assign Crew',
  equipment: 'Equipment Types',
  custom: 'Manage Custom Data',
  breaks: 'Insert Breaks',
  optimize: 'Re-Optimize Routes',
  reverse: 'Reverse Routes',
  merge: 'Merge Selected Routes',
  repeat: 'Create Recurring Schedule',
  template: 'Create Route Template',
  schedule: 'Change Start Time',
  dispatch: 'Dispatch Routes',
  remove: 'Remove Routes',
}

const SUBMIT: Partial<Record<FormKind, string>> = {
  create: 'Create',
  remove: 'Remove',
  dispatch: 'Dispatch',
  optimize: 'Re-Optimize',
  reverse: 'Reverse',
  merge: 'Merge',
  repeat: 'Create',
  template: 'Create',
}

/** The dialogs that only change fields of the routes. */
const EDITS: FormKind[] = ['rename', 'driver', 'vehicle', 'facility', 'contract', 'customer', 'crew', 'equipment', 'custom', 'breaks', 'schedule']

const NEW_BREAK: Break = { type: 'elapsed', after: 240, minutes: 30, repeats: 1 }

const REPEATS = { 1: 'Daily', 7: 'Weekly', 14: 'Every 2 weeks', 28: 'Every 4 weeks' }

interface Props {
  state: DialogState
  onClose: () => void
  onCreated: (id: string) => void
  onRemoved: () => void
}

export function RouteDialog(props: Props) {
  const { kind, ids } = props.state
  const route = useStore().routes.find((r) => r.id === ids[0])
  if (kind === 'share') return route ? <ShareDialog route={route} onClose={props.onClose} /> : null
  if (kind === 'address') return route ? <AddAddressDialog route={route} onClose={props.onClose} /> : null
  return <RouteForm {...props} kind={kind} />
}

function RouteForm({ state, kind, onClose, onCreated, onRemoved }: Props & { kind: FormKind }) {
  const store = useStore()
  const targets = state.ids.flatMap((id) => store.routes.find((r) => r.id === id) ?? [])
  const first = targets[0]
  const [name, setName] = useState(first?.name ?? 'New Route')
  const [date, setDate] = useState(first?.date ?? store.today)
  const [time, setTime] = useState(toTimeInput(first?.startMinutes ?? 540))
  const [driver, setDriver] = useState(first?.driver ?? null)
  const [vehicle, setVehicle] = useState(first?.vehicle ?? null)
  const [facility, setFacility] = useState(first?.facility ?? null)
  const [contract, setContract] = useState(first?.contract ?? null)
  const [customer, setCustomer] = useState(first?.customer ?? null)
  const [crew, setCrew] = useState(first?.crew ?? null)
  const [equipment, setEquipment] = useState(first?.equipment ?? [])
  const [field, setField] = useState({ name: '', value: '' })
  const [breaks, setBreaks] = useState<Break[]>(first?.breaks.length ? first.breaks : [NEW_BREAK])
  const [every, setEvery] = useState(7)
  const [times, setTimes] = useState(4)
  const [kept, setKept] = useState(first?.id ?? '')
  /** The profile a new route starts from; empty for none. The default one is taken until a choice is made. */
  const [profile, setProfile] = useState('')
  const chosenProfile = useRef(false)
  const pickProfile = (choice: string) => {
    setProfile(choice)
    const found = store.directory.profiles.find((p) => p.name === choice)
    if (found) setTime(toTimeInput(found.startMinutes))
  }
  useEffect(() => {
    if (kind === 'create' && !chosenProfile.current && store.directory.defaultProfile) {
      chosenProfile.current = true
      pickProfile(store.directory.defaultProfile)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.directory.defaultProfile])

  const patch: RoutePatch =
    kind === 'rename' ? { name: name.trim() }
    : kind === 'driver' ? { driver }
    : kind === 'vehicle' ? { vehicle }
    : kind === 'facility' ? { facility }
    : kind === 'contract' ? { contract }
    : kind === 'customer' ? { customer }
    : kind === 'crew' ? { crew }
    : kind === 'equipment' ? { equipment }
    : kind === 'custom' ? { custom: [{ name: field.name.trim(), value: field.value.trim() }] }
    : kind === 'breaks' ? { breaks }
    : kind === 'schedule' ? { date, startMinutes: fromTimeInput(time) }
    : {}
  // Why each selected route will be left alone.
  const skipped = new Map<string, number>()
  let skippedCount = 0
  for (const r of targets) {
    const reason =
      kind === 'dispatch' ? dispatchBlocker(r)
      : kind === 'remove' || kind === 'optimize' ? (r.locked ? LOCKED : null)
      : kind === 'reverse' ? reverseBlocker(r)
      : EDITS.includes(kind) ? editBlocker(r, patch)
      : null
    if (!reason) continue
    skipped.set(reason, (skipped.get(reason) ?? 0) + 1)
    skippedCount++
  }
  const applicable = targets.length - skippedCount
  const merging = kind === 'merge' ? mergeBlocker(targets) : null
  const incomplete =
    (kind === 'custom' && !field.name.trim()) ||
    (kind === 'template' && !name.trim()) ||
    (kind === 'breaks' && breaks.some((b) => b.after < 1 || b.after > 1440 || b.minutes < 1 || b.minutes > MAX_BREAK_MINUTES || b.repeats < 1 || b.repeats > 10))

  const submit = () => {
    const { ids } = state
    if (kind === 'create') {
      void store.create(name.trim() || 'New Route', date, fromTimeInput(time), profile ? { stops: [], keepOrder: false, profile } : undefined).then((id) => id && onCreated(id))
    } else if (kind === 'dispatch') {
      store.dispatch(ids)
    } else if (kind === 'optimize') {
      store.optimizeMany(ids)
    } else if (kind === 'reverse') {
      store.reverseMany(ids)
    } else if (kind === 'merge') {
      store.merge([kept, ...ids.filter((id) => id !== kept)])
      // The originals stay, but the work on them is done.
      onRemoved()
    } else if (kind === 'repeat') {
      store.repeat(ids[0], every, times)
    } else if (kind === 'template') {
      void store.createTemplate(ids[0], name.trim()).then((id) => id && (window.location.hash = '#/templates'))
    } else if (kind === 'remove') {
      store.remove(ids)
      onRemoved()
    } else if (kind !== 'rename' || name.trim()) {
      store.update(ids, patch)
    }
    onClose()
  }

  const assign = (label: string, value: string | null, options: string[], onChange: (v: string | null) => void) => (
    <Field label={label}><Select value={value} options={options} onChange={onChange} empty="Unassigned" /></Field>
  )
  const setBreak = (i: number, change: Partial<Break>) => setBreaks(breaks.map((b, at) => (at === i ? { ...b, ...change } : b)))

  return (
    <Modal
      title={TITLES[kind]}
      onClose={onClose}
      onSubmit={submit}
      submitLabel={SUBMIT[kind] ?? 'Save'}
      submitDisabled={incomplete || !!merging || (kind !== 'create' && applicable === 0)}
    >
      {kind === 'template' && (
        <Field label="Template Name">
          <input autoFocus required maxLength={200} className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
      )}
      {(kind === 'create' || kind === 'rename') && (
        <Field label="Route Name">
          <input autoFocus required maxLength={200} className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
      )}
      {(kind === 'create' || kind === 'schedule') && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start Date">
            <input type="date" required className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Start Time">
            <input type="time" required className={inputClass} value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </div>
      )}
      {kind === 'create' && store.directory.profiles.length > 0 && (
        <Field label="Optimization Profile">
          <select
            aria-label="Optimization Profile"
            className={inputClass}
            value={profile}
            onChange={(e) => {
              chosenProfile.current = true
              pickProfile(e.target.value)
            }}
          >
            <option value="">No profile</option>
            {store.directory.profiles.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
          </select>
        </Field>
      )}
      {kind === 'driver' && assign('User', driver, store.directory.drivers, setDriver)}
      {kind === 'vehicle' && assign('Vehicle', vehicle, store.directory.vehicles.map((v) => v.name), setVehicle)}
      {kind === 'facility' && assign('Facility', facility, store.directory.facilities, setFacility)}
      {kind === 'contract' && assign('Contract', contract, store.directory.contracts, setContract)}
      {kind === 'customer' && assign('Customer', customer, store.directory.customers, setCustomer)}
      {kind === 'crew' && assign('Crew', crew, store.directory.crews, setCrew)}
      {kind === 'equipment' && (
        <fieldset>
          {EQUIPMENT.map((item) => (
            <label key={item} className="flex items-center gap-2 py-1">
              <input type="checkbox" className="size-4 accent-brand-800" checked={equipment.includes(item)} onChange={(e) => setEquipment(e.target.checked ? [...equipment, item] : equipment.filter((x) => x !== item))} />
              {item}
            </label>
          ))}
        </fieldset>
      )}
      {kind === 'custom' && (
        <>
          <Field label="Field Name">
            <input autoFocus required maxLength={100} className={inputClass} value={field.name} onChange={(e) => setField({ ...field, name: e.target.value })} />
          </Field>
          <Field label="Value (empty removes the field)">
            <input maxLength={500} className={inputClass} value={field.value} onChange={(e) => setField({ ...field, value: e.target.value })} />
          </Field>
        </>
      )}
      {kind === 'breaks' && (
        <>
          <p className="text-slate-500">A break is taken at the first destination where its rule is met.</p>
          {breaks.map((b, i) => {
            const number = (label: string, key: 'after' | 'minutes' | 'repeats', max: number) => (
              <Field label={label}>
                <input type="number" required min={1} max={max} aria-label={`Break ${i + 1} ${label.toLowerCase()}`} className={inputClass} value={b[key] || ''} onChange={(e) => setBreak(i, { [key]: Math.round(Number(e.target.value)) })} />
              </Field>
            )
            return (
              <fieldset key={i} className="space-y-2 rounded-md border border-slate-200 p-3">
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Field label="Break Type">
                      <select aria-label={`Break ${i + 1} type`} className={inputClass} value={b.type} onChange={(e) => setBreak(i, { type: e.target.value as BreakType })}>
                        {Object.entries(BREAK_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </Field>
                  </div>
                  <Button variant="ghost" aria-label={`Remove break ${i + 1}`} onClick={() => setBreaks(breaks.filter((_, at) => at !== i))}><X className="size-4" /></Button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {number(b.type === 'stop' ? 'After stop' : 'After, min', 'after', 1440)}
                  {number('Duration, min', 'minutes', MAX_BREAK_MINUTES)}
                  {number('Repeats', 'repeats', 10)}
                </div>
              </fieldset>
            )
          })}
          {breaks.length < MAX_BREAKS && (
            <Button onClick={() => setBreaks([...breaks, { ...NEW_BREAK, minutes: 15 }])}><Plus className="size-4" />Add Break</Button>
          )}
        </>
      )}
      {kind === 'repeat' && first && (
        <>
          <Field label="Repeat">
            <select className={inputClass} value={every} onChange={(e) => setEvery(Number(e.target.value))}>
              {Object.entries(REPEATS).map(([days, label]) => <option key={days} value={days}>{label}</option>)}
            </select>
          </Field>
          <Field label="Number of copies">
            <input type="number" required min={1} max={60} className={inputClass} value={times || ''} onChange={(e) => setTimes(Math.min(60, Math.round(Number(e.target.value))))} />
          </Field>
          {times > 0 && (
            <p role="status">From {formatDate(addDays(first.date, every))} to {formatDate(addDays(first.date, every * times))}. Reports and notes are not copied.</p>
          )}
        </>
      )}
      {kind === 'merge' && (
        <>
          <Field label="First route">
            <select className={inputClass} value={kept} onChange={(e) => setKept(e.target.value)}>
              {targets.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
          <p>A new route is made from the destinations of all {targets.length}, in an optimized order. It takes the start, user, vehicle and settings of the first one. The originals stay.</p>
          {merging && <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">{merging}.</p>}
        </>
      )}
      {(kind === 'optimize' || kind === 'reverse') && <p>{TITLES[kind].split(' ')[0]} {applicable} of {targets.length} routes? The order of destinations will change.</p>}
      {kind === 'remove' && <p>Remove {applicable === 1 && state.ids.length === 1 ? `“${first?.name}”` : applicable === 1 ? '1 route' : `${applicable} routes`}? This cannot be undone.</p>}
      {kind === 'dispatch' && <p>Dispatch {applicable} of {targets.length} routes?</p>}
      {skippedCount > 0 && (
        <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">
          {skippedCount} of {targets.length} will be skipped: {[...skipped].map(([reason, n]) => `${reason.toLowerCase()} (${n})`).join(', ')}.
        </p>
      )}
    </Modal>
  )
}
