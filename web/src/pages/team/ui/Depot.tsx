import { useState } from 'react'
import { AddressSearch, useStore, type Depot as Point } from '@/entities/route'
import { parsePoint } from '@/shared/lib'
import { Button, Field, cx, inputClass } from '@/shared/ui'

/** Where new routes start: found by its address, or given by coordinates. */
export function Depot({ className }: { className: string }) {
  const store = useStore()
  const { depot } = store.directory
  const [changing, setChanging] = useState(false)
  const [coords, setCoords] = useState('')
  const point = parsePoint(coords)
  const choose = (chosen: Point) => {
    store.setDepot(chosen)
    setChanging(false)
    setCoords('')
  }
  return (
    <section aria-label="Start of new routes" className={cx(className, 'mb-4')}>
      <h2 className="mb-2 font-semibold text-slate-900">Start of new routes</h2>
      <div className="flex flex-wrap items-center gap-3">
        {depot ? (
          <p>
            {depot.address} <span className="text-slate-500">({depot.lat.toFixed(5)}, {depot.lng.toFixed(5)})</span>
          </p>
        ) : (
          <p className="text-amber-700">Not set: new routes start at a demonstration point in the centre of Houston.</p>
        )}
        <Button aria-expanded={changing} onClick={() => setChanging(!changing)}>{changing ? 'Cancel' : depot ? 'Change' : 'Set address'}</Button>
        {depot && <Button onClick={store.clearDepot}>Reset</Button>}
      </div>
      {changing && (
        <div className="mt-3 max-w-lg space-y-3">
          <AddressSearch onPick={(place) => choose({ address: place.label, lat: place.lat, lng: place.lng })} />
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (point) choose({ address: coords.trim(), ...point })
            }}
          >
            <div className="flex-1">
              <Field label="Or its coordinates"><input placeholder="29.7648, -95.3604" className={inputClass} value={coords} onChange={(e) => setCoords(e.target.value)} /></Field>
            </div>
            <Button type="submit" disabled={!point}>Use</Button>
          </form>
        </div>
      )}
      <p className="mt-2 text-slate-500">Routes already made keep their start.</p>
    </section>
  )
}
