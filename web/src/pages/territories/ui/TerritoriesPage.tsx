import { ArrowLeft, Circle as CircleIcon, FileCode2, Hexagon, Pencil, Route as RouteIcon, Square, Trash2, Undo2, BookUser, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  canPlan, centerOf, contains, metersBetween, nextColor, orderStop, outline, stopOf, useContacts, useOrders, useTerritories,
  type ImportStop, type LatLng, type NewTerritory, type Shape, type Territory,
} from '@/entities/route'
import { PlanDialog, PlanSeparateDialog } from '@/features/plan-stops'
import { MapView, type MapArea, type MapDot, type MapTrack } from '@/shared/map'
import { Button, Modal, cx, inputClass } from '@/shared/ui'
import { KmlDialog } from './KmlDialog'
import { TerritoryDialog } from './TerritoryDialog'

type Mode = 'polygon' | 'rectangle' | 'circle'
const MODES: { mode: Mode; label: string; hint: string; icon: typeof Hexagon }[] = [
  { mode: 'polygon', label: 'Polygon', hint: 'Click the corners, then Finish.', icon: Hexagon },
  { mode: 'rectangle', label: 'Rectangle', hint: 'Click two opposite corners.', icon: Square },
  { mode: 'circle', label: 'Circle', hint: 'Click the centre, then a point of the edge.', icon: CircleIcon },
]
/** Every dot is a feature of the map; more than this and it gets slow. */
const DOTS = 3000

type Open =
  | { kind: 'save'; shape: Shape }
  | { kind: 'edit'; territory: Territory }
  | { kind: 'remove'; territories: Territory[] }
  | { kind: 'kml' }
  | { kind: 'plan'; name: string; stops: ImportStop[]; day: string }
  | { kind: 'separate'; groups: { name: string; stops: ImportStop[] }[]; day: string }

/** Named areas of the map, and what is in them: orders to plan and clients to visit. */
export function TerritoriesPage() {
  const book = useTerritories()
  const orders = useOrders()
  const contacts = useContacts()
  const [draft, setDraft] = useState<{ mode: Mode; points: LatLng[] } | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [day, setDay] = useState('')
  const [open, setOpen] = useState<Open | null>(null)
  const close = () => setOpen(null)
  const all = useMemo(() => book.territories ?? [], [book.territories])

  // What each territory holds: the orders that can be planned (on the day, if one is chosen) and the clients.
  const planable = useMemo(() => (orders.orders ?? []).filter((o) => canPlan(o) && (!day || o.scheduledFor === day)), [orders.orders, day])
  const held = useMemo(
    () => new Map(all.map((t) => [t.id, {
      orders: planable.filter((o) => contains(t.shape, o.contact)),
      contacts: (contacts.contacts ?? []).filter((c) => contains(t.shape, c)),
    }])),
    [all, planable, contacts.contacts],
  )
  const chosen = all.filter((t) => selected.has(t.id))

  const finish = (shape: Shape) => {
    setDraft(null)
    setOpen({ kind: 'save', shape })
  }
  const pick = (at: LatLng) => {
    if (!draft) return
    const points = [...draft.points, at]
    if (draft.mode === 'polygon') return setDraft({ ...draft, points })
    if (points.length < 2) return setDraft({ ...draft, points })
    const [a, b] = points
    if (draft.mode === 'rectangle') {
      if (a.lat !== b.lat && a.lng !== b.lng) finish({ type: 'rectangle', points })
    } else {
      const radius = Math.round(metersBetween(a, b))
      if (radius > 0) finish({ type: 'circle', points: [a], radius })
    }
  }
  const select = (id: number) =>
    setSelected((now) => {
      const next = new Set(now)
      if (!next.delete(id)) next.add(id)
      return next
    })

  const areas = useMemo<MapArea[]>(() => {
    const drawn = all.map((t) => ({ ring: outline(t.shape), color: t.color }))
    return draft?.mode === 'polygon' && draft.points.length >= 3 ? [...drawn, { ring: draft.points, color: '#0f172a' }] : drawn
  }, [all, draft])
  const dots = useMemo<MapDot[]>(() => {
    if (draft) return draft.points.map((p) => ({ ...p, color: '#0f172a' }))
    return [
      ...planable.slice(0, DOTS).map((o) => ({ lat: o.contact.lat, lng: o.contact.lng, color: '#2563eb' })),
      ...(contacts.contacts ?? []).slice(0, DOTS).map((c) => ({ lat: c.lat, lng: c.lng, color: '#94a3b8' })),
    ]
  }, [draft, planable, contacts.contacts])
  const tracks = useMemo<MapTrack[]>(
    () => [{
      key: 'territories',
      color: '#0f172a',
      line: [],
      pins: all.map((t) => ({ key: String(t.id), ...centerOf(t.shape), label: t.name, text: t.name.slice(0, 1).toUpperCase(), color: t.color, raised: selected.has(t.id) })),
    }],
    [all, selected],
  )

  const stopsOf = (t: Territory) => held.get(t.id)!.orders.map(orderStop)
  const dayOf = (...list: Territory[]) => day || held.get(list[0]?.id)?.orders[0]?.scheduledFor || ''
  const combined = () => {
    const seen = new Set<number>()
    return chosen.flatMap((t) => held.get(t.id)!.orders).filter((o) => !seen.has(o.id) && seen.add(o.id)).map(orderStop)
  }
  const separate = () => {
    const seen = new Set<number>()
    return chosen
      .map((t) => ({ name: t.name, stops: held.get(t.id)!.orders.filter((o) => !seen.has(o.id) && seen.add(o.id)).map(orderStop) }))
      .filter((g) => g.stops.length > 0)
  }
  const nothing = chosen.every((t) => held.get(t.id)!.orders.length === 0)
  const errors = [book.error, orders.error, contacts.error].filter(Boolean)

  return (
    <main className="flex h-screen flex-col gap-3 bg-slate-100 p-6 text-sm text-slate-700">
      <header className="flex flex-wrap items-center gap-3">
        <a href="#/routes" aria-label="Back to routes" className="rounded p-1.5 hover:bg-white"><ArrowLeft className="size-5" /></a>
        <h1 className="text-2xl font-semibold text-slate-900">Territories</h1>
        {book.territories && <span className="text-slate-500">{all.length} territories</span>}
        <div className="ml-auto flex gap-2">
          <Button onClick={() => setOpen({ kind: 'kml' })}><FileCode2 className="size-4" />Create from KML</Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Draw a territory" className="flex rounded-md border border-slate-300 bg-white p-0.5">
          {MODES.map(({ mode, label, icon: Icon }) => (
            <button key={mode} type="button" aria-pressed={draft?.mode === mode} onClick={() => setDraft(draft?.mode === mode ? null : { mode, points: [] })} className={cx('inline-flex items-center gap-1.5 rounded px-3 py-1', draft?.mode === mode && 'bg-brand-800 text-white')}>
              <Icon className="size-4" />{label}
            </button>
          ))}
        </div>
        {draft && (
          <>
            <span role="status" className="text-slate-600">{MODES.find((m) => m.mode === draft.mode)!.hint}</span>
            {draft.mode === 'polygon' && (
              <>
                <Button variant="primary" disabled={draft.points.length < 3} onClick={() => finish({ type: 'polygon', points: draft.points })}>Finish</Button>
                <Button disabled={!draft.points.length} onClick={() => setDraft({ ...draft, points: draft.points.slice(0, -1) })}><Undo2 className="size-4" />Undo</Button>
              </>
            )}
            <Button onClick={() => setDraft(null)}>Cancel</Button>
          </>
        )}
        {!draft && (
          <div className="flex items-center gap-1">
            <input type="date" aria-label="Scheduled For Date" title="Only orders for this day are counted and planned" className={cx(inputClass, 'w-40')} value={day} onChange={(e) => setDay(e.target.value)} />
            {day && <button type="button" aria-label="Any day" title="Any day" onClick={() => setDay('')} className="rounded p-1.5 hover:bg-white"><X className="size-4" /></button>}
          </div>
        )}
        {!draft && chosen.length > 0 && (
          <>
            <Button disabled={nothing} onClick={() => setOpen({ kind: 'plan', name: 'Route from Territories', stops: combined(), day: dayOf(...chosen) })}><RouteIcon className="size-4" />Plan Combined Route ({chosen.length})</Button>
            <Button disabled={nothing} onClick={() => setOpen({ kind: 'separate', groups: separate(), day: dayOf(...chosen) })}><RouteIcon className="size-4" />Plan Separate Routes ({chosen.length})</Button>
            <Button onClick={() => setOpen({ kind: 'remove', territories: chosen })}><Trash2 className="size-4" />Remove Selected ({chosen.length})</Button>
          </>
        )}
      </div>

      {errors.map((message) => <p key={message} role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">{message}</p>)}

      <div className="flex min-h-0 flex-1 gap-3">
        <aside aria-label="Territories" className="flex w-96 shrink-0 flex-col overflow-auto rounded-lg border border-slate-200 bg-white">
          {!book.territories && !book.error && <p className="p-4 text-slate-400">Loading…</p>}
          {book.territories?.length === 0 && <p className="p-4">There are no territories. Draw an area on the map, or create them from a KML file.</p>}
          <ul>
            {all.map((t) => {
              const inside = held.get(t.id)!
              return (
                <li key={t.id} className={cx('flex items-start gap-2 border-b border-slate-100 p-3', selected.has(t.id) && 'bg-brand-600/5')}>
                  <input type="checkbox" aria-label={`Select ${t.name}`} className="mt-1 size-4 accent-brand-800" checked={selected.has(t.id)} onChange={() => select(t.id)} />
                  <span className="mt-1 size-4 shrink-0 rounded-full" style={{ backgroundColor: t.color }} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-900">{t.name}</p>
                    <p className="text-slate-500">
                      <span aria-label={`Orders in ${t.name}`}>{inside.orders.length} orders</span> · <span aria-label={`Contacts in ${t.name}`}>{inside.contacts.length} contacts</span>
                    </p>
                  </div>
                  <div className="flex shrink-0">
                    <IconButton label={`Plan Route from Orders in ${t.name}`} disabled={!inside.orders.length} onClick={() => setOpen({ kind: 'plan', name: t.name, stops: stopsOf(t), day: dayOf(t) })}><RouteIcon className="size-4" /></IconButton>
                    <IconButton label={`Plan Route from Address Book in ${t.name}`} disabled={!inside.contacts.length} onClick={() => setOpen({ kind: 'plan', name: t.name, stops: inside.contacts.map(stopOf), day: '' })}><BookUser className="size-4" /></IconButton>
                    <IconButton label={`Edit ${t.name}`} onClick={() => setOpen({ kind: 'edit', territory: t })}><Pencil className="size-4" /></IconButton>
                    <IconButton label={`Remove ${t.name}`} onClick={() => setOpen({ kind: 'remove', territories: [t] })}><Trash2 className="size-4" /></IconButton>
                  </div>
                </li>
              )
            })}
          </ul>
        </aside>
        <section aria-label="Territories map" className="relative min-h-0 flex-1 overflow-hidden rounded-lg border border-slate-200">
          <MapView tracks={tracks} areas={areas} dots={dots} picking={!!draft} refit={String(all.length)} onPick={pick} onPin={(key) => select(Number(key))} />
        </section>
      </div>

      {open?.kind === 'save' && (
        <TerritoryDialog title="New Territory" name={`Territory ${all.length + 1}`} color={nextColor(all.map((t) => t.color))} onClose={close} onSave={(name, color) => book.add([{ name, color, shape: open.shape }])} />
      )}
      {open?.kind === 'edit' && (
        <TerritoryDialog title="Edit Territory" name={open.territory.name} color={open.territory.color} onClose={close} onSave={(name, color) => book.edit(open.territory.id, { name, color, shape: open.territory.shape })} />
      )}
      {open?.kind === 'kml' && <KmlDialog onClose={close} onSave={(list: NewTerritory[]) => book.add(list)} />}
      {open?.kind === 'plan' && <PlanDialog stops={open.stops} name={open.name} day={open.day} onClose={close} />}
      {open?.kind === 'separate' && <PlanSeparateDialog groups={open.groups} day={open.day} onClose={close} onDone={() => { window.location.hash = '#/routes' }} />}
      {open?.kind === 'remove' && (
        <Modal
          title="Remove Territories"
          submitLabel="Remove"
          onClose={close}
          onSubmit={() => {
            const ids = open.territories.map((t) => t.id)
            void book.remove(ids).then((ok) => ok && setSelected((now) => new Set([...now].filter((id) => !ids.includes(id)))))
            close()
          }}
        >
          <p>Remove {open.territories.length === 1 ? `“${open.territories[0].name}”` : `${open.territories.length} territories`}? The orders and contacts in {open.territories.length === 1 ? 'it' : 'them'} stay as they are.</p>
        </Modal>
      )}
    </main>
  )
}

function IconButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="rounded p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 disabled:opacity-30 disabled:hover:bg-transparent">
      {children}
    </button>
  )
}
