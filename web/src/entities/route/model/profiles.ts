import { DEFAULT_SETTINGS, type Profile, type Route } from './types'

/** A profile with nothing set yet, as a new one starts. */
export const blankProfile = (): Profile => ({
  name: '',
  routePrefix: '',
  startMinutes: 9 * 60,
  facility: '',
  driver: '',
  vehicle: '',
  settings: DEFAULT_SETTINGS,
})

/** The settings form edits a route; a profile is shown to it as one that has no stops. */
export const profileAsRoute = (p: Profile, today: string): Route => ({
  id: '',
  name: p.name,
  date: today,
  startMinutes: p.startMinutes,
  createdAt: '',
  driver: p.driver || null,
  vehicle: p.vehicle || null,
  facility: p.facility || null,
  contract: null,
  customer: null,
  crew: null,
  equipment: [],
  custom: [],
  breaks: [],
  share: null,
  status: 'planned',
  dispatchedAt: null,
  locked: false,
  settings: p.settings,
  destinations: [],
})
