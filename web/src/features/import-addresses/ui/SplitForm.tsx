import { useStore, type Plan } from '@/entities/route'
import { formatDuration } from '@/shared/lib'
import { Field, inputClass } from '@/shared/ui'

/** A vehicle taking part and who drives it. */
export type Crewing = { vehicle: string; driver: string | null }

/** Which vehicles work that day, until when and how. */
export function SplitForm({ crewings, onCrewings, until, onUntil, balance, onBalance, roundTrip, onRoundTrip }: {
  crewings: Crewing[]
  onCrewings: (crewings: Crewing[]) => void
  until: string
  onUntil: (time: string) => void
  balance: boolean
  onBalance: (v: boolean) => void
  roundTrip: boolean
  onRoundTrip: (v: boolean) => void
}) {
  const { directory } = useStore()
  const toggle = (vehicle: string, index: number, on: boolean) =>
    onCrewings(on ? [...crewings, { vehicle, driver: directory.drivers.find((d, i) => i >= index && !crewings.some((c) => c.driver === d)) ?? null }] : crewings.filter((c) => c.vehicle !== vehicle))
  const check = (label: string, checked: boolean, onChange: (v: boolean) => void) => (
    <label className="flex items-center gap-2">
      <input type="checkbox" className="size-4 accent-brand-800" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
  return (
    <fieldset className="space-y-2 rounded-md border border-slate-200 p-3">
      <legend className="px-1 font-medium">Vehicles and drivers</legend>
      {directory.vehicles.length === 0 && <p>Add vehicles in Team and Vehicles first.</p>}
      <div className="grid gap-x-6 gap-y-1 md:grid-cols-2">
        {directory.vehicles.map((v, index) => {
          const chosen = crewings.find((c) => c.vehicle === v.name)
          const limits = [v.pieces && `${v.pieces} pieces`, v.weight && `${v.weight} weight`, v.cube && `${v.cube} cube`].filter(Boolean).join(', ')
          return (
            <div key={v.name} className="flex items-center gap-2">
              <label className="flex min-w-0 flex-1 items-center gap-2">
                <input type="checkbox" className="size-4 accent-brand-800" checked={!!chosen} onChange={(e) => toggle(v.name, index, e.target.checked)} />
                <span className="truncate">
                  {v.name}
                  <span className="block text-xs text-slate-500">{limits || 'no limits'}</span>
                </span>
              </label>
              {/* The input style fills what it is in, so the width is set around it. */}
              <div className="w-44 shrink-0">
                <select
                  aria-label={`Driver of ${v.name}`}
                  className={inputClass}
                  disabled={!chosen}
                  value={chosen?.driver ?? ''}
                  onChange={(e) => onCrewings(crewings.map((c) => (c.vehicle === v.name ? { ...c, driver: e.target.value || null } : c)))}
                >
                  <option value="">No driver</option>
                  {directory.drivers.map((d) => <option key={d}>{d}</option>)}
                </select>
              </div>
            </div>
          )
        })}
      </div>
      <div className="flex flex-wrap items-end gap-4 pt-1">
        <Field label="Work until"><input type="time" required className={inputClass} value={until} onChange={(e) => onUntil(e.target.value)} /></Field>
        {check('Share the work evenly', balance, onBalance)}
        {check('Return to the start', roundTrip, onRoundTrip)}
      </div>
    </fieldset>
  )
}

/** What each vehicle would get, and what none would. */
export function PlanPreview({ plan, nameOf }: { plan: Plan; nameOf: (stop: number) => string }) {
  return (
    <section aria-label="Plan" className="space-y-2">
      <table className="w-full">
        <thead>
          <tr className="border-b border-slate-200 text-left">
            {['Driver', 'Vehicle', 'Destinations', 'Distance', 'Duration', 'Late', 'Load: pieces / weight / cube'].map((h) => <th key={h} scope="col" className="px-2 py-1">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {plan.routes.map((r) => (
            <tr key={r.vehicle} className="border-b border-slate-100 align-top">
              <td className="px-2 py-1">{r.driver ?? 'No driver'}</td>
              <td className="px-2 py-1">{r.vehicle}</td>
              <td className="px-2 py-1">
                <details>
                  <summary className="cursor-pointer">{r.stops.length}</summary>
                  <ol className="list-decimal pl-5 text-slate-500">{r.stops.map((s) => <li key={s}>{nameOf(s)}</li>)}</ol>
                </details>
              </td>
              <td className="px-2 py-1 whitespace-nowrap">{r.distanceKm.toFixed(1)} km</td>
              <td className="px-2 py-1 whitespace-nowrap">{formatDuration(r.durationMin)}</td>
              <td className={r.late ? 'px-2 py-1 font-semibold text-red-700' : 'px-2 py-1'}>{r.late}</td>
              <td className="px-2 py-1">{[r.pieces, r.weight, r.cube].map((n) => +n.toFixed(2)).join(' / ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {plan.left.length > 0 && (
        <div role="alert" className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">
          <b>{plan.left.length} destinations did not fit:</b>
          <ul>{plan.left.map((l) => <li key={l.stop}>{nameOf(l.stop)}: {l.reason.toLowerCase()}</li>)}</ul>
        </div>
      )}
    </section>
  )
}
