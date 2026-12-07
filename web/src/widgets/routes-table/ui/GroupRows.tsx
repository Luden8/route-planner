// The table is built from divs: inside <table> one group's sticky row cannot push another one out.
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { CSSProperties } from 'react'
import { formatDuration } from '@/shared/lib'
import type { Column } from '../model/columns'
import type { Group, GroupTotals, SortKey } from '../model/table'

export const HEAD_HEIGHT = 40
export const ROW_HEIGHT = 44
export const GROUP_HEIGHT = 36

/** A column of the given width that, unless fixed, takes its share of any extra space. */
export const column = (width: number, fixed = false): CSSProperties => ({ flex: `${fixed ? 0 : width} 0 ${width}px`, minWidth: 0 })

/** Stays under the column titles until the end of its group pushes it away. */
export function GroupHeaderRow({ group, totals, collapsed, onToggle }: {
  group: Group
  totals: GroupTotals
  collapsed: boolean
  onToggle: () => void
}) {
  return (
    <div
      role="row"
      data-group-header={group.key}
      style={{ height: GROUP_HEIGHT, top: HEAD_HEIGHT }}
      className="sticky z-20 flex items-center border-b border-slate-200 bg-slate-100 px-2"
    >
      {/* Full width, so that the button has room to stick to the left edge when scrolled sideways. */}
      <div role="cell" className="w-full">
        <button type="button" aria-expanded={!collapsed} onClick={onToggle} className="sticky left-12 inline-flex items-center gap-3">
          {collapsed ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
          <span className="font-semibold">{group.label}</span>
          <span className="rounded-full bg-white px-2 text-xs ring-1 ring-slate-200">
            {group.routes.length} Routes · {totals.stops} Destinations
          </span>
        </button>
      </div>
    </div>
  )
}

/** Stays at the bottom edge while the rows of its group continue below it. */
export function GroupFooterRow({ group, totals, leading, columns, trailing }: {
  group: Group
  totals: GroupTotals
  /** Width of the cells before the data columns. */
  leading: number
  columns: Column[]
  trailing: number
}) {
  const value = totalCells(group.routes.length, totals)
  return (
    <div
      role="row"
      data-group-footer={group.key}
      // Above the Total row, which holds the very bottom.
      style={{ height: GROUP_HEIGHT, bottom: GROUP_HEIGHT }}
      className="sticky z-10 flex items-center border-y border-slate-200 bg-slate-50 font-semibold"
    >
      <div role="cell" style={column(leading)} className="sticky left-0 z-10 truncate self-stretch bg-inherit px-3 content-center">Sub-total · {group.label}</div>
      {columns.map((c) => (
        <div role="cell" key={c.key} style={column(c.width, c.fixed)} className="truncate px-2">{value[c.key]}</div>
      ))}
      <div role="cell" style={column(trailing)} className="truncate px-2">{totals.dispatched} sent</div>
    </div>
  )
}

function totalCells(routes: number, totals: GroupTotals): Partial<Record<SortKey, string | number>> {
  return {
    name: `${routes} routes`,
    progress: `${totals.progress}% avg`,
    destinations: totals.stops,
    distance: `${Math.round(totals.distanceKm).toLocaleString('en-US')} km`,
    duration: formatDuration(totals.durationMin),
    failed: totals.failed,
    skipped: totals.skipped,
    late: totals.late,
  }
}

/** Sums of everything listed, always at the bottom edge. */
export function TotalRow({ routes, totals, leading, columns, trailing }: {
  routes: number
  totals: GroupTotals
  leading: number
  columns: Column[]
  trailing: number
}) {
  const value = totalCells(routes, totals)
  return (
    <div role="row" data-total style={{ height: GROUP_HEIGHT }} className="sticky bottom-0 z-20 flex items-center border-t border-slate-300 bg-slate-100 font-semibold text-slate-900">
      <div role="cell" style={column(leading)} className="sticky left-0 z-10 truncate self-stretch bg-inherit px-3 content-center">Total</div>
      {columns.map((c) => (
        <div role="cell" key={c.key} style={column(c.width, c.fixed)} className="truncate px-2">{value[c.key]}</div>
      ))}
      <div role="cell" style={column(trailing)} className="truncate px-2">{totals.dispatched} sent</div>
    </div>
  )
}
