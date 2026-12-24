import { useVirtualizer } from '@tanstack/react-virtual'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useRef } from 'react'
import { ENTITY_COLUMNS, type Category, type Column, type Row, type Tone } from '@/entities/route'
import { routeHref } from '@/shared/lib'
import { cx } from '@/shared/ui'

const ROW = 40
const FIGURE = 140
export const TONES: Record<Tone, string> = { good: 'bg-green-100 text-green-800', warn: 'bg-amber-100 text-amber-800', bad: 'bg-red-100 text-red-800' }

/** The width of the columns that name the row. */
const entityWidth = (category: Category) => (category === 'routes' ? [200, 110, 120, 120, 120] : [160, 200])
const cell = (width: number) => ({ flex: `0 0 ${width}px`, minWidth: 0 })

export interface Sort {
  key: string
  descending: boolean
}

/** The rows of the insights, a section of columns after the columns that name them; ordered by clicking a name. */
export function InsightsTable({ category, sections, rows, sort, onSort, onDrill }: {
  category: Category
  sections: { title: string; rows: Column[] }[]
  rows: Row[]
  sort: Sort | null
  onSort: (key: string) => void
  onDrill: (row: Row) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: () => ROW, overscan: 12 })
  const widths = entityWidth(category)
  const entities = ENTITY_COLUMNS[category]
  const columns = sections.flatMap((s) => s.rows)
  const width = widths.reduce((n, w) => n + w, 0) + columns.length * FIGURE
  return (
    <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200 bg-white">
      <div role="table" aria-label="Insights" aria-rowcount={rows.length + 1} className="whitespace-nowrap" style={{ minWidth: width }}>
        <div className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0] shadow-slate-200">
          <div className="flex h-7 items-center text-xs font-semibold text-slate-500">
            <div style={cell(widths.reduce((n, w) => n + w, 0))} />
            {sections.map((s) => (
              <div key={s.title} style={cell(s.rows.length * FIGURE)} className="truncate border-l border-slate-200 px-2">{s.title}</div>
            ))}
          </div>
          <div role="row" className="flex h-12 items-center font-semibold text-slate-900">
            {entities.map((name, i) => <div role="columnheader" key={name} style={cell(widths[i])} className="px-2">{name}</div>)}
            {columns.map((c) => {
              const sorted = sort?.key === c.key
              return (
                <div role="columnheader" key={c.key} style={cell(FIGURE)} aria-sort={sorted ? (sort.descending ? 'descending' : 'ascending') : 'none'} title={c.hint} className="px-1">
                  <button type="button" onClick={() => onSort(c.key)} className="flex w-full items-center gap-1 rounded px-1 py-0.5 text-left leading-tight hover:bg-slate-200">
                    <span className="line-clamp-2 whitespace-normal">{c.label}</span>
                    {sorted && (sort.descending ? <ArrowDown className="size-3.5 shrink-0" /> : <ArrowUp className="size-3.5 shrink-0" />)}
                  </button>
                </div>
              )
            })}
          </div>
        </div>
        <div role="rowgroup" className="relative" style={{ height: virtual.getTotalSize() }}>
          {virtual.getVirtualItems().map((item) => {
            const row = rows[item.index]
            return (
              <div role="row" key={row.key} aria-rowindex={item.index + 2} className="absolute inset-x-0 flex items-center border-b border-slate-100 hover:bg-slate-50" style={{ top: item.start, height: ROW }}>
                {row.cells.map((text, i) => (
                  <div role="cell" key={i} style={cell(widths[i])} className="truncate px-2" title={text}>
                    {i === 0 && category === 'routes' ? (
                      <a href={routeHref(row.routes[0].id)} className="font-medium text-brand-800 hover:underline">{text}</a>
                    ) : i === 0 ? (
                      <button type="button" aria-label={`Routes of ${row.cells.join(' ')}`} onClick={() => onDrill(row)} className="max-w-full truncate font-medium text-brand-800 hover:underline">{text}</button>
                    ) : (
                      text
                    )}
                  </div>
                ))}
                {columns.map((c) => {
                  const value = c.value(row.figures)
                  return (
                    <div role="cell" key={c.key} style={cell(FIGURE)} className="px-2 tabular-nums">
                      {value === null ? (
                        <span className="text-slate-400">–</span>
                      ) : (
                        <span className={cx('rounded px-1.5 py-0.5', c.tone && TONES[c.tone(value)])}>{c.format(value)}</span>
                      )}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
