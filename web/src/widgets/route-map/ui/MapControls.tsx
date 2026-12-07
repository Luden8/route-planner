import { Maximize, Minus, Plus, Redo2, Settings, Undo2 } from 'lucide-react'
import type { ReactNode, RefObject } from 'react'
import type { MapHandle } from '@/shared/map'
import { TrackingMenu, type TrackingOptions } from './Tracking'

function MapButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="p-2 first:rounded-t-md last:rounded-b-md hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent">
      {children}
    </button>
  )
}

/** Buttons over the map and the hint shown while a point is being picked. */
export function MapControls({ map, picking, onCancelPick, onOpenSettings, history, tracking, onTracking }: {
  map: RefObject<MapHandle | null>
  picking: boolean
  onCancelPick: () => void
  onOpenSettings: () => void
  history: { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void }
  tracking: TrackingOptions
  onTracking: (value: TrackingOptions) => void
}) {
  return (
    <>
      <div className="absolute top-3 left-3 flex flex-col rounded-md bg-white shadow-md">
        <MapButton label="Fit route" onClick={() => map.current?.fit()}><Maximize className="size-5" /></MapButton>
        <MapButton label="Route settings" onClick={onOpenSettings}><Settings className="size-5" /></MapButton>
        <TrackingMenu value={tracking} onChange={onTracking} />
        <MapButton label="Undo reorder" disabled={!history.canUndo} onClick={history.undo}><Undo2 className="size-5" /></MapButton>
        <MapButton label="Redo reorder" disabled={!history.canRedo} onClick={history.redo}><Redo2 className="size-5" /></MapButton>
      </div>
      <div className="absolute right-3 bottom-8 flex flex-col rounded-md bg-white shadow-md">
        <MapButton label="Zoom in" onClick={() => map.current?.zoom(1)}><Plus className="size-5" /></MapButton>
        <MapButton label="Zoom out" onClick={() => map.current?.zoom(-1)}><Minus className="size-5" /></MapButton>
      </div>
      {picking && (
        <div className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-md bg-slate-900 px-4 py-2 text-white shadow-lg">
          Click the map to place the new destination
          <button type="button" className="underline" onClick={onCancelPick}>Cancel</button>
        </div>
      )}
    </>
  )
}
