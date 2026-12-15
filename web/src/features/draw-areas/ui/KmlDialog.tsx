import { useMemo, useState } from 'react'
import { MAX_TERRITORIES, parseKml, type NewTerritory } from '@/entities/route'
import { Modal, inputClass } from '@/shared/ui'

/** Areas from the text of a KML file; each polygon of it becomes one. `noun` is Territories or Avoidance Zones. */
export function KmlDialog({ noun, onSave, onClose }: { noun: string; onSave: (list: NewTerritory[]) => Promise<boolean>; onClose: () => void }) {
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const found = useMemo(() => parseKml(text), [text])
  const tooMany = found.territories.length > MAX_TERRITORIES
  return (
    <Modal
      title={`Create ${noun} from KML`}
      submitLabel={found.territories.length ? `Add ${found.territories.length} ${noun.toLowerCase()}` : 'Add'}
      submitDisabled={!found.territories.length || tooMany || saving}
      onClose={onClose}
      onSubmit={() => {
        setSaving(true)
        void onSave(found.territories).then((ok) => {
          setSaving(false)
          if (ok) onClose()
        })
      }}
    >
      <textarea aria-label="KML" autoFocus rows={10} placeholder="Paste the KML here" className={`${inputClass} font-mono text-xs`} value={text} onChange={(e) => setText(e.target.value)} />
      {text.trim() !== '' && (
        <p role="status" className={found.territories.length ? 'text-slate-600' : 'text-red-700'}>
          {found.territories.length} polygons found{found.skipped ? `, ${found.skipped} placemarks left out (not polygons)` : ''}.
          {tooMany && ` At most ${MAX_TERRITORIES} at a time.`}
        </p>
      )}
    </Modal>
  )
}
