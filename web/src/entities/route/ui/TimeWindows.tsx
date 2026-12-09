import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { fromTimeInput, toTimeInput } from '@/shared/lib'
import { Button, inputClass } from '@/shared/ui'
import { windowsBlocker } from '../model/rules'
import { MAX_WINDOWS, type TimeWindow } from '../model/types'

const LAST_MINUTE = 24 * 60 - 1

/** An hour after the last window, or a working day when there is none. */
function suggestion(windows: TimeWindow[]): TimeWindow {
  const last = windows[windows.length - 1]
  if (!last) return { from: 9 * 60, to: 17 * 60 }
  const from = Math.min(last.to + 60, LAST_MINUTE - 1)
  return { from, to: Math.min(from + 60, LAST_MINUTE) }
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
  const change = (index: number, side: keyof TimeWindow, text: string) =>
    text && setDraft(draft.map((w, i) => (i === index ? { ...w, [side]: fromTimeInput(text) } : w)))

  return (
    <>
      {draft.length === 0 && <p className="text-slate-500">Any time.</p>}
      {draft.map((w, i) => (
        <div key={i} className="flex items-center gap-2">
          {(['from', 'to'] as const).map((side) => (
            <input key={side} type="time" aria-label={`Window ${i + 1} ${side}`} className={inputClass} value={toTimeInput(w[side])} onChange={(e) => change(i, side, e.target.value)} />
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
