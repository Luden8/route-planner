import { CheckCircle2, Circle, Phone, XCircle } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { TRACKED_HELP, TRACKED_STATUS, api, arrivalText, type TrackedOrder, type TrackedStatus } from '@/entities/route'
import { ApiError } from '@/shared/api'
import { formatDate, formatTime } from '@/shared/lib'
import { MapView, type MapTrack } from '@/shared/map'
import { cx } from '@/shared/ui'

/** How often the page asks again. */
const REFRESH_MS = 15_000
const STEPS: TrackedStatus[] = ['preparing', 'on-its-way', 'done']

function Steps({ status }: { status: TrackedStatus }) {
  const failed = status === 'not-delivered'
  const reached = failed ? 1 : STEPS.indexOf(status)
  return (
    <ol aria-label="Progress" className="flex items-center gap-2 text-xs">
      {STEPS.map((step, i) => {
        const last = i === STEPS.length - 1
        const Icon = last && failed ? XCircle : i <= reached ? CheckCircle2 : Circle
        const label = last && failed ? TRACKED_STATUS['not-delivered'] : TRACKED_STATUS[step]
        return (
          <li key={step} aria-current={step === status || (last && failed) ? 'step' : undefined} className={cx('flex items-center gap-1.5', i <= reached || (last && failed) ? 'font-semibold text-slate-900' : 'text-slate-400')}>
            <Icon className={cx('size-4', last && failed ? 'text-red-600' : i <= reached ? 'text-go-600' : '')} />
            {label}
            {!last && <span className="mx-1 h-px w-6 bg-slate-300" />}
          </li>
        )
      })}
    </ol>
  )
}

function Where({ order }: { order: TrackedOrder }) {
  const tracks = useMemo<MapTrack[]>(() => {
    const pins = []
    if (order.lat !== undefined && order.lng !== undefined) pins.push({ key: 'home', lat: order.lat, lng: order.lng, label: 'Your address', color: '#f97316' })
    if (order.driverLat !== undefined && order.driverLng !== undefined) pins.push({ key: 'driver', lat: order.driverLat, lng: order.driverLng, label: 'Driver', color: '#2f6fd6', vehicle: true, raised: true })
    return [{ key: 'order', color: '#2f6fd6', line: [], pins }]
  }, [order.lat, order.lng, order.driverLat, order.driverLng])
  if (tracks[0].pins.length === 0) return null
  return (
    <div role="region" aria-label="Where your order is" className="relative h-72 overflow-hidden rounded-lg border border-slate-200">
      <MapView tracks={tracks} arrows={false} refit={`${order.driverLat}/${order.driverLng}`} />
    </div>
  )
}

function Details({ order }: { order: TrackedOrder }) {
  const arrival = arrivalText(order)
  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">Order {order.number}</h2>
          <span aria-label="Status" className={cx('rounded-full px-3 py-1 text-sm font-semibold', order.status === 'done' ? 'bg-green-100 text-green-800' : order.status === 'not-delivered' ? 'bg-red-100 text-red-800' : 'bg-blue-100 text-blue-800')}>
            {TRACKED_STATUS[order.status]}
          </span>
        </div>
        <Steps status={order.status} />
        <p className="mt-3 text-slate-600">{TRACKED_HELP[order.status]}</p>
        {order.status === 'done' && (
          <a href={`#/rate/${encodeURIComponent(order.number)}`} className="mt-3 inline-block rounded-md bg-brand-800 px-4 py-2 font-medium text-white hover:bg-brand-600">Rate your delivery</a>
        )}
        {order.expired ? (
          <p className="mt-3 text-slate-500">The details of this order are no longer shown.</p>
        ) : (
          <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {arrival && (
              <div>
                <dt className="text-xs font-medium text-slate-500">Expected Arrival</dt>
                <dd className="font-semibold text-slate-900">{arrival}, {formatDate(order.date)}</dd>
              </div>
            )}
            {order.visitedAt !== undefined && order.status !== 'preparing' && order.status !== 'on-its-way' && (
              <div>
                <dt className="text-xs font-medium text-slate-500">Visited</dt>
                <dd className="font-semibold text-slate-900">{formatTime(order.visitedAt)}, {formatDate(order.date)}</dd>
              </div>
            )}
            {order.address && (
              <div>
                <dt className="text-xs font-medium text-slate-500">Address</dt>
                <dd className="text-slate-900">{order.address}</dd>
              </div>
            )}
            {order.driver && (
              <div>
                <dt className="text-xs font-medium text-slate-500">Driver</dt>
                <dd className="text-slate-900">{order.driver}</dd>
              </div>
            )}
            {order.phone && (
              <div>
                <dt className="text-xs font-medium text-slate-500">Phone</dt>
                <dd>
                  <a href={`tel:${order.phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1.5 text-brand-600 underline"><Phone className="size-3.5" />{order.phone}</a>
                </dd>
              </div>
            )}
          </dl>
        )}
      </section>
      {!order.expired && <Where order={order} />}
      {order.info.length > 0 && (
        <section aria-label={order.title || 'Order Information'} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-2 font-semibold text-slate-900">{order.title || 'Order Information'}</h2>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {order.info.map((f) => (
              <div key={f.name}>
                <dt className="text-xs font-medium text-slate-500">{f.name}</dt>
                <dd className="text-slate-900">{f.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {order.photos.length > 0 && (
        <section aria-label="Gallery" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-2 font-semibold text-slate-900">Gallery</h2>
          <div className="flex flex-wrap gap-3">
            {order.photos.map((id, i) => (
              <a key={id} href={api.trackedPhotoUrl(order.number, id)} target="_blank" rel="noreferrer">
                <img src={api.trackedPhotoUrl(order.number, id)} alt={`Photo ${i + 1}`} className="h-32 rounded-md border border-slate-200 object-cover" />
              </a>
            ))}
          </div>
        </section>
      )}
      {order.notes.length > 0 && (
        <section aria-label="Notes" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-2 font-semibold text-slate-900">Notes</h2>
          <ul className="space-y-1.5">
            {order.notes.map((n, i) => <li key={i} className="whitespace-pre-wrap">{n}</li>)}
          </ul>
        </section>
      )}
    </div>
  )
}

function Lookup({ number }: { number: string }) {
  const [text, setText] = useState(number)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const value = text.trim()
    if (value) window.location.hash = `#/track/${encodeURIComponent(value)}`
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <label className="block min-w-60 flex-1">
        <span className="mb-1 block text-xs font-medium text-slate-500">Tracking Number</span>
        <input aria-label="Tracking Number" className="w-full rounded-md border border-slate-300 px-3 py-2 text-base outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20" maxLength={500} autoFocus value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <button type="submit" disabled={!text.trim()} className="rounded-md bg-brand-800 px-5 py-2 font-medium text-white hover:bg-brand-600 disabled:opacity-50">Track Order</button>
    </form>
  )
}

/** Where a customer follows an order by its tracking number. It needs no login. */
export function TrackingPage({ number }: { number: string }) {
  const [order, setOrder] = useState<TrackedOrder | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!number) return
    let current = true
    const load = () =>
      api.tracked(number).then(
        (o) => current && (setOrder(o), setError(null)),
        (e: unknown) => current && (setOrder(null), setError(e instanceof ApiError && e.status === 404 ? 'No order has that tracking number.' : 'The order cannot be shown now. Try again in a moment.')),
      )
    void load()
    const timer = window.setInterval(() => void load(), REFRESH_MS)
    return () => {
      current = false
      window.clearInterval(timer)
    }
  }, [number])
  const logo = number ? order?.logo : ''
  return (
    <main className="min-h-dvh bg-slate-100 text-sm text-slate-700">
      <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
        <header className="flex items-center gap-3">
          {logo && <img src={logo} alt="Logo" className="max-h-12 max-w-40 object-contain" />}
          <h1 className="text-2xl font-semibold text-slate-900">Track Your Order</h1>
        </header>
        <Lookup key={number} number={number} />
        {number && error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}
        {number && !error && !order && <p>Looking for your order…</p>}
        {number && order && <Details order={order} />}
      </div>
    </main>
  )
}
