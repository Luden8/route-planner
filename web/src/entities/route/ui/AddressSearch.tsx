import { Search } from 'lucide-react'
import { useState } from 'react'
import { Button, Field, inputClass } from '@/shared/ui'
import { api } from '../api/routeApi'
import type { Place } from '../model/types'

/** Finds the point of an address. Enter or Find searches; a result is then picked. */
export function AddressSearch({ onPick }: { onPick: (place: Place) => void }) {
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Place[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const ready = query.trim().length >= 3 && !busy

  const search = () => {
    if (!ready) return
    setBusy(true)
    setError(null)
    api.geocode(query.trim()).then(
      (places) => {
        setFound(places)
        setBusy(false)
      },
      (e: Error) => {
        setError(e.message)
        setFound(null)
        setBusy(false)
      },
    )
  }

  return (
    <div className="space-y-1">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Field label="Search address">
            <input
              autoFocus
              maxLength={300}
              className={inputClass}
              placeholder="901 Bagby St, Houston"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              // The dialog around would take Enter for its own button.
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), search())}
            />
          </Field>
        </div>
        <Button disabled={!ready} onClick={search}><Search className="size-4" />Find</Button>
      </div>
      {error && <p role="alert" className="text-red-700">{error}.</p>}
      {found?.length === 0 && <p className="text-slate-500">Nothing found. Check the spelling, or give the coordinates.</p>}
      {!!found?.length && (
        <ul aria-label="Found addresses" className="max-h-40 overflow-auto rounded-md border border-slate-200">
          {found.map((place) => (
            <li key={place.label}>
              <button
                type="button"
                className="flex w-full justify-between gap-2 px-3 py-1.5 text-left hover:bg-slate-100"
                onClick={() => {
                  setFound(null)
                  onPick(place)
                }}
              >
                <span>{place.label}</span>
                {!place.exact && <span className="shrink-0 text-xs text-amber-700">approximate</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
