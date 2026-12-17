import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import {
  FREQUENCIES, MAX_ADVANCE_DAYS, MAX_EXCEPTIONS, MAX_RECURRENCE_RULES, useStore,
  type Frequency, type RecurrenceException, type RecurrenceRule, type Route,
} from '@/entities/route'
import { formatDate } from '@/shared/lib'
import { Button, Field, Modal, Toggle, inputClass } from '@/shared/ui'

const trash = 'rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900'

/** The rules, exceptions and advance of a template: on which days it makes a route. */
export function ScheduleDialog({ template, onClose }: { template: Route; onClose: () => void }) {
  const store = useStore()
  const saved = template.recurrence!
  const [rules, setRules] = useState<RecurrenceRule[]>(saved.rules)
  const [exceptions, setExceptions] = useState<RecurrenceException[]>(saved.exceptions)
  const [advance, setAdvance] = useState(saved.advanceDays)
  const [day, setDay] = useState('')
  const change = (i: number, patch: Partial<RecurrenceRule>) => setRules(rules.map((r, at) => (at === i ? { ...r, ...patch } : r)))
  const whole = (text: string, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(text)) || min))

  const blocker =
    rules.some((r) => !r.from) ? 'Every rule needs a start date'
    : rules.some((r) => !r.forever && (!r.to || r.to < r.from)) ? 'A rule must end on or after its start'
    : null

  return (
    <Modal
      wide
      title="Edit Schedule"
      submitDisabled={!!blocker}
      onClose={onClose}
      onSubmit={() => {
        store.setRecurrence(template.id, { rules, exceptions, advanceDays: advance })
        onClose()
      }}
    >
      <p className="text-slate-600">Routes are made from <b>{template.name}</b> on the days its rules say, except for the exceptions.</p>

      <fieldset className="space-y-2">
        <legend className="mb-1 font-medium text-slate-900">Schedule</legend>
        {rules.length === 0 && <p className="text-slate-500">No rules: the template makes no routes.</p>}
        {rules.map((r, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 rounded border border-slate-200 p-2">
            <Toggle label={`Rule ${i + 1} active`} checked={r.active} onChange={(active) => change(i, { active })} />
            <label className="flex items-center gap-1">
              From
              <input type="date" aria-label={`Rule ${i + 1} from`} className={inputClass} value={r.from} onChange={(e) => change(i, { from: e.target.value })} />
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" aria-label={`Rule ${i + 1} repeat forever`} className="size-4 accent-brand-800" checked={r.forever} onChange={(e) => change(i, { forever: e.target.checked, to: e.target.checked ? '' : r.from })} />
              Repeat Forever
            </label>
            {!r.forever && (
              <label className="flex items-center gap-1">
                To
                <input type="date" aria-label={`Rule ${i + 1} to`} className={inputClass} value={r.to} onChange={(e) => change(i, { to: e.target.value })} />
              </label>
            )}
            <select aria-label={`Rule ${i + 1} frequency`} className={inputClass} value={r.frequency} onChange={(e) => change(i, { frequency: e.target.value as Frequency })}>
              {FREQUENCIES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
            <label className="flex items-center gap-1">
              every
              <input type="number" min={1} max={365} aria-label={`Rule ${i + 1} every`} className={`${inputClass} w-20`} value={r.every} onChange={(e) => change(i, { every: whole(e.target.value, 1, 365) })} />
              {FREQUENCIES.find((f) => f.value === r.frequency)?.unit}
            </label>
            <button type="button" aria-label={`Delete rule ${i + 1}`} title="Delete" className={`${trash} ml-auto`} onClick={() => setRules(rules.filter((_, at) => at !== i))}><Trash2 className="size-4" /></button>
          </div>
        ))}
        <Button disabled={rules.length >= MAX_RECURRENCE_RULES} onClick={() => setRules([...rules, { from: store.today, to: '', forever: true, frequency: 'daily', every: 1, active: true }])}>
          <Plus className="size-4" />Add Rule
        </Button>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="mb-1 font-medium text-slate-900">Exceptions</legend>
        {exceptions.map((e) => (
          <div key={e.date} className="flex items-center gap-2">
            <Toggle label={`Exception ${e.date} active`} checked={e.active} onChange={(active) => setExceptions(exceptions.map((x) => (x.date === e.date ? { ...x, active } : x)))} />
            <span>{formatDate(e.date)}</span>
            <button type="button" aria-label={`Delete exception ${e.date}`} title="Delete" className={trash} onClick={() => setExceptions(exceptions.filter((x) => x.date !== e.date))}><Trash2 className="size-4" /></button>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <input type="date" aria-label="Exception date" className={inputClass} value={day} onChange={(e) => setDay(e.target.value)} />
          <Button
            disabled={!day || exceptions.some((x) => x.date === day) || exceptions.length >= MAX_EXCEPTIONS}
            onClick={() => {
              setExceptions([...exceptions, { date: day, active: true }].sort((a, b) => a.date.localeCompare(b.date)))
              setDay('')
            }}
          >
            <Plus className="size-4" />Add Exception
          </Button>
        </div>
      </fieldset>

      <Field label="Make routes this many days in advance">
        <input type="number" min={0} max={MAX_ADVANCE_DAYS} aria-label="Days in advance" className={`${inputClass} w-24`} value={advance} onChange={(e) => setAdvance(whole(e.target.value, 0, MAX_ADVANCE_DAYS))} />
      </Field>

      <section aria-label="Schedule Preview">
        <h3 className="mb-1 font-medium text-slate-900">Schedule Preview</h3>
        {saved.upcoming.length === 0 ? (
          <p className="text-slate-500">The saved schedule makes no route in the next 60 days.</p>
        ) : (
          <p>Routes are made for: {saved.upcoming.map((d) => formatDate(d)).join(', ')}</p>
        )}
      </section>
      {blocker && <p role="alert" className="text-red-700">{blocker}</p>}
    </Modal>
  )
}
