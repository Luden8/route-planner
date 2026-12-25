import { useState } from 'react'
import { DEFAULT_QUESTION, MAX_QUESTION, useStore } from '@/entities/route'
import { Field, Modal, inputClass } from '@/shared/ui'

/** How the page where customers rate a delivery looks. */
export function SurveyDialog({ onClose }: { onClose: () => void }) {
  const { directory, setSurvey } = useStore()
  const saved = directory.survey
  const [question, setQuestion] = useState(saved.question)
  const [logoUrl, setLogoUrl] = useState(saved.logoUrl)
  const [color, setColor] = useState(saved.color)
  const badLogo = logoUrl.trim() !== '' && !/^https?:\/\/[^\s/]+/i.test(logoUrl.trim())
  return (
    <Modal title="Survey Settings" submitLabel="Save" submitDisabled={badLogo} onClose={onClose} onSubmit={() => (setSurvey({ question: question.trim(), logoUrl: logoUrl.trim(), color }), onClose())}>
      <Field label="Survey Question">
        <input aria-label="Survey Question" className={inputClass} maxLength={MAX_QUESTION} placeholder={DEFAULT_QUESTION} value={question} onChange={(e) => setQuestion(e.target.value)} />
      </Field>
      <Field label="Upload Your Logo (image address)">
        <input aria-label="Logo Image URL" className={inputClass} maxLength={500} placeholder="https://example.com/logo.png" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} />
      </Field>
      {badLogo && <p role="alert" className="text-red-700">The logo is a web address that begins with http:// or https://.</p>}
      <div className="flex items-end gap-3">
        <Field label="Logo Background Color">
          <input aria-label="Logo Background Color" type="color" className="h-9 w-20 cursor-pointer rounded border border-slate-300 bg-white p-1" value={color || '#f1f5f9'} onChange={(e) => setColor(e.target.value)} />
        </Field>
        <button type="button" className="pb-2 text-slate-600 underline" onClick={() => setColor('')}>Use the usual color</button>
      </div>
    </Modal>
  )
}
