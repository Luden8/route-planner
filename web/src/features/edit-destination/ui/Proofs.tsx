import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Proof } from '@/entities/route'
import { formatDate, formatTime, toISODate } from '@/shared/lib'
import { Modal } from '@/shared/ui'

const what = (p: Proof) => (p.kind === 'signature' ? `Signed by ${p.by}` : 'Photo')

function when(at: string) {
  const then = new Date(at)
  return `${formatDate(toISODate(then))}, ${formatTime(then.getHours() * 60 + then.getMinutes())}`
}

/** What the driver brought back: photos and the signature. The office may only remove them. */
export function Proofs({ proofs, pictureUrl, onRemove }: { proofs: Proof[]; pictureUrl: (id: number) => string; onRemove: (id: number) => void }) {
  const [removing, setRemoving] = useState<Proof | null>(null)
  return (
    <>
      <ul aria-label="Proof of delivery" className="grid grid-cols-2 gap-2">
        {proofs.map((p) => (
          <li key={p.id} className="rounded-md border border-slate-200 p-1">
            <a href={pictureUrl(p.id)} target="_blank" rel="noreferrer">
              <img src={pictureUrl(p.id)} alt={what(p)} className="h-28 w-full rounded bg-white object-contain" />
            </a>
            <div className="flex items-start gap-1">
              <span className="min-w-0 flex-1 text-xs">
                <span className="block break-words">{what(p)}</span>
                <span className="text-slate-500">{when(p.at)}</span>
              </span>
              <button type="button" aria-label={`Delete ${what(p)}`} onClick={() => setRemoving(p)} className="rounded p-1 hover:bg-slate-200">
                <Trash2 className="size-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {removing && (
        <Modal title="Delete Proof" submitLabel="Delete" onClose={() => setRemoving(null)} onSubmit={() => { onRemove(removing.id); setRemoving(null) }}>
          <p className="break-words">Delete “{what(removing)}”? This cannot be undone.</p>
        </Modal>
      )}
    </>
  )
}
