import { useState } from 'react'
import { TERRITORY_COLORS } from '@/entities/route'
import { Field, Modal, cx, inputClass } from '@/shared/ui'

/** The name and colour of an area, new or being changed; `noun` is what it is called: Territory, Avoidance Zone. */
export function AreaDialog({ title, noun, name: first, color: firstColor, onSave, onClose }: {
  title: string
  noun: string
  name: string
  color: string
  /** Resolves to whether it was saved; the dialog stays open if it was not. */
  onSave: (name: string, color: string) => Promise<boolean>
  onClose: () => void
}) {
  const [name, setName] = useState(first)
  const [color, setColor] = useState(firstColor)
  const [saving, setSaving] = useState(false)
  return (
    <Modal
      title={title}
      submitDisabled={!name.trim() || saving}
      onClose={onClose}
      onSubmit={() => {
        setSaving(true)
        void onSave(name.trim(), color).then((ok) => {
          setSaving(false)
          if (ok) onClose()
        })
      }}
    >
      <Field label={`${noun} Name`}><input autoFocus maxLength={200} className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div role="radiogroup" aria-label={`${noun} Color`} className="flex gap-2">
        {TERRITORY_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={color === c}
            aria-label={c}
            onClick={() => setColor(c)}
            style={{ backgroundColor: c }}
            className={cx('size-7 rounded-full border-2 border-white', color === c ? 'ring-2 ring-slate-900' : 'ring-1 ring-slate-300')}
          />
        ))}
      </div>
    </Modal>
  )
}
