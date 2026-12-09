import { X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { personOf, type Contact } from '@/entities/route'
import { MapView, type MapTrack } from '@/shared/map'
import { Button } from '@/shared/ui'

const COLOR = '#2563eb'
/** Every pin is an element of the page; more than this and the map gets slow. */
const SHOWN = 500

export function ContactsMap({ contacts, query, onEdit }: { contacts: Contact[]; query: string; onEdit: (contact: Contact) => void }) {
  const [picked, setPicked] = useState<number | null>(null)
  const tracks = useMemo<MapTrack[]>(
    () => [{
      key: 'contacts',
      color: COLOR,
      line: [],
      pins: contacts.slice(0, SHOWN).map((c) => ({ key: String(c.id), lat: c.lat, lng: c.lng, label: c.alias, text: c.alias.slice(0, 1).toUpperCase(), color: COLOR })),
    }],
    [contacts],
  )
  const card = contacts.find((c) => c.id === picked)
  return (
    <section aria-label="Contacts map" className="relative min-h-0 flex-1 overflow-hidden rounded-lg border border-slate-200">
      {/* A new search fits the map to what it found. */}
      <MapView tracks={tracks} refit={query || ' '} onPin={(key) => setPicked(Number(key))} />
      {contacts.length > SHOWN && <p className="absolute top-2 left-2 rounded bg-white px-2 py-1 shadow">The first {SHOWN} of {contacts.length}: search to narrow.</p>}
      {card && (
        <section aria-label={card.alias} className="absolute right-3 bottom-8 w-72 space-y-1 rounded-lg bg-white p-3 shadow-xl">
          <div className="flex items-start gap-2">
            <h2 className="mr-auto font-semibold text-slate-900">{card.alias}</h2>
            <button type="button" aria-label="Close card" onClick={() => setPicked(null)} className="rounded p-0.5 hover:bg-slate-100"><X className="size-4" /></button>
          </div>
          {[card.address, personOf(card), card.phone, card.email, card.group].map((text, i) => text && <p key={i} className="break-words">{text}</p>)}
          <Button onClick={() => onEdit(card)}>Edit</Button>
        </section>
      )}
    </section>
  )
}
