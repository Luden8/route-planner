import { ArrowDownToLine, ArrowUpToLine, ClipboardCopy, CopyPlus, House, ListOrdered, MapPinPlus, Route as RouteIcon, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { LOCKED, STOP_TYPE_LABELS, distanceKm, firstMovableIndex, makeStartBlocker, movableEnd, removeStopBlocker, useStore, type Destination, type Route } from '@/entities/route'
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
        {(dialog?.kind === 'move' || dialog?.kind === 'best') && dialogIndex >= 0 && (
          <MoveDialog
            best={dialog.kind === 'best'}
            stop={route.destinations[dialogIndex]}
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

function MoveDialog({ best, stop, targets, date, onClose, onSubmit }: {
  best: boolean
  stop: Destination
  targets: { route: Route; km: number }[]
  date: string
  onClose: () => void
  onSubmit: (routeId: string) => void
}) {
  const [chosen, setChosen] = useState(targets[0]?.route.id ?? '')
  const label = ({ route, km }: { route: Route; km: number }) => `${route.name} · ${km.toFixed(1)} km away`
  return (
    <Modal
      title={best ? 'Insert Into Best Route' : 'Insert Into Route'}
      submitLabel="Move"
      submitDisabled={!chosen}
      onClose={onClose}
      onSubmit={() => { onSubmit(chosen); onClose() }}
    >
      {targets.length === 0 ? (
        <p>No other unlocked route on {formatDate(date)}.</p>
      ) : best ? (
        <p>Move “{stop.alias}” to <b>{label(targets[0])}</b>?</p>
      ) : (
        <Field label={`Unlocked routes on ${formatDate(date)}, nearest first`}>
          <select autoFocus className={inputClass} value={chosen} onChange={(e) => setChosen(e.target.value)}>
            {targets.slice(0, 50).map((t) => (
              <option key={t.route.id} value={t.route.id}>{label(t)}</option>
            ))}
          </select>
        </Field>
      )}
    </Modal>
  )
}
