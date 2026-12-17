import { useState } from 'react'
import { MAX_MESSAGE_LENGTH, useStore, type Route } from '@/entities/route'
import { formatDate, formatTime, toISODate } from '@/shared/lib'
import { Field, Modal, inputClass } from '@/shared/ui'

/** The office tells the driver of a route something; it shows on their phone, and they cannot answer. */
export function MessageDriverDialog({ route, onClose }: { route: Route; onClose: () => void }) {
  const store = useStore()
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const history = [...(route.messages ?? [])].reverse()
  const blocker = route.recurrence ? 'A route template is not driven' : !route.driver ? 'Assign a user first' : null

  return (
    <Modal
      title="Message the Driver"
      submitLabel="Send"
      submitDisabled={!!blocker || !text.trim() || sending}
      onClose={onClose}
      onSubmit={() => {
        setSending(true)
        void store.sendMessage(route.id, text.trim()).then((sent) => {
          setSending(false)
          if (sent) setText('')
        })
      }}
    >
      <p className="text-slate-600">{route.driver ? <>To <b>{route.driver}</b>, on the phone of the driver. There is no answer.</> : 'Nobody is assigned to this route.'}</p>
      <Field label="Message">
        <textarea
          autoFocus
          rows={3}
          maxLength={MAX_MESSAGE_LENGTH}
          className={inputClass}
          disabled={!!blocker}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      {blocker && <p role="alert" className="text-red-700">{blocker}</p>}
      <section aria-label="Messages sent">
        <h3 className="mb-1 font-medium text-slate-900">Sent</h3>
        {history.length === 0 ? (
          <p className="text-slate-500">Nothing has been sent yet.</p>
        ) : (
          <ul className="max-h-48 divide-y divide-slate-100 overflow-auto">
            {history.map((m) => {
              const at = new Date(m.at)
              return (
                <li key={m.id} className="py-1.5">
                  <p className="text-slate-900">{m.text}</p>
                  <p className="text-xs text-slate-500">{formatDate(toISODate(at))}, {formatTime(at.getHours() * 60 + at.getMinutes())}{m.by && ` • ${m.by}`}</p>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </Modal>
  )
}
