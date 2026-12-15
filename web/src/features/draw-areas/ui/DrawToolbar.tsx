import { Circle as CircleIcon, Hexagon, Square, Undo2 } from 'lucide-react'
import { Button, cx } from '@/shared/ui'
import type { DrawMode, useDrawing } from '../model/useDrawing'

const MODES: { mode: DrawMode; label: string; hint: string; icon: typeof Hexagon }[] = [
  { mode: 'polygon', label: 'Polygon', hint: 'Click the corners, then Finish.', icon: Hexagon },
  { mode: 'rectangle', label: 'Rectangle', hint: 'Click two opposite corners.', icon: Square },
  { mode: 'circle', label: 'Circle', hint: 'Click the centre, then a point of the edge.', icon: CircleIcon },
]

/** The tools for drawing an area, and what the drawing under way needs: Finish, Undo, Cancel. */
export function DrawToolbar({ label, drawing }: { label: string; drawing: ReturnType<typeof useDrawing> }) {
  const { draft, setDraft, finish } = drawing
  return (
    <>
      <div role="group" aria-label={label} className="flex rounded-md border border-slate-300 bg-white p-0.5">
        {MODES.map(({ mode, label: name, icon: Icon }) => (
          <button key={mode} type="button" aria-pressed={draft?.mode === mode} onClick={() => setDraft(draft?.mode === mode ? null : { mode, points: [] })} className={cx('inline-flex items-center gap-1.5 rounded px-3 py-1', draft?.mode === mode && 'bg-brand-800 text-white')}>
            <Icon className="size-4" />{name}
          </button>
        ))}
      </div>
      {draft && (
        <>
          <span role="status" className="text-slate-600">{MODES.find((m) => m.mode === draft.mode)!.hint}</span>
          {draft.mode === 'polygon' && (
            <>
              <Button variant="primary" disabled={draft.points.length < 3} onClick={() => finish({ type: 'polygon', points: draft.points })}>Finish</Button>
              <Button disabled={!draft.points.length} onClick={() => setDraft({ ...draft, points: draft.points.slice(0, -1) })}><Undo2 className="size-4" />Undo</Button>
            </>
          )}
          <Button onClick={() => setDraft(null)}>Cancel</Button>
        </>
      )}
    </>
  )
}
