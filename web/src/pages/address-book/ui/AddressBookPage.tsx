import { ArrowLeft, Plus, Route as RouteIcon, Trash2, Upload } from 'lucide-react'
import { useMemo, useState } from 'react'
import { ContactDrawer, TerritoryFilter, contains, matchesContact, stopOf, useContacts, useStore, useTerritories, visitsOf, type Contact } from '@/entities/route'
import { GeofenceEditor } from '@/features/draw-areas'
import { ImportDialog } from '@/features/import-addresses'
import { InsertStopDialog, PlanDialog } from '@/features/plan-stops'
import { Button, Modal, cx, inputClass } from '@/shared/ui'
import { ContactsMap } from './ContactsMap'
import { ContactsTable } from './ContactsTable'

type Open =
  | { kind: 'edit'; contact: Contact | null }
  | { kind: 'remove'; contacts: Contact[] }
  | { kind: 'insert'; contact: Contact }
  | { kind: 'plan'; contacts: Contact[] }
  | { kind: 'upload' }

/** The saved clients: a list and a map of them, and routes made from them. */
export function AddressBookPage() {
  const { routes } = useStore()
  const book = useContacts()
  const places = useTerritories()
  const [territory, setTerritory] = useState(0)
  const [query, setQuery] = useState('')
  const [view, setView] = useState<'list' | 'map'>('list')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [open, setOpen] = useState<Open | null>(null)
  const visits = useMemo(() => visitsOf(routes), [routes])
  const area = places.territories?.find((t) => t.id === territory)
  const shown = useMemo(() => (book.contacts ?? []).filter((c) => (!area || contains(area.shape, c)) && matchesContact(c, query)), [book.contacts, area, query])
  // Only what is in view is acted on: a hidden tick must not remove anything.
  const chosen = shown.filter((c) => selected.has(c.id))
  const close = () => setOpen(null)
  const select = (ids: number[], on: boolean) =>
    setSelected((now) => {
      const next = new Set(now)
      for (const id of ids) on ? next.add(id) : next.delete(id)
      return next
    })

  return (
    <main className="flex h-screen flex-col gap-3 bg-slate-100 p-6 text-sm text-slate-700">
      <header className="flex flex-wrap items-center gap-3">
        <a href="#/routes" aria-label="Back to routes" className="rounded p-1.5 hover:bg-white"><ArrowLeft className="size-5" /></a>
        <h1 className="text-2xl font-semibold text-slate-900">Address Book</h1>
        {book.contacts && <span className="text-slate-500">{query.trim() || area ? `${shown.length} of ${book.contacts.length}` : shown.length} contacts</span>}
        <div className="ml-auto flex gap-2">
          <Button onClick={() => setOpen({ kind: 'upload' })}><Upload className="size-4" />Upload Addresses</Button>
          <Button variant="primary" onClick={() => setOpen({ kind: 'edit', contact: null })}><Plus className="size-4" />Add Address</Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="w-72">
          <input aria-label="Search contacts" placeholder="Name, address, phone, group…" className={inputClass} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <TerritoryFilter territories={places.territories ?? []} value={area ? territory : 0} onChange={setTerritory} />
        <div className="flex rounded-md border border-slate-300 bg-white p-0.5">
          {(['list', 'map'] as const).map((key) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)} className={cx('rounded px-3 py-1', view === key && 'bg-brand-800 text-white')}>
              {key === 'list' ? 'List' : 'Map'}
            </button>
          ))}
        </div>
        {view === 'list' && chosen.length > 0 && (
          <>
            <Button onClick={() => setOpen({ kind: 'plan', contacts: chosen })}><RouteIcon className="size-4" />Plan Route with Selected ({chosen.length})</Button>
            <Button onClick={() => setOpen({ kind: 'remove', contacts: chosen })}><Trash2 className="size-4" />Remove Selected ({chosen.length})</Button>
          </>
        )}
      </div>

      {book.error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">{book.error}</p>}
      {!book.contacts && !book.error && <p className="text-slate-400">Loading…</p>}
      {book.contacts?.length === 0 && <p>The address book is empty. Add an address, or upload a file of them.</p>}
      {!!book.contacts?.length && !shown.length && <p>No contact matches the search.</p>}
      {!!shown.length && view === 'list' && (
        <ContactsTable
          contacts={shown}
          visits={visits}
          selected={selected}
          onSelect={select}
          onEdit={(contact) => setOpen({ kind: 'edit', contact })}
          onInsert={(contact) => setOpen({ kind: 'insert', contact })}
          onRemove={(contact) => setOpen({ kind: 'remove', contacts: [contact] })}
        />
      )}
      {!!shown.length && view === 'map' && <ContactsMap contacts={shown} query={query} onEdit={(contact) => setOpen({ kind: 'edit', contact })} />}

      {open?.kind === 'edit' && (
        <ContactDrawer contact={open.contact} geofence={(props) => <GeofenceEditor {...props} />} onClose={close} onSave={(c) => (open.contact ? book.edit(open.contact.id, c) : book.add([c]))} />
      )}
      {open?.kind === 'upload' && <ImportDialog book={book.add} onClose={close} />}
      {open?.kind === 'plan' && <PlanDialog stops={open.contacts.map(stopOf)} name="Route from Address Book" onClose={close} />}
      {open?.kind === 'insert' && <InsertStopDialog stop={stopOf(open.contact)} onClose={close} />}
      {open?.kind === 'remove' && (
        <Modal
          title="Remove Contacts"
          submitLabel="Remove"
          onClose={close}
          onSubmit={() => {
            void book.remove(open.contacts.map((c) => c.id))
            close()
          }}
        >
          <p>Remove {open.contacts.length === 1 ? `“${open.contacts[0].alias}”` : `${open.contacts.length} contacts`} from the address book? Routes keep their destinations.</p>
        </Modal>
      )}
    </main>
  )
}
