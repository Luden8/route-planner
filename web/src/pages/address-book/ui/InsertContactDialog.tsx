import { useEffect, useState } from 'react'
import { InsertionOptions, api, stopOf, useStore, type Contact, type Insertion } from '@/entities/route'
import { formatDate } from '@/shared/lib'
import { Field, Modal, inputClass } from '@/shared/ui'

/** Offers the routes of a day that would take the client most cheaply. */
export function InsertContactDialog({ contact, onClose }: { contact: Contact; onClose: () => void }) {
  const store = useStore()
  const [date, setDate] = useState(store.today)
  const [answer, setAnswer] = useState<{ date: string; options: Insertion[] } | null>(null)
  const [chosen, setChosen] = useState(0)
  const [error, setError] = useState<string | null>(null)
  // An answer about another day does not count.
  const found = answer?.date === date ? answer.options : null

  useEffect(() => {
    if (!date) return
    let current = true
    setError(null)
    setChosen(0)
    api.insertions(date, contact.lat, contact.lng).then(
      (options) => current && setAnswer({ date, options }),
      (e: Error) => current && setError(e.message),
    )
    return () => {
      current = false
    }
  }, [date, contact])

  return (
    <Modal
      title="Insert into Best Route"
      submitLabel="Insert"
      submitDisabled={!found?.length}
      onClose={onClose}
      onSubmit={() => {
        const best = found?.[chosen]
        if (!best) return
        void store.addStop(best.routeId, { ...stopOf(contact), after: best.after })
        onClose()
      }}
    >
      <p className="text-slate-900">{contact.alias}</p>
      <Field label="Scheduled For"><input type="date" required className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {date && !found && !error && <p className="text-slate-400">Looking at the routes of {formatDate(date)}…</p>}
      {found?.length === 0 && <p>No unlocked route on {formatDate(date)} can take it.</p>}
      {!!found?.length && <InsertionOptions legend={`Cheapest routes of ${formatDate(date)}`} options={found} routes={store.routes} chosen={chosen} onChoose={setChosen} />}
    </Modal>
  )
}
