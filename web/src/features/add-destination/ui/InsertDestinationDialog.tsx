import { useState } from 'react'
import { useStore } from '@/entities/route'
import { Field, Modal, inputClass } from '@/shared/ui'

export function InsertDestinationDialog({ routeId, point, index, onClose, onAdded }: {
  routeId: string
  point: { lat: number; lng: number }
  /** Number suggested in the name. */
  index: number
  onClose: () => void
  onAdded: (stopId: number) => void
}) {
  const store = useStore()
  const [alias, setAlias] = useState(`Destination ${index}`)
  const [address, setAddress] = useState('')
  const coords = `${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}`
  const insert = () => {
    onClose()
    const stop = { alias: alias.trim() || `Destination ${index}`, address: address.trim() || coords, lat: point.lat, lng: point.lng }
    void store.addStop(routeId, stop).then((id) => id !== null && onAdded(id))
  }
  return (
    <Modal title="Insert Destination" submitLabel="Insert" onClose={onClose} onSubmit={insert}>
      <Field label="Alias"><input autoFocus maxLength={200} className={inputClass} value={alias} onChange={(e) => setAlias(e.target.value)} /></Field>
      <Field label="Address"><input maxLength={200} className={inputClass} placeholder={coords} value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
      <Field label="Lat & Lng"><input readOnly className={inputClass} value={coords} /></Field>
    </Modal>
  )
}
