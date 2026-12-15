import { ArrowLeft, FileCode2, Pencil, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { centerOf, nextColor, outline, useTerritories, type NewTerritory, type Shape, type Territory } from '@/entities/route'
import { AreaDialog, DrawToolbar, KmlDialog, useDrawing } from '@/features/draw-areas'
import { MapView, type MapArea, type MapTrack } from '@/shared/map'
import { Button, Modal, cx } from '@/shared/ui'

type Open =
  | { kind: 'save'; shape: Shape }
  | { kind: 'edit'; zone: Territory }
  | { kind: 'remove'; zones: Territory[] }
  | { kind: 'kml' }

/**
 * Areas that routes keep their stops out of. A route chooses the zones it avoids in its
 * settings; when it is optimized, the stops in them go to a route of their own.
 */
export function AvoidanceZonesPage() {
  const book = useTerritories(true)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [open, setOpen] = useState<Open | null>(null)
  const close = () => setOpen(null)
  const all = useMemo(() => book.territories ?? [], [book.territories])
  const drawing = useDrawing((shape) => setOpen({ kind: 'save', shape }))
  const { draft, pick } = drawing
  const chosen = all.filter((z) => selected.has(z.id))

  const select = (id: number) =>
    setSelected((now) => {
      const next = new Set(now)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const areas = useMemo<MapArea[]>(() => {
    const drawn = all.map((z) => ({ ring: outline(z.shape), color: z.color }))
    return draft?.mode === 'polygon' && draft.points.length >= 3 ? [...drawn, { ring: draft.points, color: '#0f172a' }] : drawn
  }, [all, draft])
  const dots = useMemo(() => (draft ? draft.points.map((p) => ({ ...p, color: '#0f172a' })) : []), [draft])
  const tracks = useMemo<MapTrack[]>(
    () => [{
      key: 'zones',
      color: '#0f172a',
      line: [],
      pins: all.map((z) => ({ key: String(z.id), ...centerOf(z.shape), label: z.name, text: z.name.slice(0, 1).toUpperCase(), color: z.color, raised: selected.has(z.id) })),
    }],
    [all, selected],
  )

  return (
    <main className="flex h-screen flex-col gap-3 bg-slate-100 p-6 text-sm text-slate-700">
      <header className="flex flex-wrap items-center gap-3">
        <a href="#/routes" aria-label="Back to routes" className="rounded p-1.5 hover:bg-white"><ArrowLeft className="size-5" /></a>
        <h1 className="text-2xl font-semibold text-slate-900">Avoidance Zones</h1>
        {book.territories && <span className="text-slate-500">{all.length} zones</span>}
        <div className="ml-auto flex gap-2">
          <Button onClick={() => setOpen({ kind: 'kml' })}><FileCode2 className="size-4" />Create from KML</Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <DrawToolbar label="Draw an avoidance zone" drawing={drawing} />
        {!draft && chosen.length > 0 && <Button onClick={() => setOpen({ kind: 'remove', zones: chosen })}><Trash2 className="size-4" />Remove Selected ({chosen.length})</Button>}
      </div>

      {book.error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">{book.error}</p>}

      <div className="flex min-h-0 flex-1 gap-3">
        <aside aria-label="Avoidance zones" className="flex w-96 shrink-0 flex-col overflow-auto rounded-lg border border-slate-200 bg-white">
          {!book.territories && !book.error && <p className="p-4 text-slate-400">Loading…</p>}
          {book.territories?.length === 0 && <p className="p-4">There are no avoidance zones. Draw an area on the map, or create them from a KML file. A route avoids the zones chosen in its settings.</p>}
          <ul>
            {all.map((z) => (
              <li key={z.id} className={cx('flex items-center gap-2 border-b border-slate-100 p-3', selected.has(z.id) && 'bg-brand-600/5')}>
                <input type="checkbox" aria-label={`Select ${z.name}`} className="size-4 accent-brand-800" checked={selected.has(z.id)} onChange={() => select(z.id)} />
                <span className="size-4 shrink-0 rounded-full" style={{ backgroundColor: z.color }} />
                <p className="min-w-0 flex-1 truncate font-semibold text-slate-900">{z.name}</p>
                <IconButton label={`Edit ${z.name}`} onClick={() => setOpen({ kind: 'edit', zone: z })}><Pencil className="size-4" /></IconButton>
                <IconButton label={`Remove ${z.name}`} onClick={() => setOpen({ kind: 'remove', zones: [z] })}><Trash2 className="size-4" /></IconButton>
              </li>
            ))}
          </ul>
        </aside>
        <section aria-label="Avoidance zones map" className="relative min-h-0 flex-1 overflow-hidden rounded-lg border border-slate-200">
          <MapView tracks={tracks} areas={areas} dots={dots} picking={!!draft} refit={String(all.length)} onPick={pick} onPin={(key) => select(Number(key))} />
        </section>
      </div>

      {open?.kind === 'save' && (
        <AreaDialog title="New Avoidance Zone" noun="Avoidance Zone" name={`Zone ${all.length + 1}`} color={nextColor(all.map((z) => z.color))} onClose={close} onSave={(name, color) => book.add([{ name, color, shape: open.shape }])} />
      )}
      {open?.kind === 'edit' && (
        <AreaDialog title="Edit Avoidance Zone" noun="Avoidance Zone" name={open.zone.name} color={open.zone.color} onClose={close} onSave={(name, color) => book.edit(open.zone.id, { name, color, shape: open.zone.shape })} />
      )}
      {open?.kind === 'kml' && <KmlDialog noun="Avoidance Zones" onClose={close} onSave={(list: NewTerritory[]) => book.add(list)} />}
      {open?.kind === 'remove' && (
        <Modal
          title="Remove Avoidance Zones"
          submitLabel="Remove"
          onClose={close}
          onSubmit={() => {
            const ids = open.zones.map((z) => z.id)
            void book.remove(ids).then((ok) => ok && setSelected((now) => new Set([...now].filter((id) => !ids.includes(id)))))
            close()
          }}
        >
          <p>Remove {open.zones.length === 1 ? `“${open.zones[0].name}”` : `${open.zones.length} avoidance zones`}? The routes that avoided {open.zones.length === 1 ? 'it' : 'them'} no longer do.</p>
        </Modal>
      )}
    </main>
  )
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="shrink-0 rounded p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900">
      {children}
    </button>
  )
}
