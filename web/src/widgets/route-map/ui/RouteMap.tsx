import { X } from 'lucide-react'
import { useEffect, useMemo, useState, type Ref } from 'react'
import { VISIT_COLORS, firstMovableIndex, isReported, movableEnd, outline, relocateBlocker, useRouteLines, useStore, useTracks, useZones, type Route } from '@/entities/route'
import { formatTime } from '@/shared/lib'
import { MapView, type Drop, type MapArea, type MapHandle, type MapTrack } from '@/shared/map'
import { Playback, type TrackingOptions } from './Tracking'

const COLORS = { selected: '#2c3a93', pending: '#f97316', line: '#2f6fd6', tracked: '#0f9d58' }
const DRIVER = 'driver'

export function RouteMap({ ref, route, selectedId, picking, tracking, onSelect, onPick, onResequence, onRelocate }: {
  ref: Ref<MapHandle>
  route: Route
  selectedId: number | null
  picking: boolean
  tracking: TrackingOptions
  onSelect: (id: number) => void
  onPick: (point: { lat: number; lng: number }) => void
  /** A stop was dragged with Shift onto the place of another. */
  onResequence: (from: number, to: number) => void
  /** A stop was dragged to a new place. */
  onRelocate: (id: number, point: { lat: number; lng: number }) => void
}) {
  const { destinations } = route
  const routes = useMemo(() => [route], [route])
  const [line] = useRouteLines(routes)
  const zones = useZones(route.settings.avoidZones)
  const areas = useMemo<MapArea[]>(() => zones.map((z) => ({ ring: outline(z.shape), color: z.color })), [zones])
  // While the path is shown it is followed: the driver moves and reports without us.
  const { refresh } = useStore()
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!tracking.path || tracking.playback) return
    const timer = setInterval(() => {
      setTick((n) => n + 1)
      refresh(route.id)
    }, 2000)
    return () => clearInterval(timer)
  }, [tracking.path, tracking.playback, route.id, refresh])
  const fixes = useTracks(routes, tracking.path, tick)[route.id]
  const [at, setAt] = useState<number | null>(null)
  const [asked, setAsked] = useState(false)
  const [drag, setDrag] = useState<{ key: string; shift: boolean } | null>(null)
  const shown = tracking.path && fixes?.length ? fixes : null
  // The latest position unless playback has been moved somewhere else.
  const position = shown ? Math.min(tracking.playback ? (at ?? 0) : shown.length - 1, shown.length - 1) : 0
  const driver = shown?.[position]

  const first = firstMovableIndex(destinations)
  const end = movableEnd(destinations, route.settings.lockLast)

  const tracks = useMemo<MapTrack[]>(() => {
    const out: MapTrack[] = [
      {
        key: 'route',
        color: COLORS.line,
        line,
        pins: destinations.map((d, i) => ({
          key: String(d.id),
          lat: d.lat,
          lng: d.lng,
          text: d.isDepot ? undefined : String(i),
          label: d.alias,
          color: d.id === selectedId ? COLORS.selected : isReported(d) ? VISIT_COLORS[d.visitStatus] : COLORS.pending,
          raised: d.id === selectedId,
          draggable: !picking && !relocateBlocker(route, d),
        })),
      },
    ]
    if (shown && driver) {
      out.push({
        key: 'tracking',
        color: COLORS.tracked,
        width: 3,
        line: tracking.playback ? shown.slice(0, position + 1) : shown,
        pins: [{ key: DRIVER, lat: driver.lat, lng: driver.lng, label: 'Driver position', color: COLORS.tracked, vehicle: true }],
      })
    }
    return out
  }, [route, destinations, line, selectedId, picking, shown, driver, position, tracking.playback])
  // One breadcrumb for every few reports keeps them apart.
  const dots = useMemo(
    () => (shown && tracking.breadcrumbs ? shown.slice(0, position + 1).filter((_, i) => i % 3 === 0).map((f) => ({ lat: f.lat, lng: f.lng, color: COLORS.tracked })) : undefined),
    [shown, tracking.breadcrumbs, position],
  )

  const drop = (key: string, { lat, lng, shift, nearest }: Drop) => {
    const id = Number(key)
    if (!shift) return onRelocate(id, { lat, lng })
    const from = destinations.findIndex((d) => d.id === id)
    const to = destinations.findIndex((d) => String(d.id) === nearest)
    // Dropped on a fixed stop, it takes the closest place it may have.
    if (from >= first && from < end && to >= 0) onResequence(from, Math.min(Math.max(to, first), end - 1))
  }

  return (
    <>
      <MapView
        ref={ref}
        tracks={tracks}
        dots={dots}
        areas={areas}
        picking={picking}
        onPin={(key) => (key === DRIVER ? setAsked(true) : onSelect(Number(key)))}
        onPick={onPick}
        onDrag={setDrag}
        onDrop={drop}
      />
      {drag && (
        <p role="status" className="absolute top-3 left-1/2 -translate-x-1/2 rounded-md bg-slate-900 px-4 py-2 text-center whitespace-nowrap text-white shadow-lg">
          {drag.shift ? 'Changing sequence — release Shift to move the location' : 'Moving the location — hold Shift to change sequence'}
          <span className="block text-xs text-slate-300">Press Escape to cancel</span>
        </p>
      )}
      {tracking.path && fixes && fixes.length === 0 && (
        <p role="status" className="absolute bottom-8 left-1/2 -translate-x-1/2 rounded-md bg-slate-900 px-4 py-2 whitespace-nowrap text-white shadow-lg">
          No positions have been reported for this route
        </p>
      )}
      {shown && tracking.playback && <Playback fixes={shown} at={position} onChange={setAt} />}
      {asked && driver && (
        <section aria-label="Driver" className="absolute top-3 right-3 w-56 rounded-md bg-white p-3 shadow-lg">
          <div className="flex items-start justify-between gap-2">
            <b className="text-slate-900">{route.driver ?? 'Unassigned'}</b>
            <button type="button" aria-label="Close" onClick={() => setAsked(false)}><X className="size-4" /></button>
          </div>
          <p>Speed: {Math.round(driver.speedKmh)} km/h</p>
          <p>Time: {formatTime(driver.second / 60)}</p>
          <p>Lat: {driver.lat.toFixed(5)}</p>
          <p>Lng: {driver.lng.toFixed(5)}</p>
        </section>
      )}
    </>
  )
}
