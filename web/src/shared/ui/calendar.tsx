import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { addDays, fromISODate, toISODate } from '@/shared/lib'
import { cx } from './controls'

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

/** A month to pick a range in: the first click starts it, the second ends it. */
export function RangeCalendar({ value, onChange }: { value: { from: string; to: string }; onChange: (range: { from: string; to: string }) => void }) {
  const [month, setMonth] = useState(() => (value.from || toISODate(new Date())).slice(0, 7))
  const [anchor, setAnchor] = useState<string | null>(null)
  const first = `${month}-01`
  const shift = (by: number) => {
    const d = fromISODate(first)
    d.setMonth(d.getMonth() + by)
    setMonth(toISODate(d).slice(0, 7))
  }
  // Weeks start on Monday; six of them hold any month.
  const start = addDays(first, -((fromISODate(first).getDay() + 6) % 7))
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i))
  const pick = (day: string) => {
    if (anchor === null) {
      setAnchor(day)
      onChange({ from: day, to: day })
    } else {
      setAnchor(null)
      onChange(day < anchor ? { from: day, to: anchor } : { from: anchor, to: day })
    }
  }
  const arrow = 'rounded p-1 hover:bg-slate-100'
  return (
    <div role="group" aria-label="Calendar" className="w-60">
      <div className="flex items-center justify-between">
        <button type="button" aria-label="Previous month" onClick={() => shift(-1)} className={arrow}><ChevronLeft className="size-4" /></button>
        <b aria-live="polite">{fromISODate(first).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</b>
        <button type="button" aria-label="Next month" onClick={() => shift(1)} className={arrow}><ChevronRight className="size-4" /></button>
      </div>
      <div className="mt-1 grid grid-cols-7 text-center text-xs">
        {WEEKDAYS.map((d) => <span key={d} className="py-1 text-slate-500">{d}</span>)}
        {days.map((day) => {
          const inside = day >= value.from && day <= value.to
          const edge = day === value.from || day === value.to
          return (
            <button
              type="button"
              key={day}
              aria-label={day}
              aria-pressed={inside}
              onClick={() => pick(day)}
              className={cx('py-1', !inside && 'hover:bg-slate-100', inside && !edge && 'bg-brand-50', edge && 'bg-brand-800 text-white', !day.startsWith(month) && !edge && 'text-slate-300')}
            >
              {Number(day.slice(8))}
            </button>
          )
        })}
      </div>
    </div>
  )
}
