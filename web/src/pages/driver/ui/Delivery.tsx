import { Camera, PenLine } from 'lucide-react'
import { useEffect, useState } from 'react'
import { MAX_PHOTOS, type Destination, type Proof, type ProofKind } from '@/entities/route'
import { shrink } from '../model/picture'
import { pictures } from '../model/pictures'
import { SignaturePad } from './SignaturePad'

const what = (p: Proof) => (p.kind === 'signature' ? `Signed by ${p.by}` : 'Photo')

/** One taken picture: from the phone while it waits, from the office once it is there. */
function Taken({ proof, url }: { proof: Proof; url: string | null }) {
  const [kept, setKept] = useState<string | null>(null)
  const [unseen, setUnseen] = useState(false)
  const waiting = url === null
  useEffect(() => {
    if (!waiting) return
    let object = ''
    let current = true
    void pictures.get(proof.key).then((picture) => {
      if (picture && current) setKept((object = URL.createObjectURL(picture)))
    })
    return () => {
      current = false
      URL.revokeObjectURL(object)
    }
  }, [waiting, proof.key])
  const source = url ?? kept
  return (
    <li className="rounded-lg border border-slate-200 p-1 text-xs">
      {source && !unseen && <img src={source} alt={what(proof)} onError={() => setUnseen(true)} className="h-20 w-full rounded object-contain" />}
      <span className="block break-words">{what(proof)}</span>
      <span className={waiting ? 'text-amber-700' : 'text-go-600'}>{waiting ? 'Waiting to be sent' : 'Sent'}</span>
    </li>
  )
}

/** Photos of the delivery and the signature of who took it. */
export function Delivery({ stop, pictureUrl, onProof }: {
  stop: Destination
  pictureUrl: (proofId: number) => string
  onProof: (kind: ProofKind, picture: Blob, by: string) => void
}) {
  const [signing, setSigning] = useState(false)
  const [problem, setProblem] = useState(false)
  const photos = stop.proofs.filter((p) => p.kind === 'photo').length
  const button = 'flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 text-base font-medium'
  return (
    <div className="space-y-2">
      {stop.proofs.length > 0 && (
        <ul aria-label="Proof of delivery" className="grid grid-cols-3 gap-2">
          {stop.proofs.map((p) => <Taken key={p.key} proof={p} url={p.id > 0 ? pictureUrl(p.id) : null} />)}
        </ul>
      )}
      {problem && <p role="alert" className="text-red-700">This picture could not be read. Take it again.</p>}
      {signing ? (
        <SignaturePad
          name={stop.customerName}
          onCancel={() => setSigning(false)}
          onSave={(picture, by) => {
            setSigning(false)
            onProof('signature', picture, by)
          }}
        />
      ) : (
        <div className="flex gap-2">
          {photos < MAX_PHOTOS && (
            <label className={button}>
              <Camera className="size-5" />Photo
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (!file) return
                  setProblem(false)
                  void shrink(file).then((picture) => onProof('photo', picture, ''), () => setProblem(true))
                }}
              />
            </label>
          )}
          <button type="button" className={button} onClick={() => setSigning(true)}><PenLine className="size-5" />Signature</button>
        </div>
      )}
    </div>
  )
}
