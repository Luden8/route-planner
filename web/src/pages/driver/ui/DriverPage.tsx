import { LogOut, MapPinOff, Radio } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Status, api, scheduleOf, type Route, type VisitStatus } from '@/entities/route'
import { session, type Account } from '@/entities/session'
import { formatDate, formatTime, toISODate } from '@/shared/lib'
import { Button, cx } from '@/shared/ui'
import { withReports } from '../model/outbox'
import { pictures } from '../model/pictures'
import { saved } from '../model/saved'
import { useLocationSharing, type Sharing } from '../model/useLocationSharing'
import { useOutbox } from '../model/useOutbox'
import { Alerts, Messages } from './Messages'
import { StopCard } from './StopCard'

const SHARING: Record<Exclude<Sharing, 'off'>, string> = {
  on: 'Sharing your location. Keep this page open.',
  denied: 'Location is blocked: allow it for this site in the phone settings.',
  insecure: 'Location needs a secure (https) address.',
}

/** The minute of the day on this phone, when the route is today's; otherwise unknown. */
function minuteOn(date: string): number | null {
  const now = new Date()
  return toISODate(now) === date ? now.getHours() * 60 + now.getMinutes() : null
}

function asOf(at: number) {
  const then = new Date(at)
  return `${formatDate(toISODate(then))}, ${formatTime(then.getHours() * 60 + then.getMinutes())}`
}

const arrivedKey = (route: Route, stop: number) => `arrived:${route.id}:${stop}`
const readArrived = (route: Route, stop: number) => {
  const saved = Number(localStorage.getItem(arrivedKey(route, stop)) ?? NaN)
  return Number.isInteger(saved) ? saved : null
}

export function DriverPage({ account, onLogout }: { account: Account; onLogout: () => void }) {
  // The routes as last loaded, so that the page has them before the server answers, or without it.
  const [day, setDay] = useState(() => saved.day(account.login))
  const routes = day?.routes ?? null
  const [offline, setOffline] = useState(false)
  const [chosen, setChosen] = useState<string | null>(null)
  const [opened, setOpened] = useState<number | null>(null)
  const [, setArrivals] = useState(0)
  const replace = useCallback((route: Route) => {
    setDay((d) => d && { ...d, routes: d.routes.map((r) => (r.id === route.id ? route : r)) })
    // Something got through.
    setOffline(false)
  }, [])
  const outbox = useOutbox(account.login, replace)

  const load = useCallback(() => {
    api.driver.routes().then(
      (list) => {
        setDay({ login: account.login, routes: list, at: Date.now() })
        setOffline(false)
      },
      () => setOffline(true),
    )
  }, [account.login])
  useEffect(() => {
    if (day) saved.keepDay(day)
  }, [day])
  // From now on the page itself opens without a connection. Not while developing.
  useEffect(() => {
    if (import.meta.env.PROD) void navigator.serviceWorker?.register('/sw.js').catch(() => {})
  }, [])
  useEffect(() => {
    load()
    const timer = setInterval(load, 30_000)
    const shown = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', shown)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', shown)
    }
  }, [load])

  const view = useMemo(() => withReports(routes ?? [], outbox.waiting), [routes, outbox.waiting])
  const route = view.find((r) => r.id === chosen) ?? view.find((r) => r.status === 'started') ?? view[0]
  const driven = view.find((r) => r.status === 'started') ?? null
  const sharing = useLocationSharing(driven)

  const stops = route?.destinations.filter((d) => !d.isDepot) ?? []
  const left = stops.filter((d) => d.visitStatus === 'pending').length
  const current = stops.find((d) => d.visitStatus === 'pending')?.id ?? null
  const shownStop = opened === -1 ? null : (opened ?? current)
  const schedule = route && scheduleOf(route)

  const visit = (stopId: number, status: VisitStatus) => {
    if (!route) return
    const departedAt = minuteOn(route.date)
    const arrivedAt = readArrived(route, stopId) ?? departedAt
    const times = status === 'pending' || status === 'skipped' || departedAt === null ? undefined : { arrivedAt, departedAt }
    localStorage.removeItem(arrivedKey(route, stopId))
    outbox.add({ kind: 'visit', routeId: route.id, stopId, status, times })
    // On to the next one.
    setOpened(status === 'pending' ? stopId : null)
  }

  return (
    <main className="min-h-dvh bg-slate-100 text-sm text-slate-700">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
        <h1 className="text-lg font-semibold text-slate-900">{account.driver}</h1>
        <Button
          variant="ghost"
          disabled={outbox.waiting.length > 0}
          title={outbox.waiting.length ? 'Reports are still waiting to be sent' : undefined}
          onClick={() => void session.logout().then(onLogout, onLogout)}
        >
          <LogOut className="size-4" />Log out
        </Button>
      </header>

      <div className="mx-auto max-w-lg space-y-3 p-3">
        {(offline || outbox.waiting.length > 0) && (
          <p role="status" className="rounded-lg bg-amber-100 px-3 py-2 text-amber-900">
            {offline ? 'No connection.' : 'Sending…'}
            {offline && day && ` Routes as of ${asOf(day.at)}.`}
            {outbox.waiting.length > 0 && ` ${outbox.waiting.length === 1 ? '1 report is' : `${outbox.waiting.length} reports are`} kept on the phone and will be sent.`}
          </p>
        )}
        {outbox.refused && (
          <p role="alert" className="flex justify-between gap-2 rounded-lg bg-red-100 px-3 py-2 text-red-800">
            Not accepted: {outbox.refused}.
            <button type="button" className="underline" onClick={outbox.dismiss}>OK</button>
          </p>
        )}

        {!routes && !offline && <p className="py-10 text-center text-slate-500">Loading your routes…</p>}
        {routes && view.length === 0 && <p className="py-10 text-center text-slate-500">No routes have been sent to you yet.</p>}

        {view.length > 1 && (
          <nav aria-label="Your routes" className="flex gap-2 overflow-x-auto">
            {view.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-current={r.id === route.id}
                onClick={() => {
                  setChosen(r.id)
                  setOpened(null)
                }}
                className={cx('shrink-0 rounded-lg border px-3 py-2 text-left', r.id === route.id ? 'border-brand-800 bg-brand-50' : 'border-slate-200 bg-white')}
              >
                <span className="block font-medium">{r.name}</span>
                <span className="block text-xs text-slate-500">{formatDate(r.date)} {formatTime(r.startMinutes)}</span>
              </button>
            ))}
          </nav>
        )}

        {route && schedule && (
          <>
            <Messages key={route.id} route={route} />
            <Alerts key={`alerts-${route.id}`} route={route} />
            <section aria-label="Route" className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900">{route.name}</h2>
                  <p className="text-slate-500">{formatDate(route.date)}, start {formatTime(route.startMinutes)}</p>
                </div>
                <Status status={route.status} />
              </div>
              <p>{stops.length - left} of {stops.length} destinations reported • {schedule.distanceKm.toFixed(0)} km</p>
              {route.status === 'planned' || route.status === 'paused' ? (
                <Button variant="primary" className="w-full justify-center py-3 text-base" onClick={() => outbox.add({ kind: 'status', routeId: route.id, status: 'started' })}>
                  {route.status === 'planned' ? 'Start route' : 'Resume route'}
                </Button>
              ) : route.status === 'started' ? (
                <div className="flex gap-2">
                  <Button className="flex-1 justify-center py-3 text-base" onClick={() => outbox.add({ kind: 'status', routeId: route.id, status: 'paused' })}>Pause</Button>
                  {left === 0 && (
                    <Button variant="primary" className="flex-1 justify-center py-3 text-base" onClick={() => outbox.add({ kind: 'status', routeId: route.id, status: 'completed' })}>Finish route</Button>
                  )}
                </div>
              ) : null}
              {sharing !== 'off' && (
                <p className={cx('flex items-center gap-2 text-xs', sharing === 'on' ? 'text-go-600' : 'text-amber-800')}>
                  {sharing === 'on' ? <Radio className="size-4" /> : <MapPinOff className="size-4" />}
                  {SHARING[sharing]}
                </p>
              )}
            </section>

            <ol className="space-y-2">
              {route.destinations.map((d, i) =>
                d.isDepot ? null : (
                  <StopCard
                    key={d.id}
                    stop={d}
                    number={i}
                    arrival={schedule.arrivals[i]}
                    open={shownStop === d.id}
                    today={minuteOn(route.date) !== null}
                    arrivedAt={readArrived(route, d.id)}
                    onToggle={() => setOpened(shownStop === d.id ? -1 : d.id)}
                    onArrived={() => {
                      const now = minuteOn(route.date)
                      if (now === null) return
                      localStorage.setItem(arrivedKey(route, d.id), String(now))
                      setArrivals((n) => n + 1)
                    }}
                    onVisit={(status) => visit(d.id, status)}
                    onNote={(text) => outbox.add({ kind: 'note', routeId: route.id, stopId: d.id, text })}
                    pictureUrl={(proofId) => api.driver.pictureUrl(route.id, proofId)}
                    onProof={(proof, picture, by) => {
                      // Not crypto.randomUUID: it is missing without https, as on a test address.
                      const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
                      // The picture first, so that its report never goes without it.
                      void pictures.keep(key, picture).then(() => outbox.add({ kind: 'proof', routeId: route.id, stopId: d.id, proof, by, key }))
                    }}
                  />
                ),
              )}
            </ol>
          </>
        )}
      </div>
    </main>
  )
}
