import type { SortKey } from './table'

// Widths and row heights are fixed: with only the visible rows in the DOM, automatic sizing would jump.
export const COLUMNS: { key: SortKey; label: string; width: number }[] = [
  { key: 'name', label: 'Route Name', width: 228 },
  { key: 'driver', label: 'Assigned User', width: 134 },
  { key: 'vehicle', label: 'Assigned Vehicle', width: 144 },
  { key: 'status', label: 'Status', width: 110 },
  { key: 'progress', label: 'Progress', width: 134 },
  { key: 'start', label: 'Scheduled Start', width: 168 },
  { key: 'destinations', label: 'Destinations', width: 104 },
  { key: 'distance', label: 'Planned Distance', width: 140 },
  { key: 'duration', label: 'Planned Duration', width: 140 },
  { key: 'facility', label: 'Facility', width: 120 },
  { key: 'contract', label: 'Contract', width: 120 },
  { key: 'customer', label: 'Customer', width: 140 },
  { key: 'failed', label: 'Failed', width: 90 },
  { key: 'skipped', label: 'Skipped', width: 90 },
  { key: 'late', label: 'Late', width: 80 },
]
/** Off until chosen in Columns: they do not fit next to the others on a laptop screen. */
export const HIDDEN_BY_DEFAULT: SortKey[] = ['distance', 'duration', 'facility', 'contract', 'customer', 'failed', 'skipped', 'late']
/** #, checkbox, lock, actions; and the trailing Dispatched column. */
export const LEADING = [52, 36, 32, 108]
export const TRAILING = 120
/** The eye that puts a route on the map and the timeline. */
export const SHOWN = 32

export interface Column {
  key: SortKey
  label: string
  width: number
  /** Set by the user: it keeps this width and takes no share of the extra space. */
  fixed?: boolean
}

/** What the user changed about the columns. */
export interface ColumnLayout {
  order: SortKey[]
  widths: Partial<Record<SortKey, number>>
}
export const DEFAULT_LAYOUT: ColumnLayout = { order: COLUMNS.map((c) => c.key), widths: {} }
export const MIN_WIDTH = 60
export const MAX_WIDTH = 600

/** All columns in the chosen order and widths; a column the layout does not know keeps its place. */
export function arrangeColumns(layout: ColumnLayout): Column[] {
  const at = (key: SortKey) => (layout.order.includes(key) ? layout.order.indexOf(key) : DEFAULT_LAYOUT.order.indexOf(key))
  return [...COLUMNS]
    .sort((a, b) => at(a.key) - at(b.key))
    .map((c) => (layout.widths[c.key] ? { ...c, width: layout.widths[c.key]!, fixed: true } : c))
}
