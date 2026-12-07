import { useVirtualizer } from '@tanstack/react-virtual'
import { Eye, Lock } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Route } from '@/entities/route'
import type { DialogState } from '@/features/manage-routes'
import { useDragSort } from '@/shared/ui'
import { LEADING, SHOWN, TRAILING, arrangeColumns, type ColumnLayout } from '../model/columns'
import { flattenGroups, groupRoutes, totalsOf, type GroupBy, type Sort, type SortKey } from '../model/table'
import { GROUP_HEIGHT, GroupFooterRow, GroupHeaderRow, HEAD_HEIGHT, ROW_HEIGHT, TotalRow, column } from './GroupRows'
import { HeaderCell } from './HeaderCell'
import { RouteRow } from './RouteRow'

const toggled = (set: Set<string>, key: string) => {
  const next = new Set(set)
  if (!next.delete(key)) next.add(key)
  return next
}

export function RoutesTable({ rows, groupBy, hidden, layout, onLayout, sort, onSort, selected, onSelect, showException, onDialog, resetScroll, shown, onToggleShown, onShowOnMap }: {
  /** Filtered and sorted. */
  rows: Route[]
  groupBy: GroupBy
  hidden: SortKey[]
  /** Order and widths of the columns. */
  layout: ColumnLayout
  onLayout: (layout: ColumnLayout) => void
  sort: Sort
  onSort: (sort: Sort) => void
  selected: Set<string>
  onSelect: (selected: Set<string>) => void
  showException: boolean
  onDialog: (dialog: DialogState) => void
  /** The list returns to the top when this changes. */
  resetScroll: string
  /** Colour per route that is on the map or the timeline; adds the eye column when given. */
  shown?: Record<string, string>
  onToggleShown: (id: string) => void
  onShowOnMap: (id: string) => void
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const groups = useMemo(() => groupRoutes(rows, groupBy), [rows, groupBy])
  const items = useMemo(() => flattenGroups(groups, collapsed, groupBy !== 'none'), [groups, collapsed, groupBy])
  const scroller = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroller.current,
    // Exact, not an estimate: every row is drawn at this height.
    estimateSize: (i) => (items[i].kind === 'row' ? ROW_HEIGHT : GROUP_HEIGHT),
    getItemKey: (i) => items[i].key,
    overscan: 12,
  })
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [resetScroll])

  const all = arrangeColumns(layout)
  const columns = all.filter((c) => !hidden.includes(c.key))
  const sortable = useDragSort(all.map((c) => c.key), (order) => onLayout({ ...layout, order }))
  const eye = shown ? SHOWN : 0
  const tableWidth = [...LEADING, eye, TRAILING, ...columns.map((c) => c.width)].reduce((a, b) => a + b, 0)
  const leading = LEADING.reduce((a, b) => a + b, eye)
  const totals = useMemo(() => totalsOf(rows), [rows])

  // Only the rows on screen are rendered. A group that has any of them also gets its header and
  // footer, so that the browser itself can keep those in place while scrolling.
  const visible = virtual.getVirtualItems()
  const first = visible[0]?.index ?? 0
  const last = visible[visible.length - 1]?.index ?? -1
  const sizes = virtual.measurementsCache
  const offset = (i: number) => sizes[i]?.start ?? virtual.getTotalSize()
  const spacer = (height: number) => (height > 0 ? <div aria-hidden style={{ height }} /> : null)

  const starts = groupBy === 'none' ? [] : items.flatMap((item, i) => (item.kind === 'group' ? [i] : []))
  const blocks = starts
    .map((start, n) => ({ start, end: starts[n + 1] ?? items.length }))
    .filter((block) => block.end > first && block.start <= last)

  const row = (index: number) => {
    const item = items[index]
    if (item.kind !== 'row') return null
    return (
      <RouteRow
        key={item.key}
        route={item.route}
        number={item.number}
        index={index}
        columns={columns}
        selected={selected.has(item.route.id)}
        showException={showException}
        onToggle={() => onSelect(toggled(selected, item.route.id))}
        onDialog={onDialog}
        shown={shown ? (shown[item.route.id] ?? null) : undefined}
        onToggleShown={() => onToggleShown(item.route.id)}
        onShowOnMap={onShowOnMap}
      />
    )
  }
  /** Items from..to (not including), with only the visible ones rendered. */
  const renderRows = (from: number, to: number) => {
    const a = Math.max(from, first)
    const b = Math.min(to, last + 1)
    if (a >= b) return spacer(offset(to) - offset(from))
    return (
      <>
        {spacer(offset(a) - offset(from))}
        {Array.from({ length: b - a }, (_, i) => row(a + i))}
        {spacer(offset(to) - offset(b))}
      </>
    )
  }
  const renderGroup = ({ start, end }: { start: number; end: number }) => {
    const header = items[start]
    if (header.kind !== 'group') return null
    return (
      <div role="rowgroup" key={header.key}>
        <GroupHeaderRow
          group={header.group}
          totals={header.totals}
          collapsed={header.collapsed}
          onToggle={() => {
            // A pinned header belongs to a group that starts above the screen: return there first.
            const box = scroller.current!
            if (box.scrollTop > offset(start)) box.scrollTop = offset(start)
            setCollapsed(toggled(collapsed, header.group.key))
          }}
        />
        {/* Rows and sub-total have their own box, so the pinned sub-total never covers the header. */}
        {!header.collapsed && (
          <div>
            {renderRows(start + 1, end - 1)}
            <GroupFooterRow group={header.group} totals={header.totals} leading={leading} columns={columns} trailing={TRAILING} />
          </div>
        )}
      </div>
    )
  }

  return (
    // `relative` is required: it keeps absolutely positioned content (the sr-only row labels)
    // inside this box. Without it they stretch the whole page as rows are rendered.
    <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto [overflow-anchor:none]">
      <div role="table" aria-label="Routes" aria-rowcount={items.length + 1} className="whitespace-nowrap" style={{ minWidth: tableWidth }}>
        <div role="row" style={{ height: HEAD_HEIGHT }} className="sticky top-0 z-30 flex items-center bg-slate-50 font-semibold text-slate-900 shadow-[0_1px_0] shadow-slate-200">
          <div role="columnheader" style={column(LEADING[0])} className="px-3 text-center">#</div>
          <div role="columnheader" style={column(LEADING[1])} className="px-2">
            <input
              type="checkbox"
              aria-label="Select all"
              className="size-4 accent-brand-800"
              checked={rows.length > 0 && rows.every((r) => selected.has(r.id))}
              onChange={(e) => onSelect(new Set(e.target.checked ? rows.map((r) => r.id) : []))}
            />
          </div>
          <div role="columnheader" style={column(LEADING[2])} className="px-2"><Lock className="size-4" aria-label="Locked" /></div>
          {shown && <div role="columnheader" style={column(SHOWN)} className="px-2"><Eye className="size-4" aria-label="On map" /></div>}
          <div role="columnheader" style={column(LEADING[3])} className="px-2">Actions</div>
          {columns.map((c) => (
            <HeaderCell
              key={c.key}
              column={c}
              sort={sort}
              onSort={onSort}
              drag={sortable.item(c.key)}
              keys={sortable.keys(c.key, 'horizontal')}
              onWidth={(width) => onLayout({ ...layout, widths: { ...layout.widths, [c.key]: width } })}
            />
          ))}
          <div role="columnheader" style={column(TRAILING)} className="px-2">Dispatched</div>
        </div>
        {groupBy === 'none' ? (
          renderRows(0, items.length)
        ) : blocks.length > 0 && (
          <>
            {spacer(offset(blocks[0].start) - offset(0))}
            {blocks.map(renderGroup)}
            {spacer(virtual.getTotalSize() - offset(blocks[blocks.length - 1].end))}
          </>
        )}
        {rows.length > 0 && <TotalRow routes={rows.length} totals={totals} leading={leading} columns={columns} trailing={TRAILING} />}
      </div>
      {rows.length === 0 && <p className="py-16 text-center text-slate-400">No routes match these conditions.</p>}
    </div>
  )
}
