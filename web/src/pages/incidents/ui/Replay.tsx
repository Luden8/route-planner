import { Link2, LocateFixed, Pause, Play, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  INCIDENT_TYPES, REPLAY_SPEEDS, SEVERITY_COLORS, SEVERITY_LABELS, api, formatClock, formatSeconds, incidentsOf, parseIncidentId, positionAt, replayRate, replayWindow,
  type Fix, type Incident, type IncidentRules, type Route,
} from '@/entities/route'
import { formatDate, routeHref } from '@/shared/lib'
import { MapView, type MapHandle, type MapTrack } from '@/shared/map'
import { cx, inputClass } from '@/shared/ui'

const TICK = 100
const CAMERAS = { follow: 'Follow', overview: 'Overview', free: 'Free' } as const
type Camera = keyof typeof CAMERAS
const PATH = '#2563eb'

interface Loaded {
  route: Route
  fixes: Fix[]
  incident: Incident | null
}

/** The route, its positions, and the incident of the link, found again with today's rules. */
function useIncident(id: string, rules: IncidentRules) {
  const [state, setState] = useState<{ id: string; loaded?: Omit<Loaded, 'incident'>; failed?: true }>({ id })
  useEffect(() => {
    let current = true
    const parsed = parseIncidentId(id)
    if (!parsed) return setState({ id, failed: true })
    Promise.all([api.get(parsed.routeId), api.tracking(parsed.routeId)]).then(
      ([route, { points }]) => current && setState({ id, loaded: { route, fixes: points } }),
      () => current && setState({ id, failed: true }),
    )
    return () => {
      current = false
    }
  }, [id])
  const loaded = state.id === id ? state.loaded : undefined
  const incident = useMemo(() => (loaded ? (incidentsOf(loaded.route, loaded.fixes, rules).find((i) => i.id === id) ?? null) : null), [loaded, rules, id])
  return { loaded: loaded && { ...loaded, incident }, failed: state.id === id && !!state.failed, loading: state.id !== id || (!state.loaded && !state.failed) }
}

/** The moments around an incident played again on the map: the vehicle moves along its reported positions. */
export function Replay({ id, rules, onClose }: { id: string; rules: IncidentRules; onClose: () => void }) {
  const { loaded, failed, loading } = useIncident(id, rules)
  return (
    <div role="dialog" aria-modal="true" aria-label="Incident Replay" className="fixed inset-0 z-50 flex flex-col bg-white text-sm text-slate-700">
      <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
        <h2 className="mr-auto text-lg font-semibold text-slate-900">
          Incident Replay{loaded?.incident && <span className="ml-2 font-normal text-slate-500">{INCIDENT_TYPES[loaded.incident.type]} on {loaded.route.name}</span>}
        </h2>
        <button type="button" aria-label="Close replay" onClick={onClose} className="rounded p-1 hover:bg-slate-100"><X className="size-5" /></button>
      </header>
      {loading && <p className="p-6 text-slate-500">Loading…</p>}
      {failed && <p role="alert" className="p-6 text-red-700">This incident could not be loaded: the link is wrong or the route is gone.</p>}
      {loaded && !loaded.incident && <p role="alert" className="p-6 text-red-700">With the rules now in force, this incident is not found on the route.</p>}
      {loaded?.incident && <Player key={id} route={loaded.route} fixes={loaded.fixes} incident={loaded.incident} />}
    </div>
  )
}

function Player({ route, fixes, incident }: { route: Route; fixes: Fix[]; incident: Incident }) {
  const frame = useMemo(() => replayWindow(incident, fixes), [incident, fixes])
  const shown = useMemo(() => fixes.filter((f) => f.second >= frame.from && f.second <= frame.to), [fixes, frame])
  const [at, setAt] = useState(frame.from)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<(typeof REPLAY_SPEEDS)[number]>(1)
  const [slowMotion, setSlowMotion] = useState(true)
  const [camera, setCamera] = useState<Camera>('overview')
  const [copied, setCopied] = useState<'copied' | 'failed' | null>(null)
  const map = useRef<MapHandle>(null)
  const where = positionAt(fixes, at)!

  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => {
      setAt((a) => Math.min(frame.to, a + (replayRate(speed, a, incident, slowMotion) * TICK) / 1000))
    }, TICK)
    return () => clearInterval(timer)
  }, [playing, speed, slowMotion, incident, frame])
  useEffect(() => {
    if (playing && at >= frame.to) setPlaying(false)
  }, [playing, at, frame.to])
  useEffect(() => {
    if (camera === 'follow') map.current?.center(where)
  }, [camera, where.lat, where.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  const tracks = useMemo<MapTrack[]>(
    () => [
      {
        key: 'drive',
        color: PATH,
        line: shown,
        pins: [
          { key: 'incident', lat: incident.lat, lng: incident.lng, text: '!', label: `${INCIDENT_TYPES[incident.type]}, ${SEVERITY_LABELS[incident.severity]}`, color: SEVERITY_COLORS[incident.severity] },
          { key: 'vehicle', lat: where.lat, lng: where.lng, label: 'Vehicle', color: PATH, vehicle: true, caption: `${Math.round(where.speedKmh)} km/h` },
        ],
      },
    ],
    [shown, incident, where.lat, where.lng, where.speedKmh],
  )

  const toggle = () => {
    if (!playing && at >= frame.to) setAt(frame.from)
    setPlaying(!playing)
  }
  const copy = () =>
    navigator.clipboard.writeText(location.href).then(
      () => setCopied('copied'),
      () => setCopied('failed'),
    )
  const near = at >= incident.second && at <= incident.second + incident.duration

  return (
    <div className="flex min-h-0 flex-1">
      <aside aria-label="Incident" className="w-72 shrink-0 space-y-3 overflow-auto border-r border-slate-200 p-4">
        <div className="flex items-center gap-2">
          <span className="size-3 rounded-full" style={{ backgroundColor: SEVERITY_COLORS[incident.severity] }} />
          <p className="font-semibold text-slate-900">{INCIDENT_TYPES[incident.type]}</p>
          <span className="text-slate-500">{SEVERITY_LABELS[incident.severity]}</span>
        </div>
        <dl className="grid grid-cols-[6rem_1fr] gap-y-1">
          <dt className="text-slate-500">Occurred</dt><dd>{formatDate(route.date)} {formatClock(incident.second)}</dd>
          <dt className="text-slate-500">Duration</dt><dd>{formatSeconds(incident.duration)}</dd>
          <dt className="text-slate-500">Route</dt><dd><a href={routeHref(route.id)} className="hover:underline">{route.name}</a></dd>
          <dt className="text-slate-500">Driver</dt><dd>{route.driver ?? '–'}</dd>
          <dt className="text-slate-500">Vehicle</dt><dd>{route.vehicle ?? '–'}</dd>
        </dl>
        <div className="space-y-2">
          <button type="button" onClick={() => { setCamera('free'); setAt(incident.second); map.current?.center(incident) }} className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50">
            <LocateFixed className="size-4" />Jump to event
          </button>
          <button type="button" onClick={copy} className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50">
            <Link2 className="size-4" />Copy link
          </button>
          {copied && <p role="status" className={copied === 'copied' ? 'text-green-700' : 'text-red-700'}>{copied === 'copied' ? 'Link copied' : 'The link could not be copied; it is in the address bar.'}</p>}
        </div>
      </aside>
      <div className="relative min-w-0 flex-1">
        <MapView ref={map} tracks={tracks} refit={camera === 'overview' ? 'overview' : ''} />
        <div role="group" aria-label="Replay controls" className="absolute bottom-6 left-1/2 flex w-[40rem] max-w-[92%] -translate-x-1/2 flex-col gap-2 rounded-md bg-white p-3 shadow-lg">
          <div className="flex items-center gap-3">
            <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle} className="rounded p-1 hover:bg-slate-100">
              {playing ? <Pause className="size-5" /> : <Play className="size-5" />}
            </button>
            <input
              type="range"
              aria-label="Replay timeline"
              min={frame.from}
              max={frame.to}
              step={1}
              value={Math.round(at)}
              onChange={(e) => { setPlaying(false); setAt(Number(e.target.value)) }}
              className="min-w-0 flex-1 accent-brand-800"
            />
            <span aria-label="Replay time" className={cx('w-28 text-right whitespace-nowrap', near && 'font-semibold text-red-700')}>{formatClock(at)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5">Speed
              <select aria-label="Playback speed" className={cx(inputClass, 'w-auto py-1')} value={speed} onChange={(e) => setSpeed(Number(e.target.value) as typeof speed)}>
                {REPLAY_SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
              </select>
            </label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={slowMotion} onChange={(e) => setSlowMotion(e.target.checked)} />Incident Slow-Mo</label>
            <label className="ml-auto flex items-center gap-1.5">Camera
              <select aria-label="Camera" className={cx(inputClass, 'w-auto py-1')} value={camera} onChange={(e) => setCamera(e.target.value as Camera)}>
                {Object.entries(CAMERAS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <span aria-label="Replay speed of the vehicle" className="w-24 text-right">{Math.round(where.speedKmh)} km/h</span>
          </div>
        </div>
      </div>
    </div>
  )
}
