import { Check, ChevronDown, ChevronUp, MapPin, Navigation, Phone, SkipForward, X } from 'lucide-react'
import { useState } from 'react'
import { STOP_TYPE_LABELS, VisitBadge, formatWindows, type Destination, type ProofKind, type VisitStatus } from '@/entities/route'
import { formatDayTime, formatTime } from '@/shared/lib'
import { cx, inputClass } from '@/shared/ui'
import { Delivery } from './Delivery'

/** Directions in the phone's own maps. This is the one place a position leaves for another service. */
const directions = (d: Destination) =>
  /iPhone|iPad|Macintosh/.test(navigator.userAgent)
    ? `https://maps.apple.com/?daddr=${d.lat},${d.lng}`
    : `https://www.google.com/maps/dir/?api=1&destination=${d.lat},${d.lng}`

const big = 'flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg border text-base font-medium'

export function StopCard({ stop, number, arrival, open, today, arrivedAt, onToggle, onArrived, onVisit, onNote, pictureUrl, onProof }: {
  stop: Destination
  number: number
  /** Planned, minutes from midnight. */
  arrival: number
  open: boolean
  /** The route is today's, so the time on the phone says when the driver came. */
  today: boolean
  arrivedAt: number | null
  onToggle: () => void
  onArrived: () => void
  onVisit: (status: VisitStatus) => void
  onNote: (text: string) => void
  pictureUrl: (proofId: number) => string
  onProof: (kind: ProofKind, picture: Blob, by: string) => void
}) {
  const [note, setNote] = useState('')
  const reported = stop.visitStatus !== 'pending'
  const came = stop.arrivedAt ?? arrivedAt
  return (
    <li className={cx('rounded-lg border bg-white', open ? 'border-brand-600 shadow-md' : 'border-slate-200')}>
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-center gap-3 p-3 text-left">
        <span className={cx('grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold', reported ? 'bg-slate-100 text-slate-500' : 'bg-brand-800 text-white')}>{number}</span>
        <span className="min-w-0 flex-1">
          <span className={cx('block truncate font-semibold', reported ? 'text-slate-500' : 'text-slate-900')}>{stop.alias}</span>
          <span className="block truncate text-slate-500">{stop.address}</span>
        </span>
        <span className="shrink-0 text-right text-xs text-slate-500">
          {reported ? <VisitBadge status={stop.visitStatus} /> : formatDayTime(arrival)}
        </span>
        {open ? <ChevronUp className="size-4 shrink-0" /> : <ChevronDown className="size-4 shrink-0" />}
      </button>

      {open && (
        <div className="space-y-3 border-t border-slate-100 p-3">
          <p className="flex gap-2"><MapPin className="size-4 shrink-0" />{stop.address}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-slate-500">What</dt>
            <dd>{STOP_TYPE_LABELS[stop.stopType]}{stop.orderNo && `, ${stop.orderNo}`}</dd>
            {stop.timeWindows.length > 0 && (<><dt className="text-slate-500">When</dt><dd className="font-medium">{formatWindows(stop.timeWindows)}</dd></>)}
            {(stop.pieces > 0 || stop.weight > 0) && (<><dt className="text-slate-500">Load</dt><dd>Pieces: {stop.pieces}, weight: {stop.weight}</dd></>)}
            {stop.customerName && (<><dt className="text-slate-500">Who</dt><dd>{stop.customerName}</dd></>)}
            {came !== null && (<><dt className="text-slate-500">Arrived</dt><dd>{formatTime(came)}</dd></>)}
          </dl>
          <div className="flex gap-2">
            <a href={directions(stop)} target="_blank" rel="noreferrer" className={cx(big, 'border-brand-800 text-brand-800')}><Navigation className="size-5" />Navigate</a>
            {stop.phone && <a href={`tel:${stop.phone.replace(/[^+\d]/g, '')}`} className={cx(big, 'border-slate-300')}><Phone className="size-5" />Call</a>}
          </div>

          {stop.notes.length > 0 && (
            <ul aria-label="Notes" className="space-y-1">
              {stop.notes.map((n) => <li key={n.id} className="rounded bg-amber-50 px-2 py-1">{n.text}</li>)}
            </ul>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!note.trim()) return
              onNote(note.trim())
              setNote('')
            }}
          >
            <input aria-label="Note" placeholder="Add a note" maxLength={2000} className={`${inputClass} text-base`} value={note} onChange={(e) => setNote(e.target.value)} />
            <button type="submit" disabled={!note.trim()} className="rounded-lg border border-slate-300 px-3 disabled:opacity-40">Add</button>
          </form>

          <Delivery stop={stop} pictureUrl={pictureUrl} onProof={onProof} />

          {reported ? (
            <button type="button" onClick={() => onVisit('pending')} className={cx(big, 'w-full border-slate-300')}>Back to pending</button>
          ) : (
            <div className="space-y-2">
              {today && came === null && <button type="button" onClick={onArrived} className={cx(big, 'w-full border-slate-300')}>I have arrived</button>}
              <div className="flex gap-2">
                <button type="button" onClick={() => onVisit('done')} className={cx(big, 'border-go-600 bg-go-500 text-white')}><Check className="size-5" />Done</button>
                <button type="button" onClick={() => onVisit('failed')} className={cx(big, 'border-red-300 text-red-700')}><X className="size-5" />Failed</button>
                <button type="button" onClick={() => onVisit('skipped')} className={cx(big, 'border-slate-300')}><SkipForward className="size-5" />Skip</button>
              </div>
            </div>
          )}
        </div>
      )}
    </li>
  )
}
