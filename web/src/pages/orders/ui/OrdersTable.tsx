import { useVirtualizer } from '@tanstack/react-virtual'
import { Pencil, Route as RouteIcon, Trash2 } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { ORDER_STATUS_LABELS, canPlan, personOf, type Order, type OrderStatus } from '@/entities/route'
import { formatDate, routeHref } from '@/shared/lib'
import { cx } from '@/shared/ui'

const ROW = 44
const COLUMNS: [string, number][] = [
  ['', 40], ['Order', 60], ['Alias', 150], ['Address', 200], ['Customer', 120], ['Scheduled For', 110], ['Status', 100],
  ['Priority', 60], ['Weight', 60], ['Revenue', 70], ['Route', 150], ['', 110],
]
const cell = (i: number) => ({ flex: `${COLUMNS[i][1]} 0 ${COLUMNS[i][1]}px`, minWidth: 0 })
const check = 'size-4 accent-brand-800'

const TONES: Record<OrderStatus, string> = {
  new: 'bg-slate-100 text-slate-700',
  scheduled: 'bg-brand-600/10 text-brand-800',
  routed: 'bg-amber-100 text-amber-800',
  closed: 'bg-go-500/15 text-go-600',
  failed: 'bg-red-100 text-red-700',
  canceled: 'bg-slate-100 text-slate-400 line-through',
}

const Action = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => (
  <button type="button" aria-label={label} title={label} onClick={onClick} className="rounded p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900">
    {children}
  </button>
)

export function OrdersTable({ orders, selected, onSelect, onEdit, onInsert, onRemove }: {
  orders: Order[]
  selected: Set<number>
  onSelect: (ids: number[], on: boolean) => void
  onEdit: (order: Order) => void
  onInsert: (order: Order) => void
  onRemove: (order: Order) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({ count: orders.length, getScrollElement: () => scroller.current, estimateSize: () => ROW, overscan: 12 })
  const all = orders.length > 0 && orders.every((o) => selected.has(o.id))
  return (
    <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200 bg-white">
      <div role="table" aria-label="Orders" aria-rowcount={orders.length + 1} className="whitespace-nowrap" style={{ minWidth: COLUMNS.reduce((n, c) => n + c[1], 0) }}>
        <div role="row" className="sticky top-0 z-10 flex h-10 items-center bg-slate-50 font-semibold text-slate-900 shadow-[0_1px_0] shadow-slate-200">
          <div role="columnheader" style={cell(0)} className="px-3">
            <input type="checkbox" aria-label="Select all orders" className={check} checked={all} onChange={(e) => onSelect(orders.map((o) => o.id), e.target.checked)} />
          </div>
          {COLUMNS.slice(1).map(([label], i) => <div role="columnheader" key={i} style={cell(i + 1)} className="px-2">{label}</div>)}
        </div>
        <div role="rowgroup" className="relative" style={{ height: virtual.getTotalSize() }}>
          {virtual.getVirtualItems().map((item) => {
            const o = orders[item.index]
            const c = o.contact
            const values: ReactNode[] = [
              o.id, c.alias, c.address, personOf(c), o.scheduledFor ? formatDate(o.scheduledFor) : '',
              <span key="status" className={cx('rounded-full px-2 py-0.5 text-xs font-medium', TONES[o.status])}>{ORDER_STATUS_LABELS[o.status]}</span>,
              c.priority, c.weight || '', c.revenue || '',
              o.routeId && <a href={routeHref(o.routeId)} className="text-brand-800 hover:underline">{o.routeName}</a>,
            ]
            return (
              <div
                role="row"
                key={o.id}
                aria-rowindex={item.index + 2}
                className={cx('absolute inset-x-0 flex items-center border-b border-slate-100 hover:bg-slate-50', selected.has(o.id) && 'bg-brand-600/5')}
                style={{ top: item.start, height: ROW }}
              >
                <div role="cell" style={cell(0)} className="px-3">
                  <input type="checkbox" aria-label={`Select ${c.alias}`} className={check} checked={selected.has(o.id)} onChange={(e) => onSelect([o.id], e.target.checked)} />
                </div>
                {values.map((value, i) => (
                  <div role="cell" key={i} style={cell(i + 1)} className="truncate px-2" title={typeof value === 'string' ? value : undefined}>{value}</div>
                ))}
                <div role="cell" style={cell(11)} className="flex justify-end pr-1">
                  <Action label={`Edit ${c.alias}`} onClick={() => onEdit(o)}><Pencil className="size-4" /></Action>
                  {canPlan(o) && <Action label={`Insert ${c.alias} into best route`} onClick={() => onInsert(o)}><RouteIcon className="size-4" /></Action>}
                  <Action label={`Delete ${c.alias}`} onClick={() => onRemove(o)}><Trash2 className="size-4" /></Action>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
