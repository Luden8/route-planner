import { useEffect, useState } from 'react'
import { InsertionOptions, api, useStore, type Insertion } from '@/entities/route'
import { formatDate } from '@/shared/lib'
import { Field, Modal, inputClass } from '@/shared/ui'

/** Offers the routes of a day that would take a new address most cheaply. */
export function DynamicInsertDialog({ date, point, onClose, onAdded }: {
  date: string
  point: { lat: number; lng: number }
  onClose: () => void
  onAdded: (routeId: string, stopId: number) => void
}) {
  const store = useStore()
  const [alias, setAlias] = useState('New Destination')
  const [found, setFound] = useState<Insertion[] | null>(null)
  const [chosen, setChosen] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    api.insertions(date, point.lat, point.lng).then(
      (list) => current && setFound(list),
      (e: Error) => current && setError(e.message),
    )
    return () => {
      current = false
    }
  }, [date, point])

  const submit = () => {
    const best = found?.[chosen]
    if (!best) return
    const coords = `${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}`
    void store
      .addStop(best.routeId, { alias: alias.trim() || 'New Destination', address: coords, ...point, after: best.after })
      .then((id) => id !== null && onAdded(best.routeId, id))
    onClose()
  }

  return (
    <Modal title="Dynamic Insert" submitLabel="Insert" submitDisabled={!found?.length} onClose={onClose} onSubmit={submit}>
      <Field label="Alias"><input autoFocus maxLength={200} className={inputClass} value={alias} onChange={(e) => setAlias(e.target.value)} /></Field>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {!found && !error && <p className="text-slate-400">Looking at the routes of {formatDate(date)}…</p>}
      {found?.length === 0 && <p>No unlocked route on {formatDate(date)} can take it.</p>}
      {!!found?.length && <InsertionOptions legend={`Cheapest routes of ${formatDate(date)}`} options={found} routes={store.routes} chosen={chosen} onChoose={setChosen} />}
    </Modal>
  )
}
