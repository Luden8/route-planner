import { Maximize, Minimize, Minus, Plus, Settings, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { STOP_TYPE_LABELS, VISIT_LABELS, scheduleOf, useLive, useRouteLines, useTracks, type Route } from '@/entities/route'
import { formatDuration, formatTime, routeHref } from '@/shared/lib'
import { MapView, type MapHandle, type MapTrack } from '@/shared/map'
import { Popover, cx } from '@/shared/ui'

const DISPLAY = { lines: 'Route lines', arrows: 'Direction arrows', etas: 'ETAs', geofences: 'Geofences', notes: 'Route notes', metrics: 'Route metrics' } as const
const LAYERS = { vehicles: 'Vehicles' } as const
type Option = keyof typeof DISPLAY | keyof typeof LAYERS
const DEFAULTS: Record<Option, boolean> = { lines: true, arrows: true, etas: false, geofences: false, notes: false, metrics: false, vehicles: false }

/** How close a driver has to be to count as there. */
const GEOFENCE_METERS = 150

const button = 'p-2 hover:bg-slate-100'

/** Several routes at once, each in its own colour. */
export function RoutesMap({ routes }: { routes: { route: Route; color: string }[] }) {
  const [options, setOptions] = useState(DEFAULTS)
  const [straight, setStraight] = useState(false)
  const [satellite, setSatellite] = useState(false)
  const [full, setFull] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const map = useRef<MapHandle>(null)

  const shown = useMemo(() => routes.map((r) => r.route), [routes])
  const lines = useRouteLines(shown)
  const positions = useTracks(shown, options.vehicles)
  // The routes being driven are followed; the others keep where their driver ended up.
  const { routes: live } = useLive(options.vehicles)
  const tracks = useMemo<MapTrack[]>(
    () =>
      routes.map(({ route, color }, index) => {
        const stops = route.destinations
        const { arrivals } = scheduleOf(route)
        const last = options.vehicles ? (live?.find((l) => l.routeId === route.id)?.position ?? positions[route.id]?.at(-1)) : undefined
        const path = straight ? [...stops, ...(route.settings.roundTrip ? [stops[0]] : [])] : lines[index]
        return {
          key: route.id,
          color,
          line: options.lines ? path : [],
          pins: [
            ...stops.map((d, i) => ({
              key: `${route.id}:${d.id}`,
              lat: d.lat,
              lng: d.lng,
              text: d.isDepot ? undefined : options.etas ? `${i} · ${formatTime(arrivals[i])}` : String(i),
              label: `${route.name}: ${d.alias}`,
              color,
              badge: options.notes && d.notes.length > 0,
            })),
            ...(last ? [{ key: `${route.id}:vehicle`, lat: last.lat, lng: last.lng, label: `${route.name}: vehicle`, color, vehicle: true }] : []),
          ],
        }
      }),
    [routes, lines, positions, live, straight, options.lines, options.etas, options.notes, options.vehicles],
  )
  const areas = useMemo(
    () =>
      options.geofences
        ? routes.flatMap(({ route, color }) => route.destinations.filter((d) => !d.isDepot).map((d) => ({ lat: d.lat, lng: d.lng, meters: GEOFENCE_METERS, color })))
        : undefined,
    [routes, options.geofences],
  )

  const [routeId, stopId] = picked?.split(':') ?? []
  const pickedRoute = routes.find((r) => r.route.id === routeId)?.route
  const pickedStop = pickedRoute?.destinations.find((d) => String(d.id) === stopId)

  const check = (key: Option, label: string) => (
    <label key={key} className="flex items-center gap-2 py-1">
      <input type="checkbox" className="size-4 accent-brand-800" checked={options[key]} onChange={() => setOptions({ ...options, [key]: !options[key] })} />
      {label}
    </label>
  )
  const radio = (name: string, label: string, checked: boolean, onChange: () => void, disabled = false) => (
    <label className="flex items-center gap-2 py-1">
      <input type="radio" name={name} className="size-4 accent-brand-800" checked={checked} disabled={disabled} onChange={onChange} />
      {label}
    </label>
  )

  return (
    <section aria-label="Routes map" className={cx('overflow-hidden border border-slate-200 bg-white', full ? 'fixed inset-0 z-40' : 'relative min-w-0 flex-1 rounded-lg shadow-sm')}>
      <MapView ref={map} tracks={tracks} areas={areas} satellite={satellite} arrows={options.arrows} refit={routes.map((r) => r.route.id).join()} onPin={setPicked} />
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
            <div className="space-y-2 px-3 py-1">
              <fieldset>
                <legend className="mb-1 font-semibold">Map Type</legend>
                {radio('map-type', 'Streets', !satellite, () => setSatellite(false))}
                {radio('map-type', 'Satellite', satellite, () => setSatellite(true))}
              </fieldset>
              <fieldset className="border-t border-slate-100 pt-2">
                <legend className="mb-1 font-semibold">Route Display</legend>
                {check('lines', DISPLAY.lines)}
                <div className="pl-6">
                  {radio('path', 'Directions path', !straight, () => setStraight(false), !options.lines)}
                  {radio('path', 'Straight-lines path', straight, () => setStraight(true), !options.lines)}
                </div>
                {(Object.keys(DISPLAY) as (keyof typeof DISPLAY)[]).filter((k) => k !== 'lines').map((k) => check(k, DISPLAY[k]))}
              </fieldset>
              <fieldset className="border-t border-slate-100 pt-2">
                <legend className="mb-1 font-semibold">Map Layers</legend>
                {(Object.keys(LAYERS) as (keyof typeof LAYERS)[]).map((k) => check(k, LAYERS[k]))}
              </fieldset>
            </div>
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
      {options.metrics && routes.length > 0 && (
        <ul aria-label="Route metrics on map" className="absolute bottom-8 left-3 max-h-40 overflow-auto rounded-md bg-white px-3 py-2 text-xs shadow-lg">
          {routes.map(({ route, color }) => (
            <li key={route.id} className="flex items-center gap-2">
              <span className="size-2.5 rounded-full" style={{ backgroundColor: color }} />
              <span className="max-w-52 truncate">{route.name}</span>
              <b>{scheduleOf(route).distanceKm.toFixed(1)} km · {formatDuration(scheduleOf(route).durationMin)}</b>
            </li>
          ))}
        </ul>
      )}
      {pickedRoute && pickedStop && (
        <div className="absolute top-3 right-3 w-64 rounded-md bg-white p-3 shadow-lg">
          <div className="flex items-start justify-between gap-2">
            <b className="text-slate-900">{pickedStop.alias}</b>
            <button type="button" aria-label="Close" onClick={() => setPicked(null)}><X className="size-4" /></button>
          </div>
          <p>{pickedStop.address}</p>
          <p className="text-slate-500">{STOP_TYPE_LABELS[pickedStop.stopType]} · {VISIT_LABELS[pickedStop.visitStatus]}</p>
          {options.notes && pickedStop.notes.map((n) => <p key={n.id} className="text-amber-800">{n.text}</p>)}
          <a href={routeHref(pickedRoute.id)} className="text-brand-600 hover:underline">{pickedRoute.name}</a>
        </div>
      )}
    </section>
  )
}
