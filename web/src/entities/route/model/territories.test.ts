import { describe, expect, it } from 'vitest'
import { centerOf, contains, nextColor, outline, parseKml, TERRITORY_COLORS } from './territories'
import type { Shape } from './types'

const square: Shape = { type: 'polygon', points: [{ lat: 0, lng: 0 }, { lat: 0, lng: 10 }, { lat: 10, lng: 10 }, { lat: 10, lng: 0 }] }
// A polygon with a notch: the point (5, 8) is in the notch, outside.
const notched: Shape = { type: 'polygon', points: [{ lat: 0, lng: 0 }, { lat: 0, lng: 10 }, { lat: 10, lng: 10 }, { lat: 5, lng: 6 }, { lat: 10, lng: 0 }] }

describe('what is in a territory', () => {
  it('knows the inside of a polygon, also one that is not convex', () => {
    expect(contains(square, { lat: 5, lng: 5 })).toBe(true)
    expect(contains(square, { lat: 11, lng: 5 })).toBe(false)
    expect(contains(square, { lat: 5, lng: -1 })).toBe(false)
    expect(contains(notched, { lat: 2, lng: 5 })).toBe(true)
    expect(contains(notched, { lat: 8, lng: 5 })).toBe(false)
  })

  it('takes a rectangle from any two opposite corners', () => {
    const rect: Shape = { type: 'rectangle', points: [{ lat: 29.8, lng: -95.3 }, { lat: 29.7, lng: -95.4 }] }
    expect(contains(rect, { lat: 29.75, lng: -95.35 })).toBe(true)
    expect(contains(rect, { lat: 29.69, lng: -95.35 })).toBe(false)
    expect(contains(rect, { lat: 29.75, lng: -95.29 })).toBe(false)
  })

  it('measures a circle in metres', () => {
    const circle: Shape = { type: 'circle', points: [{ lat: 29.76, lng: -95.36 }], radius: 1000 }
    expect(contains(circle, { lat: 29.76, lng: -95.36 })).toBe(true)
    expect(contains(circle, { lat: 29.768, lng: -95.36 })).toBe(true) // about 890 m
    expect(contains(circle, { lat: 29.772, lng: -95.36 })).toBe(false) // about 1330 m
  })
})

describe('drawing a territory', () => {
  it('draws a rectangle by its four corners and a circle as a ring that surrounds its centre', () => {
    const rect: Shape = { type: 'rectangle', points: [{ lat: 1, lng: 2 }, { lat: 3, lng: 4 }] }
    expect(outline(rect)).toEqual([{ lat: 1, lng: 2 }, { lat: 1, lng: 4 }, { lat: 3, lng: 4 }, { lat: 3, lng: 2 }])
    const circle: Shape = { type: 'circle', points: [{ lat: 30, lng: -95 }], radius: 2000 }
    const ring = outline(circle)
    expect(ring).toHaveLength(64)
    expect(contains({ type: 'polygon', points: ring }, { lat: 30, lng: -95 })).toBe(true)
    expect(Math.max(...ring.map((p) => p.lat)) - 30).toBeCloseTo(2000 / 111_000, 4)
  })

  it('puts the name in the middle', () => {
    expect(centerOf(square)).toEqual({ lat: 5, lng: 5 })
    expect(centerOf({ type: 'rectangle', points: [{ lat: 0, lng: 0 }, { lat: 2, lng: 4 }] })).toEqual({ lat: 1, lng: 2 })
    expect(centerOf({ type: 'circle', points: [{ lat: 7, lng: 8 }], radius: 5 })).toEqual({ lat: 7, lng: 8 })
  })

  it('gives each new territory the colour least used', () => {
    expect(nextColor([])).toBe(TERRITORY_COLORS[0])
    expect(nextColor([TERRITORY_COLORS[0].toUpperCase()])).toBe(TERRITORY_COLORS[1])
    expect(nextColor(TERRITORY_COLORS)).toBe(TERRITORY_COLORS[0])
  })
})

describe('a KML file', () => {
  const kml = `<?xml version="1.0"?><kml><Document>
    <Placemark><name><![CDATA[North & East]]></name><Polygon><outerBoundaryIs><LinearRing><coordinates>
      -95.4,29.7,0 -95.3,29.7,0 -95.3,29.8,0 -95.4,29.7,0
    </coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
    <Placemark><name>A line</name><LineString><coordinates>-95.4,29.7 -95.3,29.8</coordinates></LineString></Placemark>
    <Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>1,1 2,1 2,2 1,1</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
    <Placemark><name>Flat</name><Polygon><outerBoundaryIs><LinearRing><coordinates>1,1 2,1 1,1</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
  </Document></kml>`

  it('gives the polygons by name, the ring opened, and counts what it left out', () => {
    const { territories, skipped } = parseKml(kml)
    expect(skipped).toBe(2)
    expect(territories.map((t) => t.name)).toEqual(['North & East', 'Territory 3'])
    expect(territories[0].shape).toEqual({ type: 'polygon', points: [{ lat: 29.7, lng: -95.4 }, { lat: 29.7, lng: -95.3 }, { lat: 29.8, lng: -95.3 }] })
    expect(territories.map((t) => t.color)).toEqual([TERRITORY_COLORS[0], TERRITORY_COLORS[1]])
  })

  it('finds nothing in a text that is no KML', () => {
    expect(parseKml('hello')).toEqual({ territories: [], skipped: 0 })
  })
})
