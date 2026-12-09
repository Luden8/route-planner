import { useState } from 'react'
import { AddressSearch, ContactPicker, stopOf, useStore, type Contact, type Route } from '@/entities/route'
import { parsePoint } from '@/shared/lib'
import { Field, Modal, inputClass } from '@/shared/ui'

/** A new destination by its address or coordinates, without a map to click. */
export function AddAddressDialog({ route, onClose }: { route: Route; onClose: () => void }) {
  const store = useStore()
  const [alias, setAlias] = useState(`Destination ${route.destinations.length}`)
  const [address, setAddress] = useState('')
  const [coords, setCoords] = useState('')
  const point = parsePoint(coords)
  /** The contact the fields were filled from. */
  const [contact, setContact] = useState<Contact | null>(null)
  return (
    <Modal
      title="Insert Address"
      submitLabel="Insert"
      submitDisabled={!point}
      onClose={onClose}
      onSubmit={() => {
        if (!point) return
        const typed = { alias: alias.trim() || 'Destination', address: address.trim() || coords.trim(), ...point }
        void store.addStop(route.id, contact ? { ...stopOf(contact), ...typed } : typed)
        onClose()
      }}
    >
      <p className="text-slate-500">{route.name}</p>
      <ContactPicker
        onPick={(picked) => {
          setContact(picked)
          setAlias(picked.alias)
          setAddress(picked.address)
          setCoords(`${picked.lat.toFixed(6)}, ${picked.lng.toFixed(6)}`)
        }}
      />
      <AddressSearch
        onPick={(place) => {
          // Another address is not the client's any more.
          setContact(null)
          setAddress(place.label)
          setCoords(`${place.lat.toFixed(6)}, ${place.lng.toFixed(6)}`)
        }}
      />
      <Field label="Alias"><input maxLength={200} className={inputClass} value={alias} onChange={(e) => setAlias(e.target.value)} /></Field>
      <Field label="Address"><input maxLength={200} className={inputClass} value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
      <Field label="Lat & Lng"><input placeholder="29.7648, -95.3604" className={inputClass} value={coords} onChange={(e) => setCoords(e.target.value)} /></Field>
    </Modal>
  )
}
