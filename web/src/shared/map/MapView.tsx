// A MapLibre map that draws tracks: a line with direction arrows and its pins.
// It knows nothing about routes; callers decide what a track and a pin mean.
import { LngLatBounds, MapLibreMap, Marker, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'

setWorkerUrl(workerUrl)

/** Free vector tiles, no API key: https://openfreemap.org */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'
const HOUSE =
  '<svg viewBox="0 0 24 24" class="size-4 fill-white"><path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z"/></svg>'

export interface MapHandle {
  fit: () => void
  zoom: (delta: number) => void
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
}

export interface MapTrack {
  key: string
  color: string
  /** Points of the line, empty to draw none. */
  line: { lat: number; lng: number }[]
  pins: MapPin[]
}

function linesOf(tracks: MapTrack[]) {
  return {
    type: 'FeatureCollection' as const,
    features: tracks
      .filter((t) => t.line.length > 1)
      .map((t) => ({
        type: 'Feature' as const,
        properties: { color: t.color },
        geometry: { type: 'LineString' as const, coordinates: t.line.map((p) => [p.lng, p.lat]) },
      })),
  }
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

export function MapView({ ref, tracks, arrows = true, picking = false, refit = '', onPin, onPick }: {
  ref?: Ref<MapHandle>
  tracks: MapTrack[]
  arrows?: boolean
  /** The next click on the map reports its point. */
  picking?: boolean
  /** The view fits all pins again when this changes. */
  refit?: string
  onPin?: (key: string) => void
  onPick?: (point: { lat: number; lng: number }) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markers = useRef<Marker[]>([])
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  // Latest props for listeners that are attached once.
  const latest = useRef({ tracks, picking, onPin, onPick })
  latest.current = { tracks, picking, onPin, onPick }

  const fit = (animate = true) => {
    const map = mapRef.current
    const pins = latest.current.tracks.flatMap((t) => t.pins)
    if (!map || pins.length === 0) return
    const bounds = new LngLatBounds()
    pins.forEach((p) => bounds.extend([p.lng, p.lat]))
    map.fitBounds(bounds, { padding: 60, maxZoom: 13, duration: animate ? 500 : 0 })
  }

  useImperativeHandle(ref, () => ({
    fit: () => fit(),
    zoom: (delta) => mapRef.current?.zoomTo(mapRef.current.getZoom() + delta),
  }))

  useEffect(() => {
    const map = new MapLibreMap({ container: container.current!, style: STYLE_URL, center: [-95.3604, 29.7648], zoom: 10 })
    mapRef.current = map
    map.on('load', () => {
      // The tile style ships its own 'arrow' sprite, so the name must be specific.
      map.addImage('route-arrow', arrowImage(), { pixelRatio: 2 })
      map.addSource('route', { type: 'geojson', data: linesOf([]) })
      map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 5 } })
      map.addLayer({ id: 'route-arrows', type: 'symbol', source: 'route', layout: { 'symbol-placement': 'line', 'symbol-spacing': 90, 'icon-image': 'route-arrow', 'icon-size': 1, 'icon-allow-overlap': true } })
      setReady(true)
      fit(false)
    })
    map.on('error', () => {
      if (!map.isStyleLoaded()) setFailed(true)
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
    markers.current = tracks.flatMap((track) =>
      track.pins.map((p) => {
        const element = document.createElement('div')
        const pin = document.createElement('button')
        pin.type = 'button'
        pin.setAttribute('aria-label', p.label)
        pin.title = p.label
        pin.className = 'grid h-6 min-w-7 cursor-pointer place-items-center rounded border border-white px-1 text-xs font-bold text-white shadow-md'
        if (p.raised) pin.classList.add('ring-2', 'ring-white')
        pin.style.backgroundColor = p.color
        if (p.text === undefined) pin.innerHTML = HOUSE
        else pin.textContent = p.text
        pin.addEventListener('click', (e) => {
          if (latest.current.picking) return
          e.stopPropagation()
          latest.current.onPin?.(p.key)
        })
        element.append(pin)
        element.style.zIndex = p.raised ? '2' : p.text === undefined ? '1' : '0'
        return new Marker({ element, anchor: 'bottom' }).setLngLat([p.lng, p.lat]).addTo(map)
      }),
    )
  }, [tracks])

  useEffect(() => {
    if (ready) mapRef.current?.getSource<GeoJSONSource>('route')?.setData(linesOf(tracks))
  }, [ready, tracks])

  useEffect(() => {
    if (ready) mapRef.current?.setLayoutProperty('route-arrows', 'visibility', arrows ? 'visible' : 'none')
  }, [ready, arrows])

  useEffect(() => {
    if (refit) fit()
  }, [refit])

  useEffect(() => {
    const canvas = mapRef.current?.getCanvas()
    if (canvas) canvas.style.cursor = picking ? 'crosshair' : ''
  }, [picking])

  return (
    <div className="absolute inset-0">
      <div ref={container} className="h-full w-full" />
      {failed && (
        <p className="absolute bottom-2 left-2 rounded bg-white px-3 py-1.5 text-red-700 shadow">Map tiles could not be loaded.</p>
      )}
    </div>
  )
}
