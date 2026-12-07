import { Maximize, Minimize, Minus, Plus, Settings, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { STOP_TYPE_LABELS, VISIT_LABELS, scheduleOf, type Route } from '@/entities/route'
import { formatTime, routeHref } from '@/shared/lib'
import { MapView, type MapHandle, type MapTrack } from '@/shared/map'
import { Popover, cx } from '@/shared/ui'

const OPTIONS = { lines: 'Route lines', arrows: 'Direction arrows', etas: 'ETAs' } as const
type Option = keyof typeof OPTIONS

const button = 'p-2 hover:bg-slate-100'

/** Several routes at once, each in its own colour. */
export function RoutesMap({ routes }: { routes: { route: Route; color: string }[] }) {
  const [options, setOptions] = useState<Record<Option, boolean>>({ lines: true, arrows: true, etas: false })
  const [full, setFull] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const map = useRef<MapHandle>(null)

  const tracks = useMemo<MapTrack[]>(
    () =>
      routes.map(({ route, color }) => {
        const stops = route.destinations
        const { arrivals } = scheduleOf(route)
        return {
          key: route.id,
          color,
          line: options.lines ? (route.settings.roundTrip && stops.length > 1 ? [...stops, stops[0]] : stops) : [],
          pins: stops.map((d, i) => ({
            key: `${route.id}:${d.id}`,
            lat: d.lat,
            lng: d.lng,
            text: d.isDepot ? undefined : options.etas ? `${i} · ${formatTime(arrivals[i])}` : String(i),
            label: `${route.name}: ${d.alias}`,
            color,
          })),
        }
      }),
    [routes, options.lines, options.etas],
  )

  const [routeId, stopId] = picked?.split(':') ?? []
  const pickedRoute = routes.find((r) => r.route.id === routeId)?.route
  const pickedStop = pickedRoute?.destinations.find((d) => String(d.id) === stopId)

  return (
    <section aria-label="Routes map" className={cx('overflow-hidden border border-slate-200 bg-white', full ? 'fixed inset-0 z-40' : 'relative min-w-0 flex-1 rounded-lg shadow-sm')}>
      <MapView ref={map} tracks={tracks} arrows={options.arrows} refit={routes.map((r) => r.route.id).join()} onPin={setPicked} />
      <div className="absolute top-3 left-3 flex flex-col rounded-md bg-white shadow-md">
        <button type="button" aria-label={full ? 'Exit full screen' : 'Full screen'} onClick={() => setFull(!full)} className={button}>
          {full ? <Minimize className="size-5" /> : <Maximize className="size-5" />}
        </button>
        <Popover
          trigger={(open, toggle) => (
            <button type="button" aria-label="Map settings" aria-expanded={open} onClick={toggle} className={button}>
              <Settings className="size-5" />
            </button>
          )}
        >
          {() => (
            <fieldset className="px-3 py-1">
              <legend className="mb-1 font-semibold">Route Display</legend>
              {(Object.keys(OPTIONS) as Option[]).map((key) => (
                <label key={key} className="flex items-center gap-2 py-1">
                  <input type="checkbox" className="size-4 accent-brand-800" checked={options[key]} onChange={() => setOptions({ ...options, [key]: !options[key] })} />
                  {OPTIONS[key]}
                </label>
              ))}
            </fieldset>
          )}
        </Popover>
      </div>
      <div className="absolute right-3 bottom-8 flex flex-col rounded-md bg-white shadow-md">
        <button type="button" aria-label="Zoom in" onClick={() => map.current?.zoom(1)} className={button}><Plus className="size-5" /></button>
        <button type="button" aria-label="Zoom out" onClick={() => map.current?.zoom(-1)} className={button}><Minus className="size-5" /></button>
      </div>
      {routes.length === 0 && (
        <p className="absolute top-3 left-1/2 -translate-x-1/2 rounded-md bg-slate-900 px-4 py-2 whitespace-nowrap text-white shadow-lg">
          Turn on the eye of a route to see it here
        </p>
      )}
      {pickedRoute && pickedStop && (
        <div className="absolute top-3 right-3 w-64 rounded-md bg-white p-3 shadow-lg">
          <div className="flex items-start justify-between gap-2">
            <b className="text-slate-900">{pickedStop.alias}</b>
            <button type="button" aria-label="Close" onClick={() => setPicked(null)}><X className="size-4" /></button>
          </div>
          <p>{pickedStop.address}</p>
          <p className="text-slate-500">{STOP_TYPE_LABELS[pickedStop.stopType]} · {VISIT_LABELS[pickedStop.visitStatus]}</p>
          <a href={routeHref(pickedRoute.id)} className="text-brand-600 hover:underline">{pickedRoute.name}</a>
        </div>
      )}
    </section>
  )
}
