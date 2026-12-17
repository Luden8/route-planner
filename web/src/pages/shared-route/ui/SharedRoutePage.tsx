import { useCallback, useEffect, useMemo, useState } from 'react'
import { Status, VisitBadge, api, formatWindows, scheduleOf, useRouteLines, type Route } from '@/entities/route'
import { formatDate, formatDayTime, formatTime } from '@/shared/lib'
import { MapView } from '@/shared/map'

const COLOR = '#2f6fd6'

function View({ route, token }: { route: Route; token: string }) {
  // The line through the link, not through the endpoint that needs a login.
  const load = useCallback(() => api.sharedGeometry(token), [token])
  const [line] = useRouteLines(useMemo(() => [route], [route]), load)
  const schedule = scheduleOf(route)
  const tracks = useMemo(
    () => [
      {
        key: 'route',
        color: COLOR,
        line,
        pins: route.destinations.map((d, i) => ({ key: String(d.id), lat: d.lat, lng: d.lng, text: d.isDepot ? undefined : String(i), label: d.alias, color: '#f97316' })),
      },
    ],
    [route, line],
  )
  return (
    <main className="flex h-screen flex-col bg-white text-sm text-slate-700">
      <header className="flex flex-wrap items-center gap-x-4 border-b border-slate-200 px-4 py-3">
        <h1 className="mr-auto text-xl font-semibold text-slate-900">{route.name}</h1>
        <span>{formatDate(route.date)} {formatTime(route.startMinutes)}</span>
        <Status status={route.status} />
        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">View only</span>
      </header>
      <div className="flex min-h-0 flex-1 max-sm:flex-col">
        <ol className="w-96 shrink-0 overflow-auto border-r border-slate-200 max-sm:h-1/2 max-sm:w-full">
          {route.destinations.map((d, i) => (
            <li key={d.id} className="flex gap-3 border-b border-slate-100 px-4 py-2">
              <b className="w-5 text-brand-600">{d.isDepot ? 'S' : i}</b>
              <div className="min-w-0 flex-1">
                <div className="flex justify-between gap-2">
                  <span className="truncate font-semibold text-slate-900">{d.alias}</span>
                  <span className="text-xs">{formatDayTime(schedule.arrivals[i])}</span>
                </div>
                <div className="text-slate-500">{d.address}</div>
                {d.timeWindows.length > 0 && <div className="text-xs text-slate-500">{formatWindows(d.timeWindows)}</div>}
                {!d.isDepot && <VisitBadge status={d.visitStatus} />}
              </div>
            </li>
          ))}
        </ol>
        <div className="relative min-h-0 flex-1">
          <MapView tracks={tracks} />
        </div>
      </div>
    </main>
  )
}

/** What someone with the public link sees. */
export function SharedRoutePage({ token }: { token: string }) {
  const [route, setRoute] = useState<Route | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    api.shared(token).then(
      (r) => current && setRoute(r),
      (e: Error) => current && setError(e.message),
    )
    return () => {
      current = false
    }
  }, [token])
  if (route) return <View route={route} token={token} />
  return (
    <main className="grid h-screen place-items-center text-sm text-slate-600">
      {error ? <p role="alert">This link does not work: {error}.</p> : <p>Loading the route…</p>}
    </main>
  )
}
