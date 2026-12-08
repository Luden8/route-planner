import { useRef, useState } from 'react'
import { api, distanceKm, type Destination, type Place, type StopPatch } from '@/entities/route'
import { Row, inputClass } from '@/shared/ui'

/** Places closer than this are one place: a building often comes back more than once. */
const SAME_PLACE_KM = 0.1

type Said =
  | { kind: 'searching' }
  | { kind: 'moved'; to: string; from: { lat: number; lng: number } }
  | { kind: 'choose'; places: Place[] }
  | { kind: 'kept'; why: string }

/**
 * The address of a destination. A new one moves the point along: the driver goes where the
 * point is, whatever the text says. It moves by itself only when there is no doubt where to.
 */
export function AddressField({ destination: d, onChange }: { destination: Destination; onChange: (patch: StopPatch) => void }) {
  const [said, setSaid] = useState<Said | null>(null)
  /** Only the answer about what was typed last counts. */
  const asked = useRef(0)
  const reported = d.visitStatus !== 'pending'

  const move = (place: Place) => {
    onChange({ lat: place.lat, lng: place.lng })
    setSaid({ kind: 'moved', to: place.label, from: { lat: d.lat, lng: d.lng } })
  }

  const commit = (address: string) => {
    onChange({ address })
    const turn = ++asked.current
    if (reported) return setSaid({ kind: 'kept', why: 'A reported destination keeps its point.' })
    if (address.trim().length < 3) return setSaid(null)
    setSaid({ kind: 'searching' })
    api.geocode(address.trim().slice(0, 300)).then(
      (places) => {
        if (turn !== asked.current) return
        const [best, ...others] = places.filter((p) => p.exact)
        if (best && others.every((p) => distanceKm(best, p) < SAME_PLACE_KM)) move(best)
        else if (places.length) setSaid({ kind: 'choose', places })
        else setSaid({ kind: 'kept', why: 'Address not found: the point has not moved. Check it, or give Lat & Lng.' })
      },
      (e: Error) => turn === asked.current && setSaid({ kind: 'kept', why: `${e.message}: the point has not moved.` }),
    )
  }

  return (
    <>
      <Row label="Address">
        <input
          maxLength={500}
          // A new saved value starts a new draft.
          key={d.address}
          defaultValue={d.address}
          className={inputClass}
          onBlur={(e) => e.target.value !== d.address && commit(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </Row>
      {said && (
        <div role="status" aria-label="Point on the map" className="text-xs">
          {said.kind === 'searching' && <p className="text-slate-500">Looking for the address…</p>}
          {said.kind === 'moved' && (
            <p className="text-go-600">
              Point moved to {said.to}.{' '}
              <button
                type="button"
                className="underline"
                onClick={() => {
                  onChange(said.from)
                  setSaid({ kind: 'kept', why: 'The point is where it was.' })
                }}
              >
                Move back
              </button>
            </p>
          )}
          {said.kind === 'kept' && <p className="text-amber-700">{said.why}</p>}
          {said.kind === 'choose' && (
            <>
              <p className="text-amber-700">The point has not moved. Move it to:</p>
              <ul aria-label="Places to move to" className="max-h-32 overflow-auto rounded-md border border-slate-200">
                {said.places.map((place) => (
                  <li key={place.label}>
                    <button type="button" className="flex w-full justify-between gap-2 px-2 py-1 text-left hover:bg-slate-100" onClick={() => move(place)}>
                      <span>{place.label}</span>
                      {!place.exact && <span className="shrink-0 text-slate-400">approximate</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </>
  )
}
