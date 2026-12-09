import { useState } from 'react'
import { Field, inputClass } from '@/shared/ui'
import { matchesContact } from '../model/contacts'
import { useContacts } from '../model/useContacts'
import type { Contact } from '../model/types'

const SHOWN = 20

/** Finds a saved client by name, address, phone and the rest. Nothing is shown for an empty book. */
export function ContactPicker({ onPick }: { onPick: (contact: Contact) => void }) {
  const { contacts, error } = useContacts()
  const [query, setQuery] = useState('')
  const found = query.trim() ? (contacts ?? []).filter((c) => matchesContact(c, query)) : []
  if (error) return <p role="alert" className="text-red-700">{error}.</p>
  if (!contacts?.length) return null
  return (
    <div className="space-y-1">
      <Field label="From Address Book">
        <input
          className={inputClass}
          placeholder="Name, address or phone"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          // The dialog around would take Enter for its own button.
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
        />
      </Field>
      {query.trim() && !found.length && <p className="text-slate-500">No such contact.</p>}
      {!!found.length && (
        <ul aria-label="Contacts" className="max-h-40 overflow-auto rounded-md border border-slate-200">
          {found.slice(0, SHOWN).map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="block w-full px-3 py-1.5 text-left hover:bg-slate-100"
                onClick={() => {
                  setQuery('')
                  onPick(c)
                }}
              >
                {c.alias}
                <span className="block text-xs text-slate-500">{c.address}</span>
              </button>
            </li>
          ))}
          {found.length > SHOWN && <li className="px-3 py-1.5 text-xs text-slate-500">{found.length - SHOWN} more: type further.</li>}
        </ul>
      )}
    </div>
  )
}
