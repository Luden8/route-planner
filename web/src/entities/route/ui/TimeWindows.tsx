import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { dayOf, fromTimeInput, toTimeInput } from '@/shared/lib'
import { Button, inputClass } from '@/shared/ui'
import { windowsBlocker } from '../model/rules'
import { MAX_WINDOWS, MAX_WINDOW_DAYS, type TimeWindow } from '../model/types'

const DAY = 24 * 60
const LAST_MINUTE = DAY - 1
const DAYS = Array.from({ length: MAX_WINDOW_DAYS }, (_, day) => day)

/** An hour after the last window, or a working day when there is none. */
function suggestion(windows: TimeWindow[]): TimeWindow {
  const last = windows[windows.length - 1]
  if (!last) return { from: 9 * 60, to: 17 * 60 }
  // On the day the last window ends, or the next one when that day has no hour left.
  const day = dayOf(last.to)
  const room = day * DAY + LAST_MINUTE
  const from = last.to + 60 < room ? last.to + 60 : Math.min(room + 1, MAX_WINDOW_DAYS * DAY - 61)
  return { from, to: Math.min(from + 60, MAX_WINDOW_DAYS * DAY - 1) }
}

/**
 * Edited as a draft: half-typed times must not reach the route. `live` is for a form that is
 * a draft itself: every change is given at once, and the form checks it.
 */
export function TimeWindows({ value, onSave, live }: { value: TimeWindow[]; onSave: (windows: TimeWindow[]) => void; live?: boolean }) {
  const [own, setOwn] = useState(value)
  const draft = live ? value : own
  const setDraft = live ? onSave : setOwn
  const dirty = !live && JSON.stringify(draft) !== JSON.stringify(value)
  const blocker = windowsBlocker(draft)
  // The time of day and the day are edited apart and kept together as minutes from the route date.
  const put = (index: number, side: keyof TimeWindow, minutes: number) =>
    setDraft(draft.map((w, i) => (i === index ? { ...w, [side]: minutes } : w)))
  const change = (index: number, side: keyof TimeWindow, text: string) =>
    text && put(index, side, dayOf(draft[index][side]) * DAY + fromTimeInput(text))
  const changeDay = (index: number, side: keyof TimeWindow, day: number) =>
    put(index, side, day * DAY + (draft[index][side] % DAY))

  return (
    <>
      {draft.length === 0 && <p className="text-slate-500">Any time.</p>}
      {draft.map((w, i) => (
        <div key={i} className="flex items-center gap-2">
          {(['from', 'to'] as const).map((side) => (
            <span key={side} className="flex items-center gap-1">
              <select
                aria-label={`Day of window ${i + 1} ${side === 'from' ? 'start' : 'end'}`}
                className={inputClass}
                value={dayOf(w[side])}
                onChange={(e) => changeDay(i, side, Number(e.target.value))}
              >
                {DAYS.map((day) => <option key={day} value={day}>Day {day}</option>)}
              </select>
              <input type="time" aria-label={`Window ${i + 1} ${side}`} className={inputClass} value={toTimeInput(w[side] % DAY)} onChange={(e) => change(i, side, e.target.value)} />
            </span>
          ))}
          <button type="button" aria-label={`Remove window ${i + 1}`} onClick={() => setDraft(draft.filter((_, k) => k !== i))} className="rounded p-1 hover:bg-slate-100">
            <Trash2 className="size-4" />
          </button>
        </div>
      ))}
      {blocker && <p role="alert" className="text-xs text-red-700">{blocker}</p>}
      <div className="flex gap-2">
        {draft.length < MAX_WINDOWS && (
          <Button onClick={() => setDraft([...draft, suggestion(draft)])}><Plus className="size-4" />Add time window</Button>
        )}
        {dirty && (
          <Button variant="primary" className="ml-auto" disabled={!!blocker} onClick={() => onSave(draft)}>Save windows</Button>
        )}
      </div>
    </>
  )
}
