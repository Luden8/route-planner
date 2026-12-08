import { ArrowLeft, LocateFixed } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Status, VISIT_COLORS, api, useLive, useRouteLines, type LiveRoute, type Route } from '@/entities/route'
import { routeHref } from '@/shared/lib'
import { MapView, type MapHandle, type MapTrack } from '@/shared/map'
import { Button, cx } from '@/shared/ui'

const COLORS = ['#ea580c', '#2563eb', '#65a30d', '#9333ea', '#db2777', '#0891b2', '#b45309', '#4f46e5', '#047857', '#dc2626']
const LOST = '#94a3b8'
/** A phone reports every quarter of a minute; this long without a word means something is wrong. */
const LOST_AFTER = 120

// By the route, not by the place in the list: a colour stays while others come and go.
const colorOf = (id: string) => COLORS[(Number(id.replace(/\D/g, '')) || 0) % COLORS.length]
const lost = ({ position }: LiveRoute) => !position || position.ageSeconds === undefined || position.ageSeconds > LOST_AFTER
const nameOf = (l: LiveRoute) => l.driver ?? 'No driver'

function seen({ position }: LiveRoute) {
  if (!position) return 'No position yet'
  const s = position.ageSeconds
  if (s === undefined) return 'Seen at an unknown time'
  if (s < 30) return 'Seen just now'
  if (s < 60) return `Seen ${s} s ago`
  if (s < 3600) return `Seen ${Math.floor(s / 60)} min ago`
  return `Seen ${Math.floor(s / 3600)} h ago`
}

/** The chosen route with its stops, read again whenever the list of drivers is. */
function useChosen(id: string | null, answer: LiveRoute[] | null): Route | null {
  const [route, setRoute] = useState<Route | null>(null)
  useEffect(() => {
    if (!id) return
    let current = true
    api.get(id).then(
      (r) => current && setRoute(r),
      // Gone or out of reach: the list says which.
      () => {},
    )
    return () => {
      current = false
    }
  }, [id, answer])
  return route?.id === id ? route : null
}

/** Everyone who is on the road, moving as they report. */
export function LivePage() {
  const { routes, failed } = useLive(true)
  const [picked, setPicked] = useState<string | null>(null)
  const map = useRef<MapHandle>(null)
  // A route that was finished or removed is no longer chosen.
  const chosen = routes?.some((r) => r.routeId === picked) ? picked : null
  const route = useChosen(chosen, routes)
  const drawn = useMemo(() => (route ? [route] : []), [route])
  const [line] = useRouteLines(drawn)

  const tracks = useMemo<MapTrack[]>(() => {
    const out: MapTrack[] = []
    if (route) {
      const color = colorOf(route.id)
      out.push({
        key: 'route',
        color,
        line: line ?? [],
        pins: route.destinations.map((d, i) => ({
          key: `stop:${d.id}`,
          lat: d.lat,
          lng: d.lng,
          text: d.isDepot ? undefined : String(i),
          label: d.alias,
          color: d.visitStatus === 'pending' ? color : VISIT_COLORS[d.visitStatus],
        })),
      })
    }
    for (const l of routes ?? []) {
      if (!l.position || (chosen && l.routeId !== chosen)) continue
      const color = lost(l) ? LOST : colorOf(l.routeId)
      const pin = { key: l.routeId, lat: l.position.lat, lng: l.position.lng, label: `${nameOf(l)}: ${l.name}`, color, vehicle: true, caption: nameOf(l) }
      out.push({ key: l.routeId, color, line: [], pins: [pin] })
    }
    return out
  }, [routes, route, line, chosen])

  // Fitted when another view is asked for; after that the map only follows who leaves it.
  const refit = chosen ? `${chosen}:${route ? 'stops' : ''}` : routes ? 'everyone' : ''

  return (
    <main className="flex h-screen flex-col gap-3 p-3">
      <header className="flex items-center gap-3 px-3">
        <a href="#/routes" aria-label="Back to routes" className="rounded-md p-2 hover:bg-white"><ArrowLeft className="size-5" /></a>
        <h1 className="text-2xl font-bold text-slate-900">Live</h1>
        {routes && <span className="text-slate-500">{routes.length} on the road</span>}
        {failed && <span role="alert" className="text-red-700">No answer from the server: this is what was last known.</span>}
        {chosen && <Button className="ml-auto" onClick={() => setPicked(null)}>All drivers</Button>}
      </header>
      <div className="flex min-h-0 flex-1 gap-3">
        <ul aria-label="Drivers on the road" className="w-80 shrink-0 overflow-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          {routes?.length === 0 && <li className="p-4 text-slate-500">No one is on the road. A driver appears here once their route is started.</li>}
          {routes?.map((l) => (
            <li key={l.routeId} aria-label={`${nameOf(l)}: ${l.name}`} className={cx('border-b border-slate-100 p-3', l.routeId === chosen && 'bg-slate-100')}>
              <button type="button" aria-pressed={l.routeId === chosen} onClick={() => setPicked(l.routeId === chosen ? null : l.routeId)} className="block w-full text-left">
                <span className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-semibold text-slate-900">
                    <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: lost(l) ? LOST : colorOf(l.routeId) }} />
                    {nameOf(l)}
                  </span>
                  <Status status={l.status} />
                </span>
                <span className="block truncate">{l.name}</span>
                <span className="block text-slate-500">
                  {l.reported} of {l.destinations} reported{l.failed > 0 && <b className="text-red-700"> · {l.failed} failed</b>}
                </span>
                <span className={cx('block', lost(l) ? 'text-amber-700' : 'text-slate-500')}>
                  {seen(l)}
                  {!lost(l) && ` · ${Math.round(l.position!.speedKmh)} km/h`}
                </span>
              </button>
              <a href={routeHref(l.routeId)} className="text-brand-600 hover:underline">Open route</a>
            </li>
          ))}
        </ul>
        <section aria-label="Live map" className="relative min-w-0 flex-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <MapView ref={map} tracks={tracks} refit={refit} follow onPin={(key) => !key.startsWith('stop:') && setPicked(key === chosen ? null : key)} />
          <button type="button" aria-label="Fit to view" title="Fit to view" onClick={() => map.current?.fit()} className="absolute top-3 left-3 rounded-md bg-white p-2 shadow-md hover:bg-slate-100">
            <LocateFixed className="size-5" />
          </button>
        </section>
      </div>
    </main>
  )
}
