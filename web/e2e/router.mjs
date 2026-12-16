// A stand-in for OSRM with distances a test can work out. It knows the demo depot and
// everything east of longitude -94.9; the other points of the tests are off its map.
//  - Roads run north-south and east-west, 100 km to a degree, at 60 km/h.
//  - Latitude 30 is a river: crossing it costs an hour on a ferry, and no kilometres.
// It also stands in for Nominatim (/search), which knows:
//  - "<number> Known St": that house; the number moves it north.
//  - "<number> Vague Rd": only the street, not the house.
//  - "<number> Twin Ave": two houses, in Houston and in Pasadena.
//  - nothing else.
// And for VROOM (POST /): jobs go in the order given to the vehicles in turn, skipping a
// vehicle that has no room for the load or has all the jobs it may take; a pickup and its drop-off
// (a shipment) go to one vehicle together. Where vehicles start
// at different depots, a job goes to the nearest of those that have room.
import { createServer } from 'node:http'

const DEPOT = { lat: 29.7648, lng: -95.3604 }
const known = (p) => p.lng > -94.9 || (Math.abs(p.lat - DEPOT.lat) < 1e-4 && Math.abs(p.lng - DEPOT.lng) < 1e-4)
const snap = (p) => ({ distance: known(p) ? 0 : 100_000 })
const metres = (a, b) => (Math.abs(a.lat - b.lat) + Math.abs(a.lng - b.lng)) * 100_000
const seconds = (a, b) => (metres(a, b) / 1000) * 60 + (a.lat > 30 !== b.lat > 30 ? 3600 : 0)

function search(query) {
  const found = /^(\d+) (Known St|Vague Rd|Twin Ave)/i.exec(query)
  if (!found) return []
  const [, number, street] = found
  const place = (city, lng, house) => ({
    lat: String(29.77 + (Number(number) % 100) / 1000),
    lon: String(lng),
    display_name: `${street}, ${city}`,
    place_rank: house ? 30 : 26,
    address: { ...(house ? { house_number: number } : {}), road: street, city, 'ISO3166-2-lvl4': 'US-TX' },
  })
  if (/vague/i.test(street)) return [place('Houston', -95.38, false)]
  if (/twin/i.test(street)) return [place('Houston', -95.37, true), place('Pasadena', -95.21, true)]
  return [place('Houston', -95.36, true)]
}

function solve({ vehicles, jobs = [], shipments = [], matrices }) {
  const routes = vehicles.map((v) => ({ vehicle: v.id, load: [0, 0, 0], jobs: [] }))
  const apart = new Set(vehicles.map((v) => v.start_index)).size > 1
  let turn = 0
  // A shipment is two steps of one vehicle, the pickup first; a job is one.
  const things = [
    ...jobs.map((job) => ({ at: job.location_index, load: job.delivery, skills: job.skills ?? [], steps: [{ type: 'job', id: job.id }] })),
    ...shipments.map((s) => ({
      at: s.pickup.location_index,
      load: s.amount,
      skills: s.skills ?? [],
      steps: [{ type: 'pickup', id: s.pickup.id }, { type: 'delivery', id: s.delivery.id }],
    })),
  ]
  for (const thing of things) {
    const order = vehicles.map((_, tried) => (turn + tried) % vehicles.length)
    if (apart) order.sort((a, b) => matrices.car.distances[vehicles[a].start_index][thing.at] - matrices.car.distances[vehicles[b].start_index][thing.at])
    for (const i of order) {
      const route = routes[i]
      const fits = thing.skills.every((k) => (vehicles[i].skills ?? []).includes(k)) && route.jobs.length + thing.steps.length <= vehicles[i].max_tasks && thing.load.every((n, d) => route.load[d] + n <= vehicles[i].capacity[d])
      if (!fits) continue
      route.jobs.push(...thing.steps)
      route.load = route.load.map((n, d) => n + thing.load[d])
      turn = i + 1
      break
    }
  }
  return { code: 0, routes: routes.filter((r) => r.jobs.length).map((r) => ({ vehicle: r.vehicle, steps: r.jobs })) }
}

createServer((request, response) => {
  if (request.method === 'POST') {
    let text = ''
    request.on('data', (chunk) => (text += chunk))
    return request.on('end', () => {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(solve(JSON.parse(text))))
    })
  }
  const url = new URL(request.url, 'http://router')
  if (url.pathname === '/search') {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    return response.end(JSON.stringify(search(url.searchParams.get('q') ?? '')))
  }
  const [, service, , , list = ''] = url.pathname.split('/')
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
