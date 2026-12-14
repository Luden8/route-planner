import { useState } from 'react'
import { ContactDrawer, type NewOrder, type Order } from '@/entities/route'
import { Field, inputClass } from '@/shared/ui'

/** A new order, or the changes of one. Nothing is kept until Save. */
export function OrderDrawer({ order, day, onSave, onClose }: {
  order: Order | null
  /** The day a new order starts with. */
  day: string
  /** Resolves to whether it was saved. */
  onSave: (order: NewOrder) => Promise<boolean>
  onClose: () => void
}) {
  const [scheduledFor, setScheduledFor] = useState(order ? order.scheduledFor : day)
  return (
    <ContactDrawer
      contact={order?.contact ?? null}
      title={order ? 'Edit Order' : 'Create Order'}
      extra={
        <Field label="Scheduled For">
          <input type="date" className={inputClass} value={scheduledFor} onChange={(e) => setScheduledFor(e.target.value)} />
        </Field>
      }
      onClose={onClose}
      onSave={(contact) => onSave({ contact, scheduledFor })}
    />
  )
}
