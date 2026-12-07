import { useState } from 'react'
import { LOCKED, dispatchBlocker, editBlocker, reverseBlocker, useStore, type RoutePatch } from '@/entities/route'
import { CONTRACTS, DRIVERS, FACILITIES, VEHICLES } from '@/shared/config'
import { fromTimeInput, toTimeInput } from '@/shared/lib'
import { Field, Modal, Select, inputClass } from '@/shared/ui'

export interface DialogState {
  kind: 'create' | 'rename' | 'driver' | 'vehicle' | 'facility' | 'contract' | 'schedule' | 'dispatch' | 'remove' | 'optimize' | 'reverse'
  ids: string[]
}

const TITLES: Record<DialogState['kind'], string> = {
  create: 'Plan New Route',
  rename: 'Rename Route',
  driver: 'Assign User',
  vehicle: 'Assign Vehicle',
  facility: 'Assign Facility',
  contract: 'Assign Contract',
  optimize: 'Re-Optimize Routes',
  reverse: 'Reverse Routes',
  schedule: 'Change Start Time',
  dispatch: 'Dispatch Routes',
  remove: 'Remove Routes',
}

export function RouteDialog({ state, onClose, onCreated, onRemoved }: {
  state: DialogState
  onClose: () => void
  onCreated: (id: string) => void
  onRemoved: () => void
}) {
  const store = useStore()
  const first = store.routes.find((r) => r.id === state.ids[0])
  const [name, setName] = useState(first?.name ?? 'New Route')
  const [date, setDate] = useState(first?.date ?? store.today)
  const [time, setTime] = useState(toTimeInput(first?.startMinutes ?? 540))
  const [driver, setDriver] = useState(first?.driver ?? null)
  const [vehicle, setVehicle] = useState(first?.vehicle ?? null)
  const [facility, setFacility] = useState(first?.facility ?? null)
  const [contract, setContract] = useState(first?.contract ?? null)

  const { kind } = state
  const patch: RoutePatch =
    kind === 'rename' ? { name: name.trim() }
    : kind === 'driver' ? { driver: driver }
    : kind === 'vehicle' ? { vehicle: vehicle }
    : kind === 'facility' ? { facility }
    : kind === 'contract' ? { contract }
    : kind === 'schedule' ? { date, startMinutes: fromTimeInput(time) }
    : {}
  // Why each selected route will be left alone.
  const targets = store.routes.filter((r) => state.ids.includes(r.id))
  const skipped = new Map<string, number>()
  let skippedCount = 0
  for (const r of targets) {
    const reason =
      kind === 'dispatch' ? dispatchBlocker(r)
      : kind === 'remove' || kind === 'optimize' ? (r.locked ? LOCKED : null)
      : kind === 'reverse' ? reverseBlocker(r)
      : editBlocker(r, patch)
    if (!reason) continue
    skipped.set(reason, (skipped.get(reason) ?? 0) + 1)
    skippedCount++
  }
  const applicable = targets.length - skippedCount

  const submit = () => {
    const { ids } = state
    if (kind === 'create') {
      void store.create(name.trim() || 'New Route', date, fromTimeInput(time)).then((id) => id && onCreated(id))
    } else if (kind === 'dispatch') {
      store.dispatch(ids)
    } else if (kind === 'optimize') {
      store.optimizeMany(ids)
    } else if (kind === 'reverse') {
      store.reverseMany(ids)
    } else if (kind === 'remove') {
      store.remove(ids)
      onRemoved()
    } else if (kind !== 'rename' || name.trim()) {
      store.update(ids, patch)
    }
    onClose()
  }

  return (
    <Modal
      title={TITLES[kind]}
      onClose={onClose}
      onSubmit={submit}
      submitLabel={kind === 'remove' ? 'Remove' : kind === 'create' ? 'Create' : kind === 'dispatch' ? 'Dispatch' : kind === 'optimize' ? 'Re-Optimize' : kind === 'reverse' ? 'Reverse' : 'Save'}
      submitDisabled={kind !== 'create' && applicable === 0}
    >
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
      {kind === 'driver' && (
        <Field label="User"><Select value={driver} options={DRIVERS} onChange={setDriver} empty="Unassigned" /></Field>
      )}
      {kind === 'vehicle' && (
        <Field label="Vehicle"><Select value={vehicle} options={VEHICLES} onChange={setVehicle} empty="Unassigned" /></Field>
      )}
      {kind === 'facility' && (
        <Field label="Facility"><Select value={facility} options={FACILITIES} onChange={setFacility} empty="Unassigned" /></Field>
      )}
      {kind === 'contract' && (
        <Field label="Contract"><Select value={contract} options={CONTRACTS} onChange={setContract} empty="Unassigned" /></Field>
      )}
      {(kind === 'optimize' || kind === 'reverse') && <p>{TITLES[kind].split(' ')[0]} {applicable} of {targets.length} routes? The order of destinations will change.</p>}
      {kind === 'remove' && <p>Remove {applicable === 1 && state.ids.length === 1 ? `“${first?.name}”` : applicable === 1 ? '1 route' : `${applicable} routes`}? This cannot be undone.</p>}
      {kind === 'dispatch' && <p>Dispatch {applicable} of {targets.length} routes? Dispatched routes are locked.</p>}
      {skippedCount > 0 && (
        <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">
          {skippedCount} of {targets.length} will be skipped: {[...skipped].map(([reason, n]) => `${reason.toLowerCase()} (${n})`).join(', ')}.
        </p>
      )}
    </Modal>
  )
}
