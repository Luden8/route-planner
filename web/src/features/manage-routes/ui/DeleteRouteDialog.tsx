import { useStore, type Route } from '@/entities/route'
import { openRouteList } from '@/shared/lib'
import { Modal } from '@/shared/ui'

export function DeleteRouteDialog({ route, onClose }: { route: Route; onClose: () => void }) {
  const store = useStore()
  return (
    <Modal
      title="Delete Route"
      submitLabel="Delete"
      onClose={onClose}
      onSubmit={() => {
        openRouteList()
        store.remove([route.id])
      }}
    >
      <p>Delete “{route.name}”? This cannot be undone.</p>
    </Modal>
  )
}
