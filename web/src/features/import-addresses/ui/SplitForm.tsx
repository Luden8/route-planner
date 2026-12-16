import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { AddressSearch, MAX_DEPOTS, useStore, type Depot, type Plan } from '@/entities/route'
import { formatDuration } from '@/shared/lib'
import { Button, Field, inputClass } from '@/shared/ui'

/** A vehicle taking part, who drives it and where it starts: a position among the depots, or the start of new routes. */
export type Crewing = { vehicle: string; driver: string | null; depot: number | null }

/** Which vehicles work that day, from where, until when and how. */
export function SplitForm({ crewings, onCrewings, depots, onDepots, until, onUntil, balance, onBalance, roundTrip, onRoundTrip }: {
  crewings: Crewing[]
  onCrewings: (crewings: Crewing[]) => void
  depots: Depot[]
  onDepots: (depots: Depot[]) => void
  until: string
  onUntil: (time: string) => void
  balance: boolean
  onBalance: (v: boolean) => void
  roundTrip: boolean
  onRoundTrip: (v: boolean) => void
}) {
  const { directory } = useStore()
  const [adding, setAdding] = useState(false)
  const toggle = (vehicle: string, index: number, on: boolean) =>
    onCrewings(on ? [...crewings, { vehicle, driver: directory.drivers.find((d, i) => i >= index && !crewings.some((c) => c.driver === d)) ?? null, depot: null }] : crewings.filter((c) => c.vehicle !== vehicle))
  const removeDepot = (at: number) => {
    onDepots(depots.filter((_, i) => i !== at))
    // Those that started there go back to the start of new routes; the later depots move up.
    onCrewings(crewings.map((c) => (c.depot === null || c.depot < at ? c : { ...c, depot: c.depot === at ? null : c.depot - 1 })))
  }
  const check = (label: string, checked: boolean, onChange: (v: boolean) => void) => (
    <label className="flex items-center gap-2">
      <input type="checkbox" className="size-4 accent-brand-800" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
  return (
    <fieldset className="space-y-2 rounded-md border border-slate-200 p-3">
      <legend className="px-1 font-medium">Vehicles and drivers</legend>
      <section aria-label="Depots" className="space-y-1">
        <p className="text-slate-500">
          Routes start at the start of new routes. Add depots to start some of them elsewhere; the destinations go to the vehicle whose depot suits them.
        </p>
        <ul className="space-y-1">
          {depots.map((d, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="min-w-0 truncate">{d.address}</span>
              <button type="button" aria-label={`Remove depot ${d.address}`} className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-red-700" onClick={() => removeDepot(i)}>
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        {adding ? (
          <div className="max-w-lg space-y-1">
            <AddressSearch
              onPick={(place) => {
                onDepots([...depots, { address: place.label, lat: place.lat, lng: place.lng }])
                setAdding(false)
              }}
            />
            <Button onClick={() => setAdding(false)}>Cancel</Button>
          </div>
        ) : (
          <Button disabled={depots.length >= MAX_DEPOTS} title={depots.length >= MAX_DEPOTS ? `At most ${MAX_DEPOTS} depots` : undefined} onClick={() => setAdding(true)}>
            <Plus className="size-4" />Add depot
          </Button>
        )}
      </section>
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
              {depots.length > 0 && (
                <div className="w-44 shrink-0">
                  <select
                    aria-label={`Start of ${v.name}`}
                    className={inputClass}
                    disabled={!chosen}
                    value={chosen?.depot ?? ''}
                    onChange={(e) => onCrewings(crewings.map((c) => (c.vehicle === v.name ? { ...c, depot: e.target.value === '' ? null : Number(e.target.value) } : c)))}
                  >
                    <option value="">Start of new routes</option>
                    {depots.map((d, i) => <option key={i} value={i}>{d.address}</option>)}
                  </select>
                </div>
              )}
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
            {['Driver', 'Vehicle', 'Starts at', 'Destinations', 'Distance', 'Duration', 'Late', 'Load: pieces / weight / cube'].map((h) => <th key={h} scope="col" className="px-2 py-1">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {plan.routes.map((r) => (
            <tr key={r.vehicle} className="border-b border-slate-100 align-top">
              <td className="px-2 py-1">{r.driver ?? 'No driver'}</td>
              <td className="px-2 py-1">{r.vehicle}</td>
              <td className="px-2 py-1">{r.start}</td>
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
