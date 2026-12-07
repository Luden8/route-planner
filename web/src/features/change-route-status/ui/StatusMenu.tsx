import { useState } from 'react'
import { ROUTE_STATUSES, STATUS_LABELS, Status, erasesVisits, isReported, useStore, type Route, type RouteStatus } from '@/entities/route'
import { Menu, Modal } from '@/shared/ui'

/** Status of a route; asks before a change that would erase visit marks. */
export function StatusMenu({ route }: { route: Route }) {
  const store = useStore()
  const [confirm, setConfirm] = useState<RouteStatus | null>(null)
  return (
    <>
      <Menu
        label={<Status status={route.status} />}
        items={ROUTE_STATUSES.map((s) => ({
          label: STATUS_LABELS[s],
          checked: s === route.status,
          onSelect: () => (erasesVisits(route, s) ? setConfirm(s) : store.setStatus(route.id, s)),
        }))}
      />
      {confirm && (
        <Modal
          title="Clear Visit Statuses"
          submitLabel="Change Status"
          onClose={() => setConfirm(null)}
          onSubmit={() => {
            store.setStatus(route.id, confirm)
            setConfirm(null)
          }}
        >
          <p>
            Changing to {STATUS_LABELS[confirm]} clears the visit status of {route.destinations.filter(isReported).length} destinations.
            This cannot be undone.
          </p>
        </Modal>
      )}
    </>
  )
}
