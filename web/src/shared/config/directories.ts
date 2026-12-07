// Fixed lists until the API has drivers, vehicles, facilities and contracts of its own.
export const DRIVERS = ['Driver 0001', 'Driver 0002', 'Driver 0003', 'Driver 0004']
export const VEHICLES = ['Vehicle 0001', 'Vehicle 0002', 'Vehicle 0003', 'Vehicle 0004']
export const FACILITIES = ['Facility 0001', 'Facility 0002']
export const CONTRACTS = ['Contract 0001', 'Contract 0002']
export const CUSTOMERS = ['Customer 0001', 'Customer 0002']
export const CREWS = ['Crew 0001', 'Crew 0002']
export const EQUIPMENT = ['Liftgate', 'Refrigeration', 'Pallet Jack', 'Ladder']

/** What each vehicle can carry; revenue is the target of one run. */
export const VEHICLE_CAPACITY: Record<string, { cube: number; pieces: number; weight: number; revenue: number }> = {
  'Vehicle 0001': { cube: 400, pieces: 70, weight: 5000, revenue: 2000 },
  'Vehicle 0002': { cube: 150, pieces: 12, weight: 1000, revenue: 1500 },
  'Vehicle 0003': { cube: 250, pieces: 30, weight: 2500, revenue: 1500 },
  'Vehicle 0004': { cube: 100, pieces: 20, weight: 800, revenue: 1000 },
}

/** The demo data is around Houston; routes have no time zone of their own yet. */
export const TIME_ZONE = 'America/Chicago'
