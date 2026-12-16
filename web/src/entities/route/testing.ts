// Test data only: the application gets routes from the API. The Go seed produces the same
// (server/internal/demo). Deterministic for a given "today".

import { addDays } from '@/shared/lib'
import { buildSchedule, optimizeOrder } from './model/math'
import { DEFAULT_SETTINGS, type Destination, type Route, type RouteStatus, type StopType } from './model/types'

// The names of the demo data, as in server/internal/demo.
const DRIVERS = ['Driver 0001', 'Driver 0002', 'Driver 0003', 'Driver 0004']
const VEHICLES = ['Vehicle 0001', 'Vehicle 0002', 'Vehicle 0003', 'Vehicle 0004']
const FACILITIES = ['Facility 0001', 'Facility 0002']
const CONTRACTS = ['Contract 0001', 'Contract 0002']
const CUSTOMERS = ['Customer 0001', 'Customer 0002']
const CREWS = ['Crew 0001', 'Crew 0002']
const DEPOT = { lat: 29.7648, lng: -95.3604 }
const STREETS = ['Main St', 'Westheimer Rd', 'Kirby Dr', 'Bellaire Blvd', 'Airline Dr', 'Telephone Rd', 'Lockwood Dr', 'Fondren Rd', 'Antoine Dr', 'Wayside Dr']
const TYPES: StopType[] = ['DELIVERY', 'DELIVERY', 'DELIVERY', 'PICKUP', 'SERVICE']

function random(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

export function createDepot(id: number): Destination {
  return { ...createDestination(id, 'Start', '315 N Main St, Houston, TX 77002', DEPOT.lat, DEPOT.lng), isDepot: true, serviceSeconds: 0 }
}

export function createDestination(id: number, alias: string, address: string, lat: number, lng: number): Destination {
  const tail = String(id % 10000).padStart(4, '0')
  return {
    id: id,
    alias,
    address,
    isDepot: false,
    lat,
    lng,
    stopType: 'DELIVERY',
    visitStatus: 'pending',
    timeWindows: [],
    notes: [],
    proofs: [],
    serviceSeconds: 300,
    priority: 1,
    pair: '',
    skills: [],
    trackingNumber: `TRK${id}`,
    orderNo: `Order ${tail}`,
    invoiceNo: `Invoice ${tail}`,
    referenceNo: `Ref ${tail}`,
    revenue: 100,
    cost: 50,
    cube: 10,
    pieces: 1,
    weight: 10,
    serviceType: id % 2 === 0 ? 'Residential' : 'Retail',
    serviceCode: `Code ${tail}`,
    customerName: `Customer ${tail}`,
    phone: `+1 713 555 ${tail}`,
    email: `customer${tail}@example.com`,
    custom: [],
    arrivedAt: null,
    departedAt: null,
  }
}

/** Windows, an outcome and a note for some stops, chosen by id. */
function withVisit(d: Destination, reported: boolean, date: string): Destination {
  return {
    ...d,
    visitStatus: !reported ? 'pending' : d.id % 17 === 0 ? 'failed' : d.id % 23 === 0 ? 'skipped' : 'done',
    timeWindows:
      d.id % 11 === 0 ? [{ from: 600, to: 1080 }]
      : d.id % 13 === 0 ? [{ from: 540, to: 720 }]
      : d.id % 29 === 0 ? [{ from: 480, to: 600 }, { from: 780, to: 1020 }]
      : [],
    notes: d.id % 19 === 0 ? [{ id: 1, text: 'Call the customer before arrival', createdAt: `${addDays(date, -1)}T12:00:00Z` }] : [],
  }
}

/** When the driver came and left, a few minutes off the plan. */
function withTimes(route: Route): Route {
  const plan = buildSchedule(route)
  const clamp = (v: number) => Math.min(Math.max(v, 0), 24 * 60 - 1)
  return {
    ...route,
    destinations: route.destinations.map((d, i) => {
      if (d.isDepot || (d.visitStatus !== 'done' && d.visitStatus !== 'failed')) return d
      const arrivedAt = clamp(plan.arrivals[i] + (d.id % 7) - 3)
      return { ...d, arrivedAt, departedAt: clamp(arrivedAt + Math.max(1, Math.round(plan.service[i]) + (d.id % 5) - 2)) }
    }),
  }
}

export function createMockRoutes(today: string, total = 25): Route[] {
  const next = random(42)
  const routes: Route[] = []
  // Days from three ahead backwards until the requested number of routes is reached.
  const days: { offset: number; count: number }[] = []
  for (let offset = 3, left = total; left > 0; offset--) {
    const perDay = total <= 25 ? (offset === 0 ? 4 : 3) : Math.max(4, Math.ceil(total / 40))
    days.push({ offset, count: Math.min(perDay, left) })
    left -= perDay
  }
  let number = 0
  let destinationId = 1000

  for (const { offset, count } of days.reverse()) {
    for (let i = 0; i < count; i++) {
      number++
      const date = addDays(today, offset)
      const status: RouteStatus =
        offset > 0 ? 'planned' : offset < 0 ? 'completed' : i < 2 ? 'started' : i === 2 ? 'paused' : 'planned'
      const stops = 9 + Math.floor(next() * 7)
      const destinations = [createDepot(destinationId++)]
      for (let k = 1; k <= stops; k++) {
        const lat = DEPOT.lat + (next() - 0.5) * 0.26
        const lng = DEPOT.lng + (next() - 0.5) * 0.34
        const address = `${100 + Math.floor(next() * 9800)} ${STREETS[Math.floor(next() * STREETS.length)]}, Houston, TX`
        destinations.push({
          ...createDestination(destinationId++, `Destination ${k}`, address, lat, lng),
          stopType: TYPES[Math.floor(next() * TYPES.length)],
        })
      }
      const ordered = optimizeOrder(destinations, true).map((d, k) =>
        d.isDepot ? d : { ...d, alias: `Destination ${k}` },
      )
      const visitedUpTo = status === 'completed' ? ordered.length : status === 'planned' ? 0 : 3 + Math.floor(next() * 4)
      const unassigned = status === 'planned' && i > 0
      routes.push(withTimes({
        id: `r${number}`,
        name: `Last Mile Optimized Route ${String(number).padStart(4, '0')}`,
        date,
        startMinutes: 9 * 60 + i * 15,
        createdAt: `${addDays(date, -2)}T${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`,
        driver: unassigned ? null : DRIVERS[(number + i) % DRIVERS.length],
        vehicle: unassigned ? null : VEHICLES[(number + i) % VEHICLES.length],
        facility: FACILITIES[number % FACILITIES.length],
        contract: CONTRACTS[number % CONTRACTS.length],
        customer: CUSTOMERS[number % CUSTOMERS.length],
        crew: unassigned ? null : CREWS[number % CREWS.length],
        equipment: number % 3 === 0 ? ['Liftgate'] : [],
        custom: [],
        breaks: number % 5 === 0 ? [{ type: 'elapsed', after: 180, minutes: 30, repeats: 1 }] : [],
        share: null,
        status,
        dispatchedAt: status === 'planned' ? null : addDays(date, -1),
        // Someone locks routes once they are over; dispatching does not.
        locked: status === 'completed',
        settings: { ...DEFAULT_SETTINGS },
        destinations: ordered.map((d, k) => (d.isDepot ? d : withVisit(d, k < visitedUpTo, date))),
      }))
    }
  }
  return routes.reverse()
}
