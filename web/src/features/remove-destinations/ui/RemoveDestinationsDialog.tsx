import { useStore } from '@/entities/route'
import { Modal } from '@/shared/ui'

export function RemoveDestinationsDialog({ routeId, stopIds, onClose, onRemoved }: {
  routeId: string
  stopIds: number[]
  onClose: () => void
  onRemoved: () => void
}) {
  const store = useStore()
  return (
    <Modal
      title="Remove Destinations"
      submitLabel="Remove"
      onClose={onClose}
      onSubmit={() => {
        store.removeStops(routeId, stopIds)
        onRemoved()
        onClose()
      }}
    >
      <p>Remove {stopIds.length === 1 ? '1 destination' : `${stopIds.length} destinations`}? This cannot be undone.</p>
    </Modal>
  )
}
