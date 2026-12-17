import { X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { BUNDLE_OPTIONS, MAX_AVOID_ZONES, editBlocker, useStore, useTerritories, type BundleBy, type Route, type RoutePatch, type RouteSettings } from '@/entities/route'
import { fromTimeInput, toTimeInput } from '@/shared/lib'
import { Button, Select, Toggle, inputClass } from '@/shared/ui'

// The headings of the form; `Setting` titles double as the targets of the sub-items.
const SECTIONS: Record<string, string[]> = {
  General: ['Route Name', 'Assign User and Vehicle', 'Facility'],
  Schedule: ['Start Time', 'Flexible Start Time', 'Extra Time', 'Service Time'],
  Optimization: ['Enable Optimization', 'Route End', 'Travel Mode', 'Distance Unit', 'Slowdown', 'Optimization Fine-Tuning'],
  Restrictions: ['Directions', 'Avoid Highways', 'Avoid Tolls', 'Avoidance Zones', 'U-turns', 'Left Turns', 'Right Turns'],
}
/** Where a route finishes, as the two settings say it. */
const ENDS = {
  any: { label: 'End route at any address', roundTrip: false, lockLast: false },
  round: { label: 'End route at departure address (round trip)', roundTrip: true, lockLast: false },
  last: { label: 'End route at last address', roundTrip: false, lockLast: true },
}

const TURNS = { uTurns: 'U-turns', leftTurns: 'Left Turns', rightTurns: 'Right Turns' }

function Setting({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div id={`setting-${title}`} className="grid gap-2 py-3 md:grid-cols-[14rem_1fr] md:gap-6">
      <div>
        <div className="font-semibold text-slate-900">{title}</div>
        <p className="text-xs text-slate-500">{hint}</p>
      </div>
      <div className="space-y-2">{children}</div>
    </div>
  )
}

/**
 * The settings of a route, or, with `prefix`, of an optimization profile, which is kept as a route
 * that has no stops: then there is no date, the name is the profile's, and the prefix goes before
 * the names of the routes made with it.
 */
export function SettingsDrawer({ route, onClose, onSave, prefix }: { route: Route; onClose: () => void; onSave: (patch: RoutePatch, prefix: string) => void; prefix?: string }) {
  const profile = prefix !== undefined
  const [routePrefix, setRoutePrefix] = useState(prefix ?? '')
  const [draft, setDraft] = useState(route)
  const { directory } = useStore()
  const set = (patch: Partial<Route>) => setDraft((d) => ({ ...d, ...patch }))
  const zones = useTerritories(true)
  const setting = (patch: Partial<RouteSettings>) => set({ settings: { ...draft.settings, ...patch } })
  const choice = <K extends 'travelMode' | 'distanceUnit' | 'directionsBias' | 'uTurns' | 'leftTurns' | 'rightTurns'>(
    label: string,
    key: K,
    options: Record<RouteSettings[K], string>,
  ) => (
    <select aria-label={label} className={inputClass} value={draft.settings[key]} onChange={(e) => setting({ [key]: e.target.value })}>
      {Object.entries<string>(options).map(([value, text]) => (
        <option key={value} value={value}>{text}</option>
      ))}
    </select>
  )
  const percent = (label: string, key: 'travelSlowdown' | 'serviceSlowdown') => (
    <label className="block">
      <span className="flex justify-between">
        {label}
        <b>{draft.settings[key]}%</b>
      </span>
      <input type="range" min={0} max={200} step={5} aria-label={label} className="w-full accent-brand-800" value={draft.settings[key]} onChange={(e) => setting({ [key]: Number(e.target.value) })} />
    </label>
  )
  const priority = (label: string, key: 'priorityDistance' | 'priorityTravel' | 'priorityWait') => (
    <label className="block">
      <span className="flex justify-between">
        {label}
        <b>{draft.settings[key]}%</b>
      </span>
      <input type="range" min={0} max={100} step={5} aria-label={label} className="w-full accent-brand-800" value={draft.settings[key]} onChange={(e) => setting({ [key]: Number(e.target.value) })} />
    </label>
  )
  const override = draft.settings.serviceOverrideSeconds
  const end = draft.settings.roundTrip ? 'round' : draft.settings.lockLast ? 'last' : 'any'
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const edit = (): RoutePatch => {
    const { name, driver, vehicle, facility, date, startMinutes, settings } = draft
    return {
      name: name.trim() || route.name,
      driver,
      vehicle,
      facility,
      date: date || route.date,
      startMinutes,
      settings,
    }
  }
  const blocker = editBlocker(route, edit())
  const save = () => {
    // The server reorders the stops if optimization has just been switched on.
    onSave(edit(), routePrefix.trim())
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
      <div role="dialog" aria-label={profile ? 'Profile Settings' : 'Route Settings'} className="flex w-full max-w-3xl flex-col bg-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <h2 className="text-2xl text-slate-900">{profile ? 'Optimization Profile' : 'Route Settings'}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded p-1 hover:bg-slate-100">
            <X className="size-5" />
          </button>
        </header>
        <div className="flex min-h-0 flex-1">
          <nav className="hidden w-52 shrink-0 overflow-auto border-r border-slate-200 p-3 sm:block">
            {Object.entries(SECTIONS).map(([section, items]) => (
              <div key={section} className="mb-2">
                <button type="button" onClick={() => jump(`settings-${section}`)} className="block w-full rounded px-3 py-1.5 text-left font-semibold hover:bg-brand-50">{section}</button>
                {items.map((item) => (
                  <button key={item} type="button" onClick={() => jump(`setting-${item}`)} className="block w-full rounded py-1 pr-2 pl-6 text-left hover:bg-brand-50">{item}</button>
                ))}
              </div>
            ))}
          </nav>
          <div className="min-h-0 flex-1 overflow-auto px-6">
            <fieldset disabled={route.locked} className="divide-y divide-slate-200">
            <section id="settings-General" className="py-4">
              <h3 className="text-lg text-slate-900">General</h3>
              <Setting title="Route Name" hint={profile ? 'A name that identifies the profile.' : 'A name that identifies the route.'}>
                <input aria-label={profile ? 'Profile Name' : 'Route Name'} maxLength={profile ? 100 : 200} className={inputClass} value={draft.name} onChange={(e) => set({ name: e.target.value })} />
              </Setting>
              {profile && (
                <Setting title="Route Name Prefix" hint="Goes before the name of every route made with the profile.">
                  <input aria-label="Route Name Prefix" maxLength={100} className={inputClass} value={routePrefix} onChange={(e) => setRoutePrefix(e.target.value)} />
                </Setting>
              )}
              <Setting title="Assign User and Vehicle" hint="Who drives the route and in what.">
                <Select label="User" required={!!route.dispatchedAt} value={draft.driver} options={directory.drivers} onChange={(v) => set({ driver: v })} empty="No user" />
                <Select label="Vehicle" required={!!route.dispatchedAt} value={draft.vehicle} options={directory.vehicles.map((v) => v.name)} onChange={(v) => set({ vehicle: v })} empty="No vehicle" />
              </Setting>
              <Setting title="Facility" hint="The route is associated with this facility.">
                <Select label="Facility" value={draft.facility} options={directory.facilities} onChange={(v) => set({ facility: v })} empty="No facility" />
              </Setting>
            </section>
            <section id="settings-Schedule" className="py-4">
              <h3 className="text-lg text-slate-900">Schedule</h3>
              <Setting title="Start Time" hint="When the route should begin.">
                {!profile && <input type="date" aria-label="Route Start Date" className={inputClass} value={draft.date} onChange={(e) => set({ date: e.target.value })} />}
                <input type="time" aria-label="Route Start Time" className={inputClass} value={toTimeInput(draft.startMinutes)} onChange={(e) => set({ startMinutes: fromTimeInput(e.target.value) })} />
              </Setting>
              <Setting title="Flexible Start Time" hint="Optimization picks when the route leaves, within a range, so that drivers do not wait for a time window to open.">
                <label className="flex items-center gap-2">
                  <Toggle
                    label="Flexible Start Time"
                    checked={draft.settings.flexibleStart}
                    onChange={(on) => setting(on ? { flexibleStart: true, startEarliest: draft.startMinutes, startLatest: Math.min(1439, draft.startMinutes + 120) } : { flexibleStart: false })}
                  />
                  Flexible Start Time
                </label>
                {draft.settings.flexibleStart && (
                  <>
                    <label className="flex items-center gap-2">
                      Earliest
                      <input type="time" aria-label="Earliest Route Start Time" className={inputClass} value={toTimeInput(draft.settings.startEarliest)} onChange={(e) => setting({ startEarliest: fromTimeInput(e.target.value) })} />
                    </label>
                    <label className="flex items-center gap-2">
                      Latest
                      <input type="time" aria-label="Latest Route Start Time" className={inputClass} value={toTimeInput(draft.settings.startLatest)} onChange={(e) => setting({ startLatest: fromTimeInput(e.target.value) })} />
                    </label>
                    <p className="text-xs text-slate-500">Used by the next optimization; without time windows the route leaves at the earliest time.</p>
                  </>
                )}
              </Setting>
              <Setting title="Extra Time" hint="Time reserved at the depot before the route leaves and after the last stop.">
                {([['preTripMinutes', 'Pre-trip time, minutes', 'Before'], ['postTripMinutes', 'Post-trip time, minutes', 'After']] as const).map(([key, label, text]) => (
                  <label key={key} className="flex items-center gap-2">
                    {text}
                    <input type="number" min={0} max={720} aria-label={label} className={inputClass} value={draft.settings[key]} onChange={(e) => setting({ [key]: Math.min(720, Math.max(0, Math.round(Number(e.target.value)) || 0)) })} />
                    min
                  </label>
                ))}
              </Setting>
              <Setting title="Service Time" hint="Time at every destination, instead of their own.">
                <label className="flex items-center gap-2">
                  <Toggle label="Override service time" checked={override > 0} onChange={(v) => setting({ serviceOverrideSeconds: v ? 300 : 0 })} />
                  Override service time
                </label>
                {override > 0 && (
                  <label className="flex items-center gap-2">
                    <input type="number" min={1} max={1440} aria-label="Service Time, minutes" className={inputClass} value={Math.round(override / 60)} onChange={(e) => setting({ serviceOverrideSeconds: Math.min(1440, Math.max(1, Math.round(Number(e.target.value)) || 1)) * 60 })} />
                    min
                  </label>
                )}
              </Setting>
              <Setting title="Bundling" hint="Group destinations at one address or point into a bundle: the first of them takes the first time, the others the next. 0 keeps their own.">
                <label className="flex items-center gap-2">
                  Group by
                  <select aria-label="Group nearby destinations" className={inputClass} value={draft.settings.bundleBy} onChange={(e) => setting({ bundleBy: e.target.value as BundleBy })}>
                    {BUNDLE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                {draft.settings.bundleBy !== 'none' &&
                  ([['bundleFirstSeconds', 'First bundled item, minutes', 'First item'], ['bundleNextSeconds', 'Additional bundled items, minutes', 'Other items']] as const).map(([key, label, text]) => (
                    <label key={key} className="flex items-center gap-2">
                      {text}
                      <input type="number" min={0} max={1440} aria-label={label} className={inputClass} value={Math.round(draft.settings[key] / 60)} onChange={(e) => setting({ [key]: Math.min(1440, Math.max(0, Math.round(Number(e.target.value)) || 0)) * 60 })} />
                      min
                    </label>
                  ))}
              </Setting>
            </section>
            <section id="settings-Optimization" className="py-4">
              <h3 className="text-lg text-slate-900">Optimization</h3>
              <Setting title="Enable Optimization" hint="Reorder stops to meet time windows and shorten the route.">
                <Toggle label="Enable Optimization" checked={draft.settings.autoOptimize} onChange={(v) => setting({ autoOptimize: v })} />
              </Setting>
              <Setting title="Route End" hint="Whether the route returns to the start, or keeps its last stop last.">
                {(Object.keys(ENDS) as (keyof typeof ENDS)[]).map((key) => (
                  <label key={key} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="route-end"
                      className="size-4 accent-brand-800"
                      checked={end === key}
                      onChange={() => setting({ roundTrip: ENDS[key].roundTrip, lockLast: ENDS[key].lockLast })}
                    />
                    {ENDS[key].label}
                  </label>
                ))}
              </Setting>
              <Setting title="Travel Mode" hint="Changes the estimated speed.">
                {choice('Travel Mode', 'travelMode', { driving: 'Driving', walking: 'Walking', bicycling: 'Bicycling' })}
              </Setting>
              <Setting title="Distance Unit" hint="Used in route metrics.">
                {choice('Distance Unit', 'distanceUnit', { km: 'Kilometers', mi: 'Miles' })}
              </Setting>
              <Setting title="Slowdown" hint="Extra time for busy hours and heavy traffic.">
                {percent('Service Time Slowdown', 'serviceSlowdown')}
                {percent('Travel Time Slowdown', 'travelSlowdown')}
              </Setting>
              <Setting title="Optimization Fine-Tuning" hint="How much optimization cares about each. Higher means more important; all at 0 leaves it to Directions.">
                {priority('Prioritize Distance', 'priorityDistance')}
                {priority('Prioritize Travel Time', 'priorityTravel')}
                {priority('Prioritize Wait Time', 'priorityWait')}
              </Setting>
            </section>
            <section id="settings-Restrictions" className="py-4">
              <h3 className="text-lg text-slate-900">Restrictions</h3>
              <p className="text-xs text-amber-700">Optimization follows Directions where the roads are known. The rest is only saved for now.</p>
              <Setting title="Directions" hint="What optimization favours.">
                {choice('Directions', 'directionsBias', { time: 'Time', distance: 'Distance', timeWithTraffic: 'Time with traffic' })}
              </Setting>
              <Setting title="Avoid Highways" hint="Keep off highways.">
                <Toggle label="Avoid Highways" checked={draft.settings.avoidHighways} onChange={(v) => setting({ avoidHighways: v })} />
              </Setting>
              <Setting title="Avoid Tolls" hint="Keep off toll roads.">
                <Toggle label="Avoid Tolls" checked={draft.settings.avoidTolls} onChange={(v) => setting({ avoidTolls: v })} />
              </Setting>
              <Setting title="Avoidance Zones" hint="When the route is optimized, the stops in these zones are left out and put in a route of their own.">
                {zones.error && <p role="alert" className="text-red-700">{zones.error}</p>}
                {zones.territories?.length === 0 && <p className="text-slate-500">There are no avoidance zones. <a href="#/avoidance-zones" className="underline">Add one</a>.</p>}
                {zones.territories?.map((z) => {
                  const on = draft.settings.avoidZones.includes(z.id)
                  return (
                    <label key={z.id} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        className="size-4 accent-brand-800"
                        checked={on}
                        disabled={!on && draft.settings.avoidZones.length >= MAX_AVOID_ZONES}
                        onChange={() => setting({ avoidZones: on ? draft.settings.avoidZones.filter((id) => id !== z.id) : [...draft.settings.avoidZones, z.id] })}
                      />
                      <span className="size-3 rounded-full" style={{ backgroundColor: z.color }} />
                      {z.name}
                    </label>
                  )
                })}
              </Setting>
              {(['uTurns', 'leftTurns', 'rightTurns'] as const).map((key) => (
                <Setting key={key} title={TURNS[key]} hint="Whether the path may use them.">
                  {choice(TURNS[key], key, { allow: 'Allow', forbid: 'Forbid' })}
                </Setting>
              ))}
            </section>
            </fieldset>
          </div>
        </div>
        <footer className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
          {blocker && <span role="status" className="mr-auto text-amber-700">{blocker}</span>}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!!blocker} onClick={save}>Save</Button>
        </footer>
      </div>
    </div>
  )
}
