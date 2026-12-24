import { ArrowLeft, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { MAX_SKILL_LEN, formatSkills, parseSkills, useStore, type DirectoryKind, type Vehicle } from '@/entities/route'
import { Button, cx, inputClass } from '@/shared/ui'
import { Accounts } from './Accounts'
import { Depot } from './Depot'
import { DriverAlerts } from './DriverAlerts'
import { Geofences } from './Geofences'

const LISTS = { drivers: 'Drivers', facilities: 'Facilities', contracts: 'Contracts', customers: 'Customers', crews: 'Crews' } as const
const CAPACITIES = [['pieces', 'Pieces'], ['weight', 'Weight'], ['cube', 'Cube'], ['revenue', 'Revenue, $']] as const

function Adder({ kind, label }: { kind: DirectoryKind; label: string }) {
  const store = useStore()
  const [name, setName] = useState('')
  return (
    <form
      className="mt-2 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim()) return
        store.addEntry(kind, name.trim())
        setName('')
      }}
    >
      <input aria-label={`New ${label}`} placeholder={`New ${label}`} maxLength={100} className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
      <Button type="submit" aria-label={`Add ${label}`} disabled={!name.trim()}><Plus className="size-4" /></Button>
    </form>
  )
}

/** The skills of a driver, or what a vehicle has: names between commas. */
function SkillsInput({ label, skills, onCommit }: { label: string; skills: string[]; onCommit: (skills: string[]) => void }) {
  return (
    <input
      aria-label={label}
      placeholder="none"
      className={inputClass}
      maxLength={MAX_SKILL_LEN * 20}
      // A new saved value starts a new draft.
      key={formatSkills(skills)}
      defaultValue={formatSkills(skills)}
      onBlur={(e) => {
        const next = parseSkills(e.target.value)
        if (formatSkills(next) !== formatSkills(skills)) onCommit(next)
        else e.target.value = formatSkills(skills)
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}

const Remove = ({ name, onClick }: { name: string; onClick: () => void }) => (
  <button type="button" aria-label={`Remove ${name}`} onClick={onClick} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
    <X className="size-4" />
  </button>
)

const card = 'rounded-lg border border-slate-200 bg-white p-4 shadow-sm'

/** Who and what routes are assigned to. */
export function TeamPage() {
  const store = useStore()
  const { directory } = store
  const change = (vehicle: Vehicle, key: (typeof CAPACITIES)[number][0], text: string) => {
    const value = Math.max(0, Number(text) || 0)
    if (value !== vehicle[key]) store.setCapacity({ ...vehicle, [key]: value })
  }
  return (
    <main className="h-screen overflow-auto bg-slate-100 p-6 text-sm text-slate-700">
      <header className="mb-4 flex items-center gap-3">
        <a href="#/routes" aria-label="Back to routes" className="rounded p-1.5 hover:bg-white"><ArrowLeft className="size-5" /></a>
        <h1 className="text-2xl font-semibold text-slate-900">Team and Vehicles</h1>
      </header>

      <Depot className={card} />
      <DriverAlerts className={card} />
      <Geofences className={card} />

      <section aria-label="Vehicles" className={cx(card, 'mb-4')}>
        <h2 className="mb-2 font-semibold text-slate-900">Vehicles</h2>
        <table className="w-full">
          <thead>
            <tr className="border-b border-slate-200 text-left">
              <th scope="col" className="py-1">Name</th>
              {CAPACITIES.map(([key, label]) => <th key={key} scope="col" className="w-32 px-2">{label}</th>)}
              <th scope="col" className="w-56 px-2">Attributes</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {directory.vehicles.map((v) => (
              <tr key={v.name} className="border-b border-slate-100">
                <th scope="row" className="py-1 text-left font-normal">{v.name}</th>
                {CAPACITIES.map(([key, label]) => (
                  <td key={key} className="px-2 py-1">
                    <input
                      type="number"
                      min={0}
                      aria-label={`${v.name} ${label}`}
                      className={inputClass}
                      // A new saved value starts a new draft.
                      key={v[key]}
                      defaultValue={v[key] || ''}
                      placeholder="no limit"
                      onBlur={(e) => change(v, key, e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    />
                  </td>
                ))}
                <td className="px-2 py-1">
                  <SkillsInput label={`${v.name} attributes`} skills={v.attributes} onCommit={(next) => store.setSkills('vehicles', v.name, next)} />
                </td>
                <td><Remove name={v.name} onClick={() => store.removeEntry('vehicles', v.name)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="max-w-sm"><Adder kind="vehicles" label="vehicle" /></div>
      </section>

      <Accounts />

      <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-5">
        {(Object.keys(LISTS) as (keyof typeof LISTS)[]).map((kind) => (
          <section key={kind} aria-label={LISTS[kind]} className={card}>
            <h2 className="mb-2 font-semibold text-slate-900">{LISTS[kind]}</h2>
            <ul>
              {directory[kind].map((name) => (
                <li key={name} className="flex items-center justify-between gap-2 border-b border-slate-100 py-1">
                  {name}
                  {kind === 'drivers' && (
                    <SkillsInput label={`${name} skills`} skills={directory.driverSkills[name] ?? []} onCommit={(next) => store.setSkills('drivers', name, next)} />
                  )}
                  <Remove name={name} onClick={() => store.removeEntry(kind, name)} />
                </li>
              ))}
            </ul>
            <Adder kind={kind} label={LISTS[kind].replace(/ies$/, 'y').replace(/s$/, '').toLowerCase()} />
          </section>
        ))}
      </div>
    </main>
  )
}
