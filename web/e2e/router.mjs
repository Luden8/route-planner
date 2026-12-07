// A stand-in for OSRM with distances a test can work out. It knows the demo depot and
// everything east of longitude -94.9; the other points of the tests are off its map.
//  - Roads run north-south and east-west, 100 km to a degree, at 60 km/h.
//  - Latitude 30 is a river: crossing it costs an hour on a ferry, and no kilometres.
import { createServer } from 'node:http'

const DEPOT = { lat: 29.7648, lng: -95.3604 }
const known = (p) => p.lng > -94.9 || (Math.abs(p.lat - DEPOT.lat) < 1e-4 && Math.abs(p.lng - DEPOT.lng) < 1e-4)
const snap = (p) => ({ distance: known(p) ? 0 : 100_000 })
const metres = (a, b) => (Math.abs(a.lat - b.lat) + Math.abs(a.lng - b.lng)) * 100_000
const seconds = (a, b) => (metres(a, b) / 1000) * 60 + (a.lat > 30 !== b.lat > 30 ? 3600 : 0)

createServer((request, response) => {
  const [, service, , , list = ''] = new URL(request.url, 'http://router').pathname.split('/')
  const points = list.split(';').map((pair) => pair.split(',').map(Number)).map(([lng, lat]) => ({ lat, lng }))
  const body =
    service === 'table'
      ? {
          distances: points.map((a) => points.map((b) => metres(a, b))),
          durations: points.map((a) => points.map((b) => seconds(a, b))),
          sources: points.map(snap),
          destinations: points.map(snap),
        }
      : service === 'route'
        ? {
            // East first, then north: a corner the straight line does not have.
            routes: [{ legs: points.slice(1).map((b, i) => ({ steps: [{ geometry: { coordinates: [[points[i].lng, points[i].lat], [b.lng, points[i].lat], [b.lng, b.lat]] } }] })) }],
            waypoints: points.map(snap),
          }
        : {}
  response.writeHead(200, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(body))
}).listen(8182, '127.0.0.1')
