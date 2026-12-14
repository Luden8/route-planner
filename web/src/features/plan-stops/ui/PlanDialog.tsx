import { useState } from 'react'
import { MAX_IMPORT, useStore, type ImportStop } from '@/entities/route'
import { fromTimeInput, openRoute } from '@/shared/lib'
import { Field, Modal, inputClass } from '@/shared/ui'

/** A new route to the given destinations. */
export function PlanDialog({ stops, name: first, day, onClose }: {
  stops: ImportStop[]
  /** The name offered for the route. */
  name: string
  /** The day offered, today when not given. */
  day?: string
  onClose: () => void
}) {
  const store = useStore()
  const [name, setName] = useState(first)
  const [date, setDate] = useState(day || store.today)
  const [time, setTime] = useState('09:00')
  const [optimize, setOptimize] = useState(true)
  const [saving, setSaving] = useState(false)
  const tooMany = stops.length > MAX_IMPORT
  return (
    <Modal
      title="Plan Route"
      submitLabel="Create Route"
      submitDisabled={!name.trim() || !date || !time || tooMany || saving}
      onClose={onClose}
      onSubmit={() => {
        setSaving(true)
        void store.create(name.trim(), date, fromTimeInput(time), { stops, keepOrder: !optimize }).then((id) => {
          setSaving(false)
          if (id) openRoute(id)
        })
      }}
    >
      <p className="text-slate-500">{stops.length} destinations</p>
      {tooMany && <p role="alert" className="text-red-700">A route takes at most {MAX_IMPORT} destinations.</p>}
      <Field label="Route Name"><input autoFocus maxLength={200} className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Start Date"><input type="date" required className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="Start Time"><input type="time" required className={inputClass} value={time} onChange={(e) => setTime(e.target.value)} /></Field>
      <label className="flex items-center gap-2">
        <input type="checkbox" className="size-4 accent-brand-800" checked={optimize} onChange={(e) => setOptimize(e.target.checked)} />
        Optimize the order
      </label>
    </Modal>
  )
}
