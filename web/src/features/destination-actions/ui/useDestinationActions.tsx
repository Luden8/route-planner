import { ArrowDownToLine, ArrowUpToLine, ClipboardCopy, CopyPlus, House, ListOrdered, MapPinPlus, Route as RouteIcon, Trash2 } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { InsertionOptions, LOCKED, STOP_TYPE_LABELS, api, distanceKm, firstMovableIndex, makeStartBlocker, movableEnd, removeStopBlocker, useStore, type Destination, type Insertion, type Route } from '@/entities/route'
import { formatDate } from '@/shared/lib'
import { ContextMenu, Field, Modal, inputClass, type MenuEntry } from '@/shared/ui'

type Dialog = { kind: 'position' | 'move' | 'best'; stopId: number }

/** Unlocked routes of the same day, the one passing closest to the stop first. */
function targetsFor(routes: Route[], from: Route, stop: Destination) {
  return routes
    .filter((r) => r.id !== from.id && !r.locked && r.date === from.date)
    .map((route) => ({ route, km: Math.min(...route.destinations.map((d) => distanceKm(d, stop))) }))
    .sort((a, b) => a.km - b.km)
}

/** The menu of one destination, with the dialogs its items open. */
export function useDestinationActions(route: Route, { onMove, onRemove }: {
  onMove: (from: number, to: number) => void
  onRemove: (ids: number[]) => void
}): { openMenu: (stopId: number, at: { x: number; y: number }) => void; layer: ReactNode } {
  const store = useStore()
  const [menu, setMenu] = useState<{ stopId: number; at: { x: number; y: number } } | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)

  const first = firstMovableIndex(route.destinations)
  const end = movableEnd(route.destinations, route.settings.lockLast)

  const items = (stop: Destination, index: number): MenuEntry[] => {
    const removal = removeStopBlocker(route, stop)
    const start = makeStartBlocker(route, stop)
    const movable = !route.locked && index >= first && index < end
    const fixed = { disabled: !movable, hint: movable ? undefined : route.locked ? LOCKED : 'This destination cannot be moved' }
    return [
      { label: 'Delete Destination', icon: <Trash2 className="size-4" />, onSelect: () => onRemove([stop.id]), disabled: !!removal, hint: removal ?? undefined },
      { label: 'Make Start', icon: <House className="size-4" />, onSelect: () => store.makeStart(route.id, stop.id), disabled: !!start, hint: start ?? undefined },
      { label: 'Make First', icon: <ArrowUpToLine className="size-4" />, onSelect: () => onMove(index, first), ...fixed },
      { label: 'Move to Sequence No.', icon: <ListOrdered className="size-4" />, onSelect: () => setDialog({ kind: 'position', stopId: stop.id }), ...fixed },
      { label: 'Make Last', icon: <ArrowDownToLine className="size-4" />, onSelect: () => onMove(index, end - 1), ...fixed },
      'separator',
      { label: 'Duplicate This Destination', icon: <CopyPlus className="size-4" />, onSelect: () => store.duplicateStop(route.id, stop.id), disabled: route.locked || stop.isDepot, hint: route.locked ? LOCKED : undefined },
      { label: 'Insert Into Route', icon: <MapPinPlus className="size-4" />, onSelect: () => setDialog({ kind: 'move', stopId: stop.id }), disabled: !!removal, hint: removal ?? undefined },
      { label: 'Insert Into Best Route', icon: <RouteIcon className="size-4" />, onSelect: () => setDialog({ kind: 'best', stopId: stop.id }), disabled: !!removal, hint: removal ?? undefined },
      'separator',
      {
        label: 'Copy Details to Clipboard',
        icon: <ClipboardCopy className="size-4" />,
        onSelect: () => void navigator.clipboard.writeText([stop.alias, stop.address, `${stop.lat}, ${stop.lng}`, STOP_TYPE_LABELS[stop.stopType], stop.orderNo].filter(Boolean).join('\n')),
      },
    ]
  }

  const menuIndex = route.destinations.findIndex((d) => d.id === menu?.stopId)
  const dialogIndex = route.destinations.findIndex((d) => d.id === dialog?.stopId)

  return {
    openMenu: (stopId, at) => setMenu({ stopId, at }),
    layer: (
      <>
        {menu && menuIndex >= 0 && <ContextMenu at={menu.at} items={items(route.destinations[menuIndex], menuIndex)} onClose={() => setMenu(null)} />}
        {dialog?.kind === 'position' && dialogIndex >= 0 && (
          <PositionDialog current={dialogIndex} min={first} max={end - 1} onClose={() => setDialog(null)} onSubmit={(to) => onMove(dialogIndex, to)} />
        )}
        {dialog?.kind === 'best' && dialogIndex >= 0 && (
          <BestRouteDialog
            from={route}
            stop={route.destinations[dialogIndex]}
            onClose={() => setDialog(null)}
            onSubmit={(id, after) => store.moveStopToRoute(route.id, dialog.stopId, id, after)}
          />
        )}
        {dialog?.kind === 'move' && dialogIndex >= 0 && (
          <MoveDialog
            targets={targetsFor(store.routes, route, route.destinations[dialogIndex])}
            date={route.date}
            onClose={() => setDialog(null)}
            onSubmit={(id) => store.moveStopToRoute(route.id, dialog.stopId, id)}
          />
        )}
      </>
    ),
  }
}

function PositionDialog({ current, min, max, onClose, onSubmit }: { current: number; min: number; max: number; onClose: () => void; onSubmit: (to: number) => void }) {
  const [value, setValue] = useState(String(current))
  const to = Number(value)
  const valid = Number.isInteger(to) && to >= min && to <= max
  return (
    <Modal title="Move to Sequence No." submitLabel="Move" submitDisabled={!valid} onClose={onClose} onSubmit={() => { onSubmit(to); onClose() }}>
      <Field label={`Sequence number, ${min}–${max}`}>
        <input autoFocus type="number" min={min} max={max} className={inputClass} value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>
    </Modal>
  )
}

function MoveDialog({ targets, date, onClose, onSubmit }: {
  targets: { route: Route; km: number }[]
  date: string
  onClose: () => void
  onSubmit: (routeId: string) => void
}) {
  const [chosen, setChosen] = useState(targets[0]?.route.id ?? '')
  return (
    <Modal title="Insert Into Route" submitLabel="Move" submitDisabled={!chosen} onClose={onClose} onSubmit={() => { onSubmit(chosen); onClose() }}>
      {targets.length === 0 ? (
        <p>No other unlocked route on {formatDate(date)}.</p>
      ) : (
        <Field label={`Unlocked routes on ${formatDate(date)}, nearest first`}>
          <select autoFocus className={inputClass} value={chosen} onChange={(e) => setChosen(e.target.value)}>
            {targets.slice(0, 50).map(({ route, km }) => (
              <option key={route.id} value={route.id}>{`${route.name} · ${km.toFixed(1)} km away`}</option>
            ))}
          </select>
        </Field>
      )}
    </Modal>
  )
}

/** Where the stop would add the least time and distance, at the best place of that route. */
function BestRouteDialog({ from, stop, onClose, onSubmit }: {
  from: Route
  stop: Destination
  onClose: () => void
  onSubmit: (routeId: string, after: number) => void
}) {
  const store = useStore()
  const [found, setFound] = useState<Insertion[] | null>(null)
  const [chosen, setChosen] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    api.insertions(from.date, stop.lat, stop.lng, { routeId: from.id, stopId: stop.id }).then(
      (list) => current && setFound(list),
      (e: Error) => current && setError(e.message),
    )
    return () => {
      current = false
    }
  }, [from.id, from.date, stop.id, stop.lat, stop.lng])

  return (
    <Modal
      title="Insert Into Best Route"
      submitLabel="Move"
      submitDisabled={!found?.length}
      onClose={onClose}
      onSubmit={() => {
        const best = found?.[chosen]
        if (!best) return
        onSubmit(best.routeId, best.after)
        onClose()
      }}
    >
      <p>Move “{stop.alias}” to the route it adds the least to.</p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {!found && !error && <p className="text-slate-400">Looking at the routes of {formatDate(from.date)}…</p>}
      {found?.length === 0 && <p>No other unlocked route on {formatDate(from.date)}.</p>}
      {!!found?.length && <InsertionOptions legend="Best first" options={found} routes={store.routes} chosen={chosen} onChoose={setChosen} />}
    </Modal>
  )
}
