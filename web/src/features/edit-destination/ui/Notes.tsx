import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { MAX_NOTE_LENGTH, type Note } from '@/entities/route'
import { formatDate } from '@/shared/lib'
import { Button, Modal, inputClass } from '@/shared/ui'

export function Notes({ notes, onAdd, onRemove }: { notes: Note[]; onAdd: (text: string) => void; onRemove: (id: number) => void }) {
  const [text, setText] = useState('')
  const [removing, setRemoving] = useState<Note | null>(null)
  return (
    <>
      <ul aria-label="Notes" className="space-y-2">
        {notes.map((note) => (
          <li key={note.id} className="flex items-start gap-2 rounded-md bg-slate-50 px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block break-words whitespace-pre-wrap">{note.text}</span>
              <span className="text-xs text-slate-500">{formatDate(note.createdAt.slice(0, 10))}</span>
            </span>
            <button type="button" aria-label="Delete note" onClick={() => setRemoving(note)} className="rounded p-1 hover:bg-slate-200">
              <Trash2 className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <textarea aria-label="New note" rows={2} maxLength={MAX_NOTE_LENGTH} placeholder="Write a note" className={inputClass} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex justify-end">
        <Button disabled={!text.trim()} onClick={() => { onAdd(text.trim()); setText('') }}>Add Note</Button>
      </div>
      {removing && (
        <Modal title="Delete Note" submitLabel="Delete" onClose={() => setRemoving(null)} onSubmit={() => { onRemove(removing.id); setRemoving(null) }}>
          <p className="break-words">Delete “{removing.text}”? This cannot be undone.</p>
        </Modal>
      )}
    </>
  )
}
