import { useState } from 'react'
import { DEFAULT_RULES, RULE_LIMITS, rulesValid, type IncidentRules } from '@/entities/route'
import { Button, Field, Modal, inputClass } from '@/shared/ui'

const FIELDS: { key: keyof IncidentRules; label: string; hint: string; step: number }[] = [
  { key: 'speedLimitKmh', label: 'Speed Limit, km/h', hint: 'Faster than this is speeding.', step: 1 },
  { key: 'harshBraking', label: 'Harsh Braking, m/s²', hint: 'Speed lost between two reports, per second.', step: 0.1 },
  { key: 'harshAcceleration', label: 'Harsh Acceleration, m/s²', hint: 'Speed gained between two reports, per second.', step: 0.1 },
  { key: 'idleMinutes', label: 'Idling, min', hint: 'Standing still this long, further than 200 m from every stop.', step: 1 },
]

/** What is an incident: the lines the reports of the drivers are held against. */
export function RulesDialog({ rules, onSave, onClose }: { rules: IncidentRules; onSave: (rules: IncidentRules) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(rules)
  return (
    <Modal title="Incident Settings" onClose={onClose} onSubmit={() => (onSave(draft), onClose())} submitLabel="Save" submitDisabled={!rulesValid(draft)}>
      <div className="space-y-3">
        {FIELDS.map(({ key, label, hint, step }) => {
          const { min, max } = RULE_LIMITS[key]
          return (
            <div key={key}>
              <Field label={label}>
                <input
                  type="number"
                  className={inputClass}
                  min={min}
                  max={max}
                  step={step}
                  value={Number.isNaN(draft[key]) ? '' : draft[key]}
                  onChange={(e) => setDraft({ ...draft, [key]: e.target.value === '' ? Number.NaN : Number(e.target.value) })}
                />
              </Field>
              <p className="mt-1 text-xs text-slate-500">{hint} From {min} to {max}.</p>
            </div>
          )
        })}
        <p className="text-xs text-slate-500">A phone reports about every 15 seconds, so braking and acceleration are averages over that time.</p>
        <Button type="button" onClick={() => setDraft(DEFAULT_RULES)}>Reset to Defaults</Button>
      </div>
    </Modal>
  )
}
