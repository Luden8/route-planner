import { useVirtualizer } from '@tanstack/react-virtual'
import { Pencil, Route as RouteIcon, Trash2 } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import type { Contact, Visits } from '@/entities/route'
import { formatDate, routeHref } from '@/shared/lib'
import { cx } from '@/shared/ui'

const ROW = 44
const COLUMNS: [string, number][] = [
  ['', 40], ['Alias', 150], ['Address', 200], ['First Name', 90], ['Last Name', 90], ['Phone', 140], ['Email', 140], ['Group', 80],
  ['Routes', 60], ['Visits', 55], ['Last Visit', 100], ['Last Route', 130], ['', 110],
]
const cell = (i: number) => ({ flex: `${COLUMNS[i][1]} 0 ${COLUMNS[i][1]}px`, minWidth: 0 })
const check = 'size-4 accent-brand-800'

const Action = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => (
  <button type="button" aria-label={label} title={label} onClick={onClick} className="rounded p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900">
    {children}
  </button>
)

export function ContactsTable({ contacts, visits, selected, onSelect, onEdit, onInsert, onRemove }: {
  contacts: Contact[]
  visits: Map<number, Visits>
  selected: Set<number>
  onSelect: (ids: number[], on: boolean) => void
  onEdit: (contact: Contact) => void
  onInsert: (contact: Contact) => void
  onRemove: (contact: Contact) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({ count: contacts.length, getScrollElement: () => scroller.current, estimateSize: () => ROW, overscan: 12 })
  const all = contacts.length > 0 && contacts.every((c) => selected.has(c.id))
  return (
    <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200 bg-white">
      <div role="table" aria-label="Contacts" aria-rowcount={contacts.length + 1} className="whitespace-nowrap" style={{ minWidth: COLUMNS.reduce((n, c) => n + c[1], 0) }}>
        <div role="row" className="sticky top-0 z-10 flex h-10 items-center bg-slate-50 font-semibold text-slate-900 shadow-[0_1px_0] shadow-slate-200">
          <div role="columnheader" style={cell(0)} className="px-3">
            <input type="checkbox" aria-label="Select all contacts" className={check} checked={all} onChange={(e) => onSelect(contacts.map((c) => c.id), e.target.checked)} />
          </div>
          {COLUMNS.slice(1).map(([label], i) => <div role="columnheader" key={i} style={cell(i + 1)} className="px-2">{label}</div>)}
        </div>
        <div role="rowgroup" className="relative" style={{ height: virtual.getTotalSize() }}>
          {virtual.getVirtualItems().map((item) => {
            const c = contacts[item.index]
            const seen = visits.get(c.id)
            const values: ReactNode[] = [
              c.alias, c.address, c.firstName, c.lastName, c.phone, c.email, c.group, seen?.routes ?? 0, seen?.visits ?? 0,
              seen?.lastVisit ? formatDate(seen.lastVisit) : '',
              seen && <a href={routeHref(seen.lastRoute.id)} className="text-brand-800 hover:underline">{seen.lastRoute.name}</a>,
            ]
            return (
              <div
                role="row"
                key={c.id}
                aria-rowindex={item.index + 2}
                className={cx('absolute inset-x-0 flex items-center border-b border-slate-100 hover:bg-slate-50', selected.has(c.id) && 'bg-brand-600/5')}
                style={{ top: item.start, height: ROW }}
              >
                <div role="cell" style={cell(0)} className="px-3">
                  <input type="checkbox" aria-label={`Select ${c.alias}`} className={check} checked={selected.has(c.id)} onChange={(e) => onSelect([c.id], e.target.checked)} />
                </div>
                {values.map((value, i) => (
                  <div role="cell" key={i} style={cell(i + 1)} className="truncate px-2" title={typeof value === 'string' ? value : undefined}>{value}</div>
                ))}
                <div role="cell" style={cell(12)} className="flex justify-end pr-1">
                  <Action label={`Edit ${c.alias}`} onClick={() => onEdit(c)}><Pencil className="size-4" /></Action>
                  <Action label={`Insert ${c.alias} into best route`} onClick={() => onInsert(c)}><RouteIcon className="size-4" /></Action>
                  <Action label={`Remove ${c.alias}`} onClick={() => onRemove(c)}><Trash2 className="size-4" /></Action>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
