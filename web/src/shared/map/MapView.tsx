// A MapLibre map that draws tracks: a line with direction arrows and its pins.
// It knows nothing about routes; callers decide what a track and a pin mean.
import { LngLatBounds, MapLibreMap, Marker, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'

setWorkerUrl(workerUrl)

/** Free vector tiles, no API key: https://openfreemap.org */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'
/** Aerial photos of the USA, public domain, no API key: https://basemap.nationalmap.gov */
const IMAGERY_URL = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}'
const CAR =
  '<svg viewBox="0 0 24 24" class="size-4 fill-white"><path d="M18.9 6c-.2-.6-.8-1-1.4-1h-11c-.7 0-1.2.4-1.4 1L3 12v8c0 .6.5 1 1 1h1c.6 0 1-.4 1-1v-1h12v1c0 .5.4 1 1 1h1c.5 0 1-.4 1-1v-8l-2.1-6zM6.5 16c-.8 0-1.5-.7-1.5-1.5S5.7 13 6.5 13s1.5.7 1.5 1.5S7.3 16 6.5 16zm11 0c-.8 0-1.5-.7-1.5-1.5s.7-1.5 1.5-1.5 1.5.7 1.5 1.5-.7 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/></svg>'
const HOUSE =
  '<svg viewBox="0 0 24 24" class="size-4 fill-white"><path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z"/></svg>'

export interface MapHandle {
  fit: () => void
  zoom: (delta: number) => void
  /** Moves the view so that the point is in the middle, at once. */
  center: (point: { lat: number; lng: number }) => void
}

export interface MapPin {
  key: string
  lat: number
  lng: number
  /** Shown on the pin; a house icon when absent. */
  text?: string
  label: string
  color: string
  raised?: boolean
  /** A dot in the corner. */
  badge?: boolean
  /** Drawn as a vehicle instead of a numbered stop. */
  vehicle?: boolean
  /** A name written under the pin. */
  caption?: string
  draggable?: boolean
}

export interface MapDot {
  lat: number
  lng: number
  color: string
}

/** A circle on the ground, or a polygon given by its corners. */
export type MapArea =
  | { lat: number; lng: number; meters: number; color: string }
  | { ring: { lat: number; lng: number }[]; color: string }

/** Where a dragged pin was let go. */
export interface Drop {
  lat: number
  lng: number
  /** Shift was held. */
  shift: boolean
  /** The other pin closest to the place, by what is on screen. */
  nearest: string | null
}

export interface MapTrack {
  key: string
  color: string
  /** Points of the line, empty to draw none. */
  line: { lat: number; lng: number }[]
  pins: MapPin[]
  width?: number
}

function linesOf(tracks: MapTrack[]) {
  return {
    type: 'FeatureCollection' as const,
    features: tracks
      .filter((t) => t.line.length > 1)
      .map((t) => ({
        type: 'Feature' as const,
        properties: { color: t.color, width: t.width ?? 5 },
        geometry: { type: 'LineString' as const, coordinates: t.line.map((p) => [p.lng, p.lat]) },
      })),
  }
}

function dotsOf(dots: MapDot[]) {
  return {
    type: 'FeatureCollection' as const,
    features: dots.map((d) => ({ type: 'Feature' as const, properties: { color: d.color }, geometry: { type: 'Point' as const, coordinates: [d.lng, d.lat] } })),
  }
}

function areasOf(areas: MapArea[]) {
  return {
    type: 'FeatureCollection' as const,
    features: areas.map((a) => {
      if ('ring' in a) {
        const ring = a.ring.map((p) => [p.lng, p.lat])
        return { type: 'Feature' as const, properties: { color: a.color }, geometry: { type: 'Polygon' as const, coordinates: [[...ring, ring[0]]] } }
      }
      // A circle in metres as a polygon: one degree of latitude is about 111 km.
      const lat = a.meters / 111_000
      const lng = lat / Math.cos((a.lat * Math.PI) / 180)
      const ring = Array.from({ length: 33 }, (_, i) => [a.lng + lng * Math.cos((i / 16) * Math.PI), a.lat + lat * Math.sin((i / 16) * Math.PI)])
      return { type: 'Feature' as const, properties: { color: a.color }, geometry: { type: 'Polygon' as const, coordinates: [ring] } }
    }),
  }
}

/** The four points that bound a circle on the ground. */
function areaCorners(a: { lat: number; lng: number; meters: number }) {
  const lat = a.meters / 111_000
  const lng = lat / Math.cos((a.lat * Math.PI) / 180)
  return [{ lat: a.lat + lat, lng: a.lng + lng }, { lat: a.lat - lat, lng: a.lng - lng }]
}

function arrowImage() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 32
  const ctx = canvas.getContext('2d')!
  ctx.scale(2, 2)
  // Filled arrowhead with a white edge: readable on the line and on any tile colour.
  ctx.fillStyle = '#1e293b'
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(3, 2)
  ctx.lineTo(14, 8)
  ctx.lineTo(3, 14)
  ctx.lineTo(6, 8)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  return ctx.getImageData(0, 0, 32, 32)
}

// Stable, so that an absent overlay is not redrawn on every render.
const NO_DOTS: MapDot[] = []
const NO_AREAS: MapArea[] = []

export function MapView({ ref, tracks, dots = NO_DOTS, areas = NO_AREAS, satellite = false, arrows = true, picking = false, refit = '', follow = false, onPin, onPick, onDrag, onDrop }: {
  ref?: Ref<MapHandle>
  tracks: MapTrack[]
  dots?: MapDot[]
  areas?: MapArea[]
  satellite?: boolean
  arrows?: boolean
  /** The next click on the map reports its point. */
  picking?: boolean
  /** The view fits all pins again when this changes. */
  refit?: string
  /** It also fits again when a vehicle gets out of sight, until the map is moved by hand. */
  follow?: boolean
  onPin?: (key: string) => void
  onPick?: (point: { lat: number; lng: number }) => void
  /** A pin is being dragged; null when it is let go or the drag is cancelled with Escape. */
  onDrag?: (drag: { key: string; shift: boolean } | null) => void
  onDrop?: (key: string, drop: Drop) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markers = useRef<Marker[]>([])
  const byHand = useRef(false)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  // Latest props for listeners that are attached once.
  const latest = useRef({ tracks, areas, picking, onPin, onPick, onDrag, onDrop })
  latest.current = { tracks, areas, picking, onPin, onPick, onDrag, onDrop }

  const fit = (animate = true) => {
    const map = mapRef.current
    const pins = latest.current.tracks.flatMap((t) => t.pins)
    if (!map || pins.length === 0) return
    byHand.current = false
    const bounds = new LngLatBounds()
    pins.forEach((p) => bounds.extend([p.lng, p.lat]))
    // What is drawn on the ground has to be in view too, not only its pins.
    for (const area of latest.current.areas) {
      const corners = ('ring' in area ? area.ring : areaCorners(area)).map((p) => [p.lng, p.lat] as [number, number])
      corners.forEach((c) => bounds.extend(c))
    }
    map.fitBounds(bounds, { padding: 60, maxZoom: 13, duration: animate ? 500 : 0 })
  }

  useImperativeHandle(ref, () => ({
    fit: () => fit(),
    zoom: (delta) => mapRef.current?.zoomTo(mapRef.current.getZoom() + delta),
    center: ({ lat, lng }) => mapRef.current?.jumpTo({ center: [lng, lat] }),
  }))

  useEffect(() => {
    const map = new MapLibreMap({ container: container.current!, style: STYLE_URL, center: [-95.3604, 29.7648], zoom: 10 })
    mapRef.current = map
    map.on('load', () => {
      // The tile style ships its own 'arrow' sprite, so the name must be specific.
      map.addImage('route-arrow', arrowImage(), { pixelRatio: 2 })
      map.addSource('imagery', { type: 'raster', tiles: [IMAGERY_URL], tileSize: 256, maxzoom: 16, attribution: 'USGS The National Map' })
      map.addLayer({ id: 'imagery', type: 'raster', source: 'imagery', layout: { visibility: 'none' } })
      map.addSource('areas', { type: 'geojson', data: areasOf([]) })
      map.addLayer({ id: 'areas', type: 'fill', source: 'areas', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.2 } })
      map.addLayer({ id: 'areas-edge', type: 'line', source: 'areas', paint: { 'line-color': ['get', 'color'], 'line-width': 1 } })
      map.addSource('route', { type: 'geojson', data: linesOf([]) })
      map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'] } })
      map.addLayer({ id: 'route-arrows', type: 'symbol', source: 'route', layout: { 'symbol-placement': 'line', 'symbol-spacing': 90, 'icon-image': 'route-arrow', 'icon-size': 1, 'icon-allow-overlap': true } })
      map.addSource('dots', { type: 'geojson', data: dotsOf([]) })
      map.addLayer({ id: 'dots', type: 'circle', source: 'dots', paint: { 'circle-color': ['get', 'color'], 'circle-radius': 4, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } })
      setReady(true)
      fit(false)
    })
    map.on('error', () => {
      if (!map.isStyleLoaded()) setFailed(true)
    })
    // Only what a person does carries the event that caused it.
    map.on('movestart', (e) => {
      if (e.originalEvent) byHand.current = true
    })
    map.on('click', (e) => {
      if (latest.current.picking) latest.current.onPick?.({ lat: e.lngLat.lat, lng: e.lngLat.lng })
    })
    const resize = new ResizeObserver(() => map.resize())
    resize.observe(container.current!)
    return () => {
      resize.disconnect()
      map.remove()
      mapRef.current = null
      setReady(false)
    }
  }, [])

  // Markers do not depend on the tile style, so they show up even if tiles fail to load.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    markers.current.forEach((m) => m.remove())
    // A drag cut short by new tracks must not leave its listeners and hint behind.
    const releases: (() => void)[] = []
    markers.current = tracks.flatMap((track) =>
      track.pins.map((p) => {
        const element = document.createElement('div')
        const pin = document.createElement('button')
        pin.type = 'button'
        pin.setAttribute('aria-label', p.label)
        pin.title = p.label
        pin.className = p.vehicle
          ? 'relative grid size-7 cursor-pointer place-items-center rounded-full border-2 border-white shadow-md'
          : 'relative grid h-6 min-w-7 cursor-pointer place-items-center rounded border border-white px-1 text-xs font-bold text-white shadow-md'
        if (p.raised) pin.classList.add('ring-2', 'ring-white')
        pin.style.backgroundColor = p.color
        if (p.vehicle) pin.innerHTML = CAR
        else if (p.text === undefined) pin.innerHTML = HOUSE
        else pin.textContent = p.text
        if (p.badge) {
          const badge = document.createElement('span')
          badge.dataset.badge = ''
          badge.className = 'absolute -top-1.5 -right-1.5 size-3 rounded-full border border-white bg-amber-400'
          pin.append(badge)
        }
        if (p.caption) {
          const caption = document.createElement('span')
          caption.className = 'absolute top-full left-1/2 mt-0.5 -translate-x-1/2 rounded bg-white px-1.5 text-xs font-semibold whitespace-nowrap text-slate-900 shadow'
          caption.textContent = p.caption
          pin.append(caption)
        }
        // The click that ends a drag must not count as one.
        let dragged = false
        pin.addEventListener('click', (e) => {
          if (latest.current.picking || dragged) return
          e.stopPropagation()
          latest.current.onPin?.(p.key)
        })
        element.append(pin)
        element.style.zIndex = p.vehicle ? '3' : p.raised ? '2' : p.text === undefined ? '1' : '0'
        const marker = new Marker({ element, anchor: p.vehicle ? 'center' : 'bottom', draggable: !!p.draggable }).setLngLat([p.lng, p.lat]).addTo(map)
        if (p.draggable) {
          let shift = false
          let cancelled = false
          const report = () => latest.current.onDrag?.(cancelled ? null : { key: p.key, shift })
          const key = (e: KeyboardEvent) => {
            if (e.key === 'Escape') cancelled = true
            else if (e.key === 'Shift') shift = e.type === 'keydown'
            else return
            report()
          }
          pin.addEventListener('pointerdown', (e) => {
            dragged = false
            shift = e.shiftKey
          })
          marker.on('dragstart', () => {
            dragged = true
            cancelled = false
            window.addEventListener('keydown', key)
            window.addEventListener('keyup', key)
            report()
          })
          const release = () => {
            window.removeEventListener('keydown', key)
            window.removeEventListener('keyup', key)
            latest.current.onDrag?.(null)
          }
          releases.push(() => dragged && release())
          marker.on('dragend', () => {
            release()
            const at = marker.getLngLat()
            // Back to where it was: the caller moves it by changing the tracks.
            marker.setLngLat([p.lng, p.lat])
            if (cancelled) return
            const here = map.project(at)
            const gap = (other: MapPin) => {
              const there = map.project([other.lng, other.lat])
              return Math.hypot(there.x - here.x, there.y - here.y)
            }
            const others = latest.current.tracks.flatMap((t) => t.pins).filter((other) => other.key !== p.key && !other.vehicle)
            const nearest = others.sort((a, b) => gap(a) - gap(b))[0]?.key ?? null
            latest.current.onDrop?.(p.key, { lat: at.lat, lng: at.lng, shift, nearest })
          })
        }
        return marker
      }),
    )
    return () => releases.forEach((release) => release())
  }, [tracks])

  useEffect(() => {
    if (ready) mapRef.current?.getSource<GeoJSONSource>('route')?.setData(linesOf(tracks))
  }, [ready, tracks])

  useEffect(() => {
    if (ready) mapRef.current?.getSource<GeoJSONSource>('dots')?.setData(dotsOf(dots))
  }, [ready, dots])

  useEffect(() => {
    if (ready) mapRef.current?.getSource<GeoJSONSource>('areas')?.setData(areasOf(areas))
  }, [ready, areas])

  useEffect(() => {
    if (ready) mapRef.current?.setLayoutProperty('imagery', 'visibility', satellite ? 'visible' : 'none')
  }, [ready, satellite])

  useEffect(() => {
    if (ready) mapRef.current?.setLayoutProperty('route-arrows', 'visibility', arrows ? 'visible' : 'none')
  }, [ready, arrows])

  useEffect(() => {
    if (refit) fit()
  }, [refit])

  useEffect(() => {
    const map = mapRef.current
    if (!follow || byHand.current || !map) return
    const { clientWidth: width, clientHeight: height } = map.getContainer()
    // Before the edge itself: the name under a vehicle and the credits of the map need room.
    // Fitting leaves more than this around every pin, so it cannot set itself off again.
    const leaving = (p: MapPin) => {
      const { x, y } = map.project([p.lng, p.lat])
      return x < 40 || x > width - 40 || y < 30 || y > height - 50
    }
    if (tracks.some((t) => t.pins.some((p) => p.vehicle && leaving(p)))) fit()
  }, [follow, tracks])

  useEffect(() => {
    const canvas = mapRef.current?.getCanvas()
    if (canvas) canvas.style.cursor = picking ? 'crosshair' : ''
  }, [picking])

  return (
    // The attributes say what is on the canvas, which nothing else can.
    <div
      className="absolute inset-0"
      data-map
      data-lines={tracks.filter((t) => t.line.length > 1).length}
      data-points={tracks.reduce((n, t) => n + t.line.length, 0)}
      data-dots={dots.length}
      data-areas={areas.length}
      data-basemap={satellite ? 'satellite' : 'streets'}
    >
      <div ref={container} className="h-full w-full" />
      {failed && (
        <p className="absolute bottom-2 left-2 rounded bg-white px-3 py-1.5 text-red-700 shadow">Map tiles could not be loaded.</p>
      )}
    </div>
  )
}
