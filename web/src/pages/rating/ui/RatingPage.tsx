import { Star } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { MAX_COMMENT, SCORES, SCORE_LABELS, api, type SurveyPage } from '@/entities/route'
import { ApiError } from '@/shared/api'
import { cx } from '@/shared/ui'

/** Where a customer says how the delivery went. It needs no login; the link is in the message they got. */
export function RatingPage({ number }: { number: string }) {
  const [page, setPage] = useState<SurveyPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [score, setScore] = useState(0)
  const [comment, setComment] = useState('')
  const [sent, setSent] = useState(false)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    let current = true
    api.ratingPage(number).then(
      (p) => {
        if (!current) return
        setPage(p)
        setScore(p.score)
        setComment(p.comment)
      },
      (e: unknown) => current && setError(e instanceof ApiError && e.status === 404 ? 'No order has that tracking number.' : 'The survey cannot be shown now. Try again in a moment.'),
    )
    return () => {
      current = false
    }
  }, [number])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!score || sending) return
    setSending(true)
    try {
      setPage(await api.rate(number, score, comment.trim()))
      setSent(true)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It could not be sent.')
    } finally {
      setSending(false)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-start justify-items-center p-4 text-sm text-slate-700 sm:p-8" style={{ backgroundColor: page?.color || '#f1f5f9' }}>
      <div className="w-full max-w-lg space-y-4">
        {page?.logo && <img src={page.logo} alt="Logo" className="mx-auto max-h-14 max-w-48 object-contain" />}
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
          <h1 className="mb-1 text-xl font-semibold text-slate-900">Rate your delivery</h1>
          {!page && !error && <p>Loading…</p>}
          {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-red-800">{error}</p>}
          {page && !page.available && (
            <p>You can rate the delivery of order {page.number} once it is delivered.</p>
          )}
          {page && page.available && (
            <form onSubmit={submit} className="space-y-4">
              <p className="text-slate-500">Order {page.number}</p>
              <fieldset>
                <legend className="mb-2 text-base font-medium text-slate-900">{page.question}</legend>
                <div className="space-y-1.5">
                  {SCORES.map((s) => (
                    <label key={s} className={cx('flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5 text-base', score === s ? 'border-brand-600 bg-brand-50 font-medium' : 'border-slate-200 hover:bg-slate-50')}>
                      <input type="radio" name="score" className="size-4 accent-brand-800" checked={score === s} onChange={() => setScore(s)} />
                      <span className="flex-1">{SCORE_LABELS[s]}</span>
                      <span aria-hidden className="flex">{Array.from({ length: s }, (_, i) => <Star key={i} className="size-4 fill-amber-400 text-amber-400" />)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-500">Comments (optional)</span>
                <textarea aria-label="Comments" rows={4} maxLength={MAX_COMMENT} className="w-full rounded-md border border-slate-300 px-3 py-2 text-base outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20" value={comment} onChange={(e) => setComment(e.target.value)} />
              </label>
              <button type="submit" disabled={!score || sending} className="w-full rounded-md bg-brand-800 px-5 py-2.5 text-base font-medium text-white hover:bg-brand-600 disabled:opacity-50">
                {page.score ? 'Send Again' : 'Send'}
              </button>
              {sent && <p role="status" className="rounded border border-green-200 bg-green-50 p-3 text-green-800">Thank you for your feedback.</p>}
            </form>
          )}
        </section>
      </div>
    </main>
  )
}
