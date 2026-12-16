import { Download, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BLANK_CONTACT, MAX_CONTACTS, MAX_IMPORT, MAX_PLANNED, api, useStore, type Depot, type ImportStop, type NewContact, type NewOrder, type Place, type Plan, type PlanRequest, type Route } from '@/entities/route'
import { downloadCsv, fromTimeInput, parseCsv, toTimeInput } from '@/shared/lib'
import { Button, Drawer, Field, cx, inputClass } from '@/shared/ui'
import { FIELDS, FIELD_NAMES, guessMapping, toDrafts, type Draft, type Mapping } from '../model/parse'
import { PlanPreview, SplitForm, type Crewing } from './SplitForm'

const EXAMPLE = [
  ['Name', 'Address', 'City', 'ZIP', 'Window From', 'Window To', 'Service Time, min', 'Customer', 'Phone', 'Order ID', 'Weight', 'Notes'],
  ['City Hall', '901 Bagby St', 'Houston', '77002', '9:00 AM', '12:00 PM', 10, 'Ann Lee', '+1 713 555 0100', 'A-1', 20, 'Use the side door'],
  ['Library', '500 McKinney St', 'Houston', '77002', '', '', 5, '', '', 'A-2', 5, ''],
]

interface Row {
  draft: Draft
  /** The address as it is being looked for: the file's, or what was typed over it. */
  query: string
  point: { lat: number; lng: number } | null
  address: string
  places: Place[]
  state: 'file' | 'found' | 'check' | 'missing' | 'failed' | 'searching'
}

const STATES = {
  file: ['Coordinates from file', 'text-slate-500'],
  found: ['Found', 'text-go-600'],
  check: ['Approximate', 'text-amber-700'],
  missing: ['Not found', 'text-red-700'],
  failed: ['Search failed', 'text-red-700'],
  searching: ['Searching…', 'text-slate-400'],
} as const

/** What an address book keeps of a line. */
function contactOf({ draft, point, address }: Row): NewContact {
  const { stopType, serviceSeconds, priority, pieces, weight, cube, revenue, timeWindows, phone, email, customerName } = draft.details
  const said = { stopType, serviceSeconds, priority, pieces, weight, cube, revenue, timeWindows, phone, email }
  const named = draft.person.firstName || draft.person.lastName
  return {
    ...BLANK_CONTACT,
    ...Object.fromEntries(Object.entries(said).filter(([, v]) => v !== undefined)),
    ...(named ? draft.person : { firstName: customerName ?? '', lastName: '' }),
    alias: draft.name,
    address: (address || `${point!.lat.toFixed(6)}, ${point!.lng.toFixed(6)}`).slice(0, 200),
    ...point!,
    group: draft.group,
    custom: draft.note ? [{ name: 'Notes', value: draft.note.slice(0, 500) }] : [],
  }
}

/** Destinations from a CSV file, into a new route or into the given one; or clients into the address book, or orders. */
export function ImportDialog({ route, book, orders, onClose, onDone }: {
  route?: Route
  /** Saves them as contacts; resolves to whether they were saved. */
  book?: (contacts: NewContact[]) => Promise<boolean>
  /** Saves them as orders, on the day the file gives or none; resolves to whether they were saved. */
  orders?: (orders: NewOrder[]) => Promise<boolean>
  onClose: () => void
  /** The route that received them. */
  onDone?: (id: string) => void
}) {
  const store = useStore()
  const [rows, setRows] = useState<string[][]>([])
  const [mapping, setMapping] = useState<Mapping>({})
  const [name, setName] = useState('Imported Route')
  const [date, setDate] = useState(store.today)
  const [time, setTime] = useState('09:00')
  const [optimize, setOptimize] = useState(true)
  /** What the search answered, by what was asked; null where it did not answer. */
  const [answers, setAnswers] = useState<Record<string, Place[] | null>>({})
  const [retries, setRetries] = useState(0)
  const [typed, setTyped] = useState<Record<number, string>>({})
  const [chosen, setChosen] = useState<Record<number, number>>({})
  const [excluded, setExcluded] = useState<Record<number, boolean>>({})
  const [searchError, setSearchError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [split, setSplit] = useState(false)
  const [crewings, setCrewings] = useState<Crewing[]>([])
  const [depots, setDepots] = useState<Depot[]>([])
  const [until, setUntil] = useState('17:00')
  const [balance, setBalance] = useState(true)
  const [roundTrip, setRoundTrip] = useState(true)
  /** The profile the routes start with; empty for none. The default one is taken until a choice is made. */
  const [profile, setProfile] = useState('')
  const chosenProfile = useRef(false)
  const profiles = store.directory.profiles
  const pickProfile = (name: string) => {
    setProfile(name)
    const found = profiles.find((p) => p.name === name)
    if (!found) return
    setTime(toTimeInput(found.startMinutes))
    setRoundTrip(found.settings.roundTrip)
    setOptimize(found.settings.autoOptimize)
  }
  /** The plan last looked at, with what it was made from: it goes stale when that changes. */
  const [looked, setLooked] = useState<{ of: string; plan: Plan; names: string[] } | null>(null)
  const asked = useRef(new Set<string>())

  useEffect(() => {
    if (!chosenProfile.current && store.directory.defaultProfile) {
      chosenProfile.current = true
      pickProfile(store.directory.defaultProfile)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.directory.defaultProfile])

  const drafts = useMemo(() => toDrafts(rows, mapping), [rows, mapping])
  const limit = book || orders ? MAX_CONTACTS : split ? MAX_PLANNED : MAX_IMPORT - (route ? route.destinations.length - 1 : 0)
  const tooMany = drafts.length > limit
  const wanted = useMemo(
    () => (tooMany ? [] : [...new Set(drafts.flatMap((d) => (d.point ? [] : [(typed[d.row] ?? d.query).trim()])).filter((q) => q.length >= 3))]),
    [drafts, typed, tooMany],
  )

  useEffect(() => {
    const fresh = wanted.filter((q) => !asked.current.has(q))
    fresh.forEach((q) => asked.current.add(q))
    // The server takes this many addresses at a time.
    for (let from = 0; from < fresh.length; from += 200) {
      const part = fresh.slice(from, from + 200)
      const answered = (of: (i: number) => Place[] | null) => setAnswers((all) => ({ ...all, ...Object.fromEntries(part.map((q, i) => [q, of(i)])) }))
      api.geocodeMany(part.map((q) => q.slice(0, 300))).then(
        ({ results, failed }) => {
          setSearchError(null)
          answered((i) => (failed.includes(i) ? null : (results[i] ?? [])))
        },
        (e: Error) => {
          setSearchError(e.message)
          answered(() => null)
        },
      )
    }
  }, [wanted, retries])

  /** Asks again about what got no answer. */
  const searchAgain = () => {
    const lost = Object.keys(answers).filter((q) => answers[q] === null)
    lost.forEach((q) => asked.current.delete(q))
    setAnswers(Object.fromEntries(Object.entries(answers).filter(([q]) => answers[q] !== null)))
    setSearchError(null)
    setRetries((n) => n + 1)
  }

  const list: Row[] = drafts.map((draft) => {
    const query = typed[draft.row] ?? draft.query
    const base = { draft, query, places: [] as Place[] }
    if (draft.point) return { ...base, point: draft.point, address: draft.address, state: 'file' }
    const places = answers[query.trim()]
    if (places === undefined && query.trim().length >= 3) return { ...base, point: null, address: query, state: 'searching' }
    if (places === null) return { ...base, point: null, address: query, state: 'failed' }
    const place = places?.[chosen[draft.row] ?? 0]
    if (!place) return { ...base, point: null, address: query, state: 'missing' }
    return { ...base, places, point: { lat: place.lat, lng: place.lng }, address: place.label, state: place.exact ? 'found' : 'check' }
  })
  const taken = list.filter((r) => r.point && !excluded[r.draft.row])
  const count = (state: Row['state']) => list.filter((r) => r.state === state).length
  const searching = count('searching') > 0

  const load = (file: File) => {
    void file.text().then((text) => {
      const parsed = parseCsv(text)
      setRows(parsed)
      const guessed = guessMapping(parsed[0] ?? [])
      setMapping(guessed)
      // Open when the file cannot be used as it is; after that it is the user's to close.
      setColumnsOpen(guessed.address === undefined && guessed.lat === undefined)
      setTyped({})
      setChosen({})
      setExcluded({})
      setName(file.name.replace(/\.[^.]*$/, '') || 'Imported Route')
    })
  }

  const chosenStops = (): ImportStop[] =>
    taken.map(({ draft, point, address }) => ({
      alias: draft.alias,
      address: (address || `${point!.lat.toFixed(6)}, ${point!.lng.toFixed(6)}`).slice(0, 200),
      ...point!,
      details: draft.details,
      note: draft.note || undefined,
    }))
  const planRequest = (dryRun: boolean): PlanRequest => ({
    name: name.trim() || 'Imported Route',
    date,
    startMinutes: fromTimeInput(time),
    endMinutes: fromTimeInput(until),
    vehicles: crewings.map(({ vehicle, driver, depot }) => ({ vehicle, driver, ...(depot === null ? {} : { depot }) })),
    depots,
    stops: chosenStops(),
    balance,
    roundTrip,
    ...(profile ? { profile } : {}),
    dryRun,
  })
  const asking = split ? JSON.stringify(planRequest(true)) : ''
  const preview = looked && looked.of === asking ? looked : null

  const makePlan = () => {
    const request = planRequest(!preview)
    setSaving(true)
    void store.plan(request).then((plan) => {
      setSaving(false)
      if (!plan) return
      if (request.dryRun) setLooked({ of: asking, plan, names: request.stops.map((s) => s.alias) })
      else onClose()
    })
  }

  const submit = () => {
    if (book || orders) {
      setSaving(true)
      const saved = book ? book(taken.map(contactOf)) : orders!(taken.map((row) => ({ contact: contactOf(row), scheduledFor: row.draft.scheduledFor })))
      void saved.then((ok) => {
        setSaving(false)
        if (ok) onClose()
      })
      return
    }
    if (split) return makePlan()
    const stops = chosenStops()
    setSaving(true)
    const done = route
      ? store.addStops(route.id, stops).then((ok) => (ok ? route.id : null))
      : store.create(name.trim() || 'Imported Route', date, fromTimeInput(time), { stops, keepOrder: !optimize, ...(profile ? { profile } : {}) })
    // A refusal is reported by the store; the file stays here to be corrected.
    void done.then((id) => {
      setSaving(false)
      if (!id) return
      onDone?.(id)
      onClose()
    })
  }

  return (
    <Drawer
      title={orders ? 'Upload Orders' : book ? 'Upload Addresses' : route ? 'Import Destinations' : 'Import Route'}
      width="max-w-5xl"
      onClose={onClose}
      footer={
        <>
          {saving && <span role="status" className="mr-auto text-slate-500">Working… many destinations take a few seconds.</span>}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!taken.length || searching || saving || tooMany || (split && (!crewings.length || (preview !== null && !preview.plan.routes.length)))} onClick={submit}>
            {orders ? `Add ${taken.length} orders`
              : book ? `Add ${taken.length} contacts`
              : route ? `Add ${taken.length} destinations`
              : !split ? `Create route with ${taken.length} destinations`
              : preview ? `Create ${preview.plan.routes.length} routes`
              : `Plan ${taken.length} destinations`}
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-auto p-5 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50 focus-within:ring-2 focus-within:ring-brand-600/30">
            <Upload className="size-4" />
            Choose CSV file
            <input type="file" accept=".csv,.txt,.tsv,text/csv" className="sr-only" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
          </label>
          <Button variant="ghost" onClick={() => downloadCsv('import example', EXAMPLE)}><Download className="size-4" />Download example</Button>
          <span className="text-slate-500">The first line names the columns. A line needs an address or coordinates.</span>
        </div>

        {rows.length > 0 && (
          <details open={columnsOpen} onToggle={(e) => setColumnsOpen(e.currentTarget.open)} className="rounded-md border border-slate-200">
            <summary className="cursor-pointer px-3 py-1.5 font-medium">Columns ({Object.keys(mapping).length} recognized)</summary>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 p-3 md:grid-cols-4">
              {FIELD_NAMES.map((field) => (
                <Field key={field} label={FIELDS[field][0]}>
                  <select
                    aria-label={FIELDS[field][0]}
                    className={inputClass}
                    value={mapping[field] ?? ''}
                    onChange={(e) => setMapping(({ [field]: _, ...rest }) => (e.target.value ? { ...rest, [field]: Number(e.target.value) } : rest))}
                  >
                    <option value="">–</option>
                    {rows[0].map((heading, i) => <option key={i} value={i}>{heading || `Column ${i + 1}`}</option>)}
                  </select>
                </Field>
              ))}
            </div>
          </details>
        )}

        {!route && !book && !orders && drafts.length > 0 && (
          <div className="grid gap-x-3 gap-y-2 md:grid-cols-[1fr_auto_auto]">
            <div role="radiogroup" aria-label="How many routes" className="flex gap-4 md:col-span-3">
              {([[false, 'One route'], [true, 'Split between drivers']] as const).map(([value, label]) => (
                <label key={label} className="flex items-center gap-2">
                  <input type="radio" name="split" className="size-4 accent-brand-800" checked={split === value} onChange={() => setSplit(value)} />
                  {label}
                </label>
              ))}
            </div>
            <Field label={split ? 'Plan Name' : 'Route Name'}><input maxLength={200} className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Start Date"><input type="date" required className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Start Time"><input type="time" required className={inputClass} value={time} onChange={(e) => setTime(e.target.value)} /></Field>
            {profiles.length > 0 && (
              <Field label="Optimization Profile">
                <select
                  aria-label="Optimization Profile"
                  className={inputClass}
                  value={profile}
                  onChange={(e) => {
                    chosenProfile.current = true
                    pickProfile(e.target.value)
                  }}
                >
                  <option value="">No profile</option>
                  {profiles.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
                </select>
              </Field>
            )}
            {!split && (
              <label className="flex items-center gap-2 md:col-span-3">
                <input type="checkbox" className="size-4 accent-brand-800" checked={optimize} onChange={(e) => setOptimize(e.target.checked)} />
                Optimize the order (otherwise the order of the file is kept)
              </label>
            )}
          </div>
        )}

        {searchError && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">{searchError}. Only lines with coordinates can be imported.</p>}
        {split && (
          <SplitForm crewings={crewings} onCrewings={setCrewings} depots={depots} onDepots={setDepots} until={until} onUntil={setUntil} balance={balance} onBalance={setBalance} roundTrip={roundTrip} onRoundTrip={setRoundTrip} />
        )}
        {preview && <PlanPreview plan={preview.plan} nameOf={(i) => preview.names[i]} />}
        {tooMany && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
            {book || orders ? `A file takes at most ${MAX_CONTACTS} ${orders ? 'orders' : 'contacts'}` : split ? `A plan takes at most ${MAX_PLANNED} destinations` : `A route takes at most ${MAX_IMPORT} destinations`}, and the file has {drafts.length}.{' '}
            {!split && !route && !book && !orders && drafts.length <= MAX_PLANNED ? 'Split it between drivers, or split the file.' : 'Split the file.'}
          </p>
        )}

        {drafts.length > 0 && !tooMany && (
          <>
            <p role="status">
              {drafts.length} lines: {taken.length} to import
              {count('check') > 0 && <span className="text-amber-700">, {count('check')} approximate — check them</span>}
              {count('missing') > 0 && <span className="text-red-700">, {count('missing')} not found</span>}
              {count('failed') > 0 && <span className="text-red-700">, {count('failed')} not searched</span>}
              {searching && ', searching…'}
            </p>
            {count('failed') > 0 && !searching && <Button className="self-start" onClick={searchAgain}>Search again</Button>}
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-left">
                  {['', 'Line', 'Destination', 'Address', 'Result'].map((h) => <th key={h} scope="col" className={cx('px-2 py-1', h === 'Address' && 'w-2/5')}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {list.map(({ draft, query, point, places, state, address }) => (
                  <tr key={draft.row} className={cx('border-b border-slate-100 align-top', excluded[draft.row] && 'opacity-50')}>
                    <td className="px-2 py-1.5">
                      <input
                        type="checkbox"
                        aria-label={`Import line ${draft.row}`}
                        className="size-4 accent-brand-800"
                        disabled={!point}
                        checked={!!point && !excluded[draft.row]}
                        onChange={(e) => setExcluded({ ...excluded, [draft.row]: !e.target.checked })}
                      />
                    </td>
                    <td className="px-2 py-1.5 text-slate-500">{draft.row}</td>
                    <td className="px-2 py-1.5">
                      {draft.alias}
                      {draft.problems.length > 0 && <span className="block text-xs text-amber-700">Left out: {draft.problems.join(', ')}</span>}
                    </td>
                    <td className="px-2 py-1">
                      {draft.point ? (
                        draft.address || '–'
                      ) : (
                        <input
                          aria-label={`Address of line ${draft.row}`}
                          className={inputClass}
                          key={query}
                          defaultValue={query}
                          onBlur={(e) => e.target.value !== query && setTyped({ ...typed, [draft.row]: e.target.value })}
                          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                        />
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      <span className={cx('font-medium', STATES[state][1])}>{STATES[state][0]}</span>
                      {places.length > 1 ? (
                        <select aria-label={`Place for line ${draft.row}`} className={`${inputClass} mt-1`} value={chosen[draft.row] ?? 0} onChange={(e) => setChosen({ ...chosen, [draft.row]: Number(e.target.value) })}>
                          {places.map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}
                        </select>
                      ) : (
                        (state === 'found' || state === 'check') && <span className="block text-xs text-slate-500">{address}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </Drawer>
  )
}
