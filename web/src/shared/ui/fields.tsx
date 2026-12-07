import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { Button, inputClass } from './controls'

/** Values the user names themselves. A change with an empty value removes the field. */
export function CustomFields({ value, onChange, readOnly }: {
  value: { name: string; value: string }[]
  onChange: (changes: { name: string; value: string }[]) => void
  readOnly?: boolean
}) {
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const ready = name.trim() !== '' && text.trim() !== ''
  const add = () => {
    if (!ready) return
    onChange([{ name: name.trim(), value: text.trim() }])
    setName('')
    setText('')
  }
  return (
    <div className="space-y-2">
      {value.length === 0 && <p className="text-slate-400">No custom fields.</p>}
      {value.map((f) => (
        <div key={f.name} className="flex items-center gap-2">
          <span className="w-32 shrink-0 truncate text-slate-500" title={f.name}>{f.name}</span>
          <span className="min-w-0 flex-1 break-words text-slate-900">{f.value}</span>
          {!readOnly && (
            <button type="button" aria-label={`Remove field ${f.name}`} onClick={() => onChange([{ name: f.name, value: '' }])} className="rounded p-0.5 hover:bg-slate-100">
              <X className="size-4" />
            </button>
          )}
        </div>
      ))}
      {!readOnly && (
        <div className="flex gap-2" onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}>
          <input aria-label="Field name" placeholder="Name" maxLength={100} className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
          <input aria-label="Field value" placeholder="Value" maxLength={500} className={inputClass} value={text} onChange={(e) => setText(e.target.value)} />
          <Button aria-label="Add field" disabled={!ready} onClick={add}><Plus className="size-4" /></Button>
        </div>
      )}
    </div>
  )
}
