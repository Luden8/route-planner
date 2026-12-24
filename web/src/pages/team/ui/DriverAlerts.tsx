import { useStore } from '@/entities/route'
import { Field, cx, inputClass } from '@/shared/ui'

/** Whether the phone of a driver tells them when they visit a stop before an earlier one, and when their order slips. */
export function DriverAlerts({ className }: { className: string }) {
  const store = useStore()
  const { alerts } = store.directory
  return (
    <section aria-label="Driver alerts" className={cx(className, 'mb-4')}>
      <h2 className="mb-2 font-semibold text-slate-900">Driver alerts</h2>
      <div className="flex flex-wrap items-end gap-6">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={alerts.voice} onChange={(e) => store.setAlerts({ ...alerts, voice: e.target.checked })} />
          Driver voice alerts
        </label>
        <div className="w-56">
          <Field label="Low sequence adherence, %">
            <input
              key={alerts.adherence}
              type="number"
              min={0}
              max={100}
              disabled={!alerts.voice}
              className={inputClass}
              defaultValue={alerts.adherence}
              onBlur={(e) => {
                const value = Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0)))
                if (value !== alerts.adherence) store.setAlerts({ ...alerts, adherence: value })
                else e.target.value = String(value)
              }}
            />
          </Field>
        </div>
      </div>
      <p className="mt-2 text-slate-500">
        A driver who reports a stop while an earlier one is still to be visited hears it on the phone. When fewer than the percentage
        of their visits are in sequence they are warned too, at most once an hour per route; 0 turns that warning off. Visits are
        marked out of sequence in the history whether alerts are on or not.
      </p>
    </section>
  )
}
