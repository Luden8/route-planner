import { useState } from 'react'
import { useStore, type Route } from '@/entities/route'
import { sharedUrl } from '@/shared/lib'
import { Button, Field, Modal, inputClass } from '@/shared/ui'

/** The public read-only link of a route. */
export function ShareDialog({ route, onClose }: { route: Route; onClose: () => void }) {
  const store = useStore()
  const [copied, setCopied] = useState(false)
  const url = route.share ? sharedUrl(route.share) : ''
  return (
    <Modal
      title="Share Route"
      onClose={onClose}
      submitLabel={route.share ? 'Done' : 'Create Link'}
      onSubmit={() => (route.share ? onClose() : store.share(route.id))}
    >
      {route.share ? (
        <>
          <Field label="Public link, view only">
            <input readOnly className={inputClass} value={url} onFocus={(e) => e.target.select()} />
          </Field>
          <div className="flex items-center gap-2">
            <Button onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy Link'}</Button>
            <a href={url} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">Open</a>
            <Button variant="ghost" className="ml-auto text-red-700" onClick={() => store.unshare(route.id)}>Remove Link</Button>
          </div>
        </>
      ) : (
        <p>Anyone with the link will see “{route.name}” and its destinations, without being able to change anything.</p>
      )}
      <p className="text-xs text-slate-500">The application runs on this computer only, so the link opens here.</p>
    </Modal>
  )
}
