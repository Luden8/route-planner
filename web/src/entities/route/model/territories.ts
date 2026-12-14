// Territories: which points are in an area, how an area is drawn, and areas read from a KML file.
import { distanceKm } from './math'
import type { NewTerritory, Shape, Territory } from './types'

export interface LatLng {
  lat: number
  lng: number
}

/** What a new territory can be coloured; the next one takes the colour least used. */
export const TERRITORY_COLORS = ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c', '#0891b2', '#ca8a04', '#db2777']

export function nextColor(used: string[]): string {
  const count = (color: string) => used.filter((u) => u.toLowerCase() === color).length
  return TERRITORY_COLORS.reduce((best, color) => (count(color) < count(best) ? color : best))
}

/** Whether the point is in the shape. A point on the edge may go either way. */
export function contains(shape: Shape, at: LatLng): boolean {
  const { points } = shape
  switch (shape.type) {
    case 'circle':
      return distanceKm(points[0], at) * 1000 <= (shape.radius ?? 0)
    case 'rectangle': {
      const [a, b] = points
      return at.lat >= Math.min(a.lat, b.lat) && at.lat <= Math.max(a.lat, b.lat) && at.lng >= Math.min(a.lng, b.lng) && at.lng <= Math.max(a.lng, b.lng)
    }
    case 'polygon': {
      // A ray to the east crosses an edge of the polygon an odd number of times from inside.
      let inside = false
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [p, q] = [points[i], points[j]]
        if (p.lat > at.lat !== q.lat > at.lat && at.lng < ((q.lng - p.lng) * (at.lat - p.lat)) / (q.lat - p.lat) + p.lng) inside = !inside
      }
      return inside
    }
  }
}

export const inTerritory = (t: Pick<Territory, 'shape'>, at: LatLng) => contains(t.shape, at)

/** The corners of what is drawn: a circle as a polygon of many sides. */
export function outline(shape: Shape): LatLng[] {
  const { points } = shape
  if (shape.type === 'polygon') return points
  if (shape.type === 'rectangle') {
    const [a, b] = points
    return [{ lat: a.lat, lng: a.lng }, { lat: a.lat, lng: b.lng }, { lat: b.lat, lng: b.lng }, { lat: b.lat, lng: a.lng }]
  }
  const [c] = points
  // One degree of latitude is about 111 km.
  const dLat = (shape.radius ?? 0) / 111_000
  const dLng = dLat / Math.cos((c.lat * Math.PI) / 180)
  return Array.from({ length: 64 }, (_, i) => ({ lat: c.lat + dLat * Math.sin((i / 32) * Math.PI), lng: c.lng + dLng * Math.cos((i / 32) * Math.PI) }))
}

/** A point to put the name at: the middle of what is drawn. */
export function centerOf(shape: Shape): LatLng {
  const corners = shape.type === 'circle' ? shape.points : outline(shape)
  if (shape.type === 'rectangle') {
    const [a, b] = shape.points
    return { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 }
  }
  return { lat: corners.reduce((n, p) => n + p.lat, 0) / corners.length, lng: corners.reduce((n, p) => n + p.lng, 0) / corners.length }
}

/** Metres between two points. */
export const metersBetween = (a: LatLng, b: LatLng) => distanceKm(a, b) * 1000

const text = (xml: string, tag: string) => {
  const found = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i').exec(xml)?.[1]
  return found?.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').trim()
}

/**
 * The polygons of a KML file, with the names of their placemarks. Only the outer boundary of a
 * polygon is read; lines, points and holes are left out and counted.
 */
export function parseKml(xml: string): { territories: NewTerritory[]; skipped: number } {
  const territories: NewTerritory[] = []
  let skipped = 0
  const placemarks = xml.match(/<Placemark[\s>][\s\S]*?<\/Placemark>/gi) ?? []
  placemarks.forEach((placemark, i) => {
    const ring = text(text(placemark, 'outerBoundaryIs') ?? '', 'coordinates')
    if (!ring) {
      skipped++
      return
    }
    const points = ring.split(/\s+/).flatMap((triple) => {
      const [lng, lat] = triple.split(',').map(Number)
      return Number.isFinite(lat) && Number.isFinite(lng) ? [{ lat, lng }] : []
    })
    // A ring is written closed: its last corner is the first again.
    if (points.length > 1 && points[0].lat === points.at(-1)!.lat && points[0].lng === points.at(-1)!.lng) points.pop()
    if (points.length < 3) {
      skipped++
      return
    }
    territories.push({ name: (text(placemark, 'name') || `Territory ${i + 1}`).slice(0, 200), color: nextColor(territories.map((t) => t.color)), shape: { type: 'polygon', points } })
  })
  return { territories, skipped }
}
