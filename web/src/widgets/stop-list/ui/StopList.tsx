import { ChevronDown, ChevronUp, Clock, EllipsisVertical, GripVertical, House, ListChecks, Search, StickyNote, Trash2, Truck } from 'lucide-react'
import { useState } from 'react'
import { REPORTED_STOP, STOP_TYPE_LABELS, VisitBadge, bundleGroups, firstMovableIndex, earlyDropoffs, formatWindows, isReported, movableEnd, type BundleBy, type Destination, type Schedule } from '@/entities/route'
import { formatDayTime } from '@/shared/lib'
import { Button, cx } from '@/shared/ui'

export function StopList({ destinations, schedule, selectedId, lockLast, bundleBy, readOnly, onSelect, onMove, onRemove, onMenu }: {
  destinations: Destination[]
  schedule: Schedule
  selectedId: number | null
  lockLast: boolean
  bundleBy: BundleBy
  readOnly: boolean
  onSelect: (id: number) => void
  onMove: (from: number, to: number) => void
  onRemove: (ids: number[]) => void
  /** Open the menu of one destination at this point of the window. */
  onMenu: (id: number, at: { x: number; y: number }) => void
}) {
  const [search, setSearch] = useState('')
  const [multiOn, setMulti] = useState(false)
  const multi = multiOn && !readOnly
  const [checked, setChecked] = useState<number[]>([])
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)
  const needle = search.trim().toLowerCase()
  const early = earlyDropoffs(destinations)
  const bundle = bundleGroups(destinations, bundleBy)
  const min = firstMovableIndex(destinations)
  const max = movableEnd(destinations, lockLast)

  const selected = checked.filter((id) => destinations.some((d) => d.id === id && !isReported(d)))

  const endDrag = () => {
    setDragFrom(null)
    setDragOver(null)
  }

  return (
    <>
      <div className="flex items-center gap-2 border-b border-slate-200 p-3">
        <label className="flex flex-1 items-center gap-2 rounded-md border border-slate-200 px-3 py-1.5 focus-within:border-brand-600">
          <Search className="size-4 text-slate-400" />
          <input aria-label="Search destinations" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full outline-none" />
        </label>
        <button
          type="button"
          aria-label="Select multiple"
          aria-pressed={multi}
          disabled={readOnly}
          title={readOnly ? 'Route is locked' : undefined}
          onClick={() => {
            setMulti(!multi)
            setChecked([])
          }}
          className={cx('rounded-md p-1.5 hover:bg-slate-100 disabled:opacity-30', multi && 'bg-brand-50 text-brand-800')}
        >
          <ListChecks className="size-5" />
        </button>
      </div>
      {multi && (
        <div className="flex items-center justify-between border-b border-slate-200 px-3 py-1.5">
          <span>{selected.length} selected</span>
          <Button
            variant="ghost"
            disabled={!selected.length}
            onClick={() => onRemove(selected)}
          >
            <Trash2 className="size-4" />Remove
          </Button>
        </div>
      )}
      <ol className="min-h-0 flex-1 overflow-auto">
        {destinations.map((d, i) => {
          if (needle && !`${d.alias} ${d.address}`.toLowerCase().includes(needle)) return null
          const movable = i >= min && i < max && !needle && !multi && !readOnly
          const id = d.id
          return (
            <li
              key={id}
              draggable={movable}
              onDragStart={() => setDragFrom(i)}
              onDragEnd={endDrag}
              onContextMenu={(e) => {
                if (multi) return
                e.preventDefault()
                onMenu(id, { x: e.clientX, y: e.clientY })
              }}
              onDragOver={(e) => {
                if (dragFrom === null || i < min || i >= max) return
                e.preventDefault()
                setDragOver(i)
              }}
              onDrop={(e) => {
                e.preventDefault()
                if (dragFrom !== null) onMove(dragFrom, i)
                endDrag()
              }}
              className={cx(
                'group relative flex gap-1 border-b border-slate-100 py-2 pr-3 pl-1',
                selectedId === id ? 'bg-brand-50' : 'hover:bg-slate-50',
                dragOver === i && dragFrom !== i && 'ring-2 ring-brand-600 ring-inset',
              )}
            >
              <GripVertical className={cx('mt-0.5 size-4 shrink-0 text-slate-300', movable ? 'cursor-grab' : 'invisible')} />
              <div className="flex w-6 shrink-0 flex-col items-center">
                {multi && !d.isDepot ? (
                  <input
                    type="checkbox"
                    aria-label={`Select ${d.alias}`}
                    className="mt-0.5 size-4 accent-brand-800 disabled:opacity-30"
                    disabled={isReported(d)}
                    title={isReported(d) ? REPORTED_STOP : undefined}
                    checked={selected.includes(id)}
                    onChange={() => setChecked((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))}
                  />
                ) : d.isDepot ? (
                  <House className="size-5 text-brand-800" />
                ) : (
                  <span className="font-semibold text-brand-600">{i}</span>
                )}
                <span className="mt-1 w-1 flex-1 rounded bg-blue-200" />
              </div>
              <button type="button" onClick={() => onSelect(id)} className="min-w-0 flex-1 text-left">
                <span className="flex justify-between gap-2">
                  <span className="truncate font-semibold text-slate-900">{d.alias}</span>
                  <span className="shrink-0 text-xs text-slate-900">{formatDayTime(schedule.arrivals[i])}</span>
                </span>
                <span className="block text-slate-500">{d.address}</span>
                {!d.isDepot && (
                  <span className="mt-1 flex items-center gap-4 text-slate-500">
                    <span className="inline-flex items-center gap-1.5"><Truck className="size-4" />{STOP_TYPE_LABELS[d.stopType]}</span>
                    {d.pair && <span className="inline-flex items-center gap-1" title="A pickup and its drop-off share this label">Pair {d.pair}</span>}
                    {bundle[i] >= 0 && (
                      <span className="inline-flex items-center gap-1" title="Destinations at one place make up a bundle">
                        Bundle of {bundle.filter((g) => g === bundle[i]).length}
                      </span>
                    )}
                    {early.has(d.id) && <b className="text-red-700">Before its pickup</b>}
                    <VisitBadge status={d.visitStatus} />
                    {d.outOfSequence && <b className="text-amber-700" title="The driver visited it before an earlier stop">Out of sequence</b>}
                    {d.notes.length > 0 && (
                      <span className="inline-flex items-center gap-1" title={`${d.notes.length} notes`}><StickyNote className="size-4" />{d.notes.length}</span>
                    )}
                  </span>
                )}
                {d.timeWindows.length > 0 && (
                  <span className={cx('mt-1 flex flex-wrap items-center gap-x-1.5 text-xs', schedule.late[i] ? 'text-red-700' : 'text-slate-500')}>
                    <Clock className="size-3.5" />
                    {formatWindows(d.timeWindows)}
                    {schedule.late[i] && <b>Late</b>}
                    {schedule.waits[i] >= 1 && <span>Wait {Math.round(schedule.waits[i])} min</span>}
                  </span>
                )}
              </button>
              {!multi && (
                <div className="absolute right-2 bottom-1 flex opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                  {movable && (
                    <>
                  <button type="button" aria-label={`Move ${d.alias} up`} disabled={i <= min} onClick={() => onMove(i, i - 1)} className="rounded p-0.5 hover:bg-slate-200 disabled:opacity-30">
                    <ChevronUp className="size-4" />
                  </button>
                  <button type="button" aria-label={`Move ${d.alias} down`} disabled={i >= max - 1} onClick={() => onMove(i, i + 1)} className="rounded p-0.5 hover:bg-slate-200 disabled:opacity-30">
                    <ChevronDown className="size-4" />
                  </button>
                    </>
                  )}
                  <button
                    type="button"
                    aria-label={`Actions for ${d.alias}`}
                    onClick={(e) => {
                      const box = e.currentTarget.getBoundingClientRect()
                      onMenu(id, { x: box.left, y: box.bottom })
                    }}
                    className="rounded p-0.5 hover:bg-slate-200"
                  >
                    <EllipsisVertical className="size-4" />
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </>
  )
}
