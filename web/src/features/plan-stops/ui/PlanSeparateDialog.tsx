import { useState } from 'react'
import { MAX_IMPORT, useStore, type ImportStop } from '@/entities/route'
import { fromTimeInput } from '@/shared/lib'
import { Field, Modal, inputClass } from '@/shared/ui'

/** One new route for each group of destinations, named after the group. */
export function PlanSeparateDialog({ groups, day, onClose, onDone }: {
  groups: { name: string; stops: ImportStop[] }[]
  /** The day offered, today when not given. */
  day?: string
  onClose: () => void
  /** All the routes were made. */
  onDone: () => void
}) {
  const store = useStore()
  const [date, setDate] = useState(day || store.today)
  const [time, setTime] = useState('09:00')
  const [optimize, setOptimize] = useState(true)
  const [saving, setSaving] = useState(false)
  const tooMany = groups.filter((g) => g.stops.length > MAX_IMPORT)
  const submit = async () => {
    setSaving(true)
    for (const { name, stops } of groups) {
      // A refusal is reported by the store; the routes made so far stay.
      if (!(await store.create(name, date, fromTimeInput(time), { stops, keepOrder: !optimize }))) {
        setSaving(false)
        return
      }
    }
    setSaving(false)
    onDone()
  }
  return (
    <Modal title="Plan Separate Routes" submitLabel="Create Routes" submitDisabled={!date || !time || tooMany.length > 0 || saving} onClose={onClose} onSubmit={() => void submit()}>
      <ul className="list-disc pl-5">
        {groups.map((g) => <li key={g.name}>{g.name}: {g.stops.length} destinations</li>)}
      </ul>
      {tooMany.length > 0 && <p role="alert" className="text-red-700">A route takes at most {MAX_IMPORT} destinations: {tooMany.map((g) => g.name).join(', ')}.</p>}
      <Field label="Start Date"><input type="date" required className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="Start Time"><input type="time" required className={inputClass} value={time} onChange={(e) => setTime(e.target.value)} /></Field>
      <label className="flex items-center gap-2">
        <input type="checkbox" className="size-4 accent-brand-800" checked={optimize} onChange={(e) => setOptimize(e.target.checked)} />
        Optimize the order
      </label>
    </Modal>
  )
}
