import { useMemo, useState } from 'react'
import { outline, type Geofence } from '@/entities/route'
import { MapView, type MapArea, type MapDot } from '@/shared/map'
import { Button, Field, Modal, inputClass } from '@/shared/ui'
import { useDrawing } from '../model/useDrawing'
import { DrawToolbar } from './DrawToolbar'

const KINDS = { polygon: 'Polygon', rectangle: 'Rectangle', circle: 'Circle' }

/** The summary of the area of a client; with a button to draw it on the map. */
export function GeofenceEditor({ value, at, onChange }: {
  value: Geofence | undefined
  /** Where the client is, to start the map at. */
  at: { lat: number; lng: number } | null
  onChange: (value: Geofence | undefined) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="space-y-2">
      {value ? (
        <p>
          <span className="font-medium text-slate-900">{value.name}</span> · {KINDS[value.shape.type]}
          {value.shape.type === 'circle' && `, ${Math.round(value.shape.radius ?? 0)} m`} · minimum visit {value.minVisitSeconds} s
        </p>
      ) : (
        <p className="text-slate-500">No geofence of its own: the circle of the team around the address is used.</p>
      )}
      <div className="flex gap-2">
        <Button disabled={!at} onClick={() => setOpen(true)}>{value ? 'Edit Custom Geofence' : 'Set Custom Geofence'}</Button>
        {value && <Button onClick={() => onChange(undefined)}>Delete Custom Geofence</Button>}
      </div>
      {open && at && <GeofenceDialog value={value} at={at} onSave={onChange} onClose={() => setOpen(false)} />}
    </div>
  )
}

function GeofenceDialog({ value, at, onSave, onClose }: {
  value: Geofence | undefined
  at: { lat: number; lng: number }
  onSave: (value: Geofence) => void
  onClose: () => void
}) {
  const [shape, setShape] = useState(value?.shape ?? null)
  const [name, setName] = useState(value?.name ?? '')
  const [seconds, setSeconds] = useState(value?.minVisitSeconds ?? 60)
  const drawing = useDrawing(setShape)
  const { draft, pick } = drawing
  const areas = useMemo<MapArea[]>(() => {
    if (draft) return draft.mode === 'polygon' && draft.points.length >= 3 ? [{ ring: draft.points, color: '#0f172a' }] : []
    return shape ? [{ ring: outline(shape), color: '#2563eb' }] : []
  }, [draft, shape])
  const dots = useMemo<MapDot[]>(() => [{ ...at, color: '#dc2626' }, ...(draft?.points ?? []).map((p) => ({ ...p, color: '#0f172a' }))], [at, draft])
  return (
    <Modal
      title="Custom Geofence"
      wide
      submitDisabled={!shape || !name.trim() || !!draft}
      onClose={onClose}
      onSubmit={() => {
        if (shape) onSave({ name: name.trim(), shape, minVisitSeconds: seconds })
        onClose()
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <DrawToolbar label="Draw a geofence" drawing={drawing} />
      </div>
      <section aria-label="Geofence map" className="relative h-72 overflow-hidden rounded-md border border-slate-200">
        <MapView tracks={[]} areas={areas} dots={dots} picking={!!draft} refit={`${at.lat},${at.lng},${shape ? 'shape' : ''}`} onPick={pick} />
      </section>
      {!shape && !draft && <p className="text-slate-500">Choose a shape and draw it on the map. The red dot is the address.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Geofence Name"><input maxLength={100} className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Minimum Visit Duration, s">
          <input type="number" min={0} max={3600} className={inputClass} value={seconds} onChange={(e) => setSeconds(Math.round(Math.min(3600, Math.max(0, Number(e.target.value) || 0))))} />
        </Field>
      </div>
    </Modal>
  )
}
