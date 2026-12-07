import type { HTMLAttributes } from 'react'
import { MAX_WIDTH, MIN_WIDTH, type Column } from '../model/columns'
import type { Sort } from '../model/table'
import { column as style } from './GroupRows'

const clamp = (width: number) => Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)))

/** A column title: click sorts, dragging it moves the column, dragging its edge resizes it. */
export function HeaderCell({ column: c, sort, onSort, drag, keys, onWidth }: {
  column: Column
  sort: Sort
  onSort: (sort: Sort) => void
  drag: HTMLAttributes<HTMLDivElement>
  keys: HTMLAttributes<HTMLButtonElement>
  onWidth: (width: number) => void
}) {
  const sorted = sort.key === c.key
  const resize = (e: React.MouseEvent) => {
    // Keeps the browser from taking this for a drag of the column.
    e.preventDefault()
    const start = e.clientX
    const width = e.currentTarget.parentElement!.getBoundingClientRect().width
    const move = (event: MouseEvent) => onWidth(clamp(width + event.clientX - start))
    const up = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }
  return (
    <div
      role="columnheader"
      aria-label={c.label}
      {...drag}
      style={style(c.width, c.fixed)}
      className="relative flex items-center self-stretch px-2 data-[over]:bg-brand-50"
      aria-sort={sorted ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
    >
      <button type="button" {...keys} className="min-w-0 truncate text-left font-semibold hover:text-brand-600" onClick={() => onSort({ key: c.key, dir: sorted && sort.dir === 1 ? -1 : 1 })}>
        {c.label}
        {sorted && <span className="ml-1">{sort.dir === 1 ? '↑' : '↓'}</span>}
      </button>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${c.label}`}
        aria-valuenow={c.width}
        tabIndex={0}
        onMouseDown={resize}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowLeft' ? -10 : e.key === 'ArrowRight' ? 10 : 0
          if (!step) return
          e.preventDefault()
          onWidth(clamp(e.currentTarget.parentElement!.getBoundingClientRect().width + step))
        }}
        className={"absolute inset-y-2 right-0 w-1.5 cursor-col-resize border-r border-slate-300 hover:border-r-2 hover:border-brand-600 focus:border-r-2 focus:border-brand-600 focus:outline-none"}
      />
    </div>
  )
}
