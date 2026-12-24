import { useStore } from '@/entities/route'
import { Field, cx, inputClass } from '@/shared/ui'

/** Whether the positions a driver's phone reports are used to write down when they came to a stop and left it. */
export function Geofences({ className }: { className: string }) {
  const store = useStore()
  const { geofences } = store.directory
  const number = (key: 'radius' | 'minVisitSeconds', min: number, max: number, label: string) => (
    <div className="w-56">
      <Field label={label}>
        <input
          key={geofences[key]}
          type="number"
          min={min}
          max={max}
          className={inputClass}
          defaultValue={geofences[key]}
          onBlur={(e) => {
            const value = Math.min(max, Math.max(min, Math.round(Number(e.target.value) || 0)))
            if (value !== geofences[key]) store.setGeofences({ ...geofences, [key]: value })
            else e.target.value = String(value)
          }}
        />
      </Field>
    </div>
  )
  return (
    <section aria-label="Geofences" className={cx(className, 'mb-4')}>
      <h2 className="mb-2 font-semibold text-slate-900">Geofences</h2>
      <div className="flex flex-wrap items-end gap-6">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={geofences.enabled} onChange={(e) => store.setGeofences({ ...geofences, enabled: e.target.checked })} />
          Detect visits from positions
        </label>
        {number('radius', 10, 5000, 'Default Geofence Radius, m')}
        {number('minVisitSeconds', 0, 3600, 'Minimum Visit Duration, s')}
      </div>
      <p className="mt-2 text-slate-500">
        While this is on, the arrival at a stop and the departure from it are written down from the positions the driver’s phone
        reports, when the driver stayed inside the geofence of the stop for the minimum duration. A client from the address book
        may have a geofence of its own; the other stops get a circle of the default radius. A time the driver reported is never changed.
      </p>
    </section>
  )
}
