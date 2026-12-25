// Calls of api/openapi.yaml.
import { request } from '@/shared/api'
import type { RouteEdit } from '../model/rules'
import type { ActivityEvent, RecurrenceInput, Contact, NewContact, NewOrder, NewTerritory, Order, Territory, Depot, Destination, Directory, DriverAlerts, GeofenceSettings, NotificationRecord, NotificationSettings, RatingRecord, SurveyPage, SurveySettings, TrackedOrder, TrackingPageSettings, DirectoryKind, Fix, LiveRoute, Insertion, Place, PlannedRoute, Profile, ProofKind, Route, RouteEvent, RouteStatus, ServiceRule, Vehicle, VisitStatus } from '../model/types'

export type RoutePatch = Omit<RouteEdit, 'destinations'>
/** `after` puts the stop right after another one and keeps the order. */
export type NewStop = Pick<Destination, 'alias' | 'address' | 'lat' | 'lng' | 'contactId' | 'orderId'> & { after?: number; details?: StopPatch }
export type StopPatch = Partial<Omit<Destination, 'id' | 'contactId' | 'orderId' | 'isDepot' | 'visitStatus' | 'notes' | 'proofs' | 'arrivedAt' | 'departedAt'>>
/** Absent keeps a reported time, null clears it. */
export type VisitTimes = Partial<Pick<Destination, 'arrivedAt' | 'departedAt'>>
/** A destination of a file, with whatever else the file knew about it. */
export interface ImportStop extends Pick<Destination, 'alias' | 'address' | 'lat' | 'lng' | 'contactId' | 'orderId'> {
  details?: StopPatch
  note?: string
}
export interface PlanRequest {
  name: string
  date: string
  startMinutes: number
  endMinutes: number
  /** `depot` is a position in `depots`; left out, the vehicle starts at the start of new routes. */
  vehicles: { vehicle: string; driver: string | null; depot?: number }[]
  /** More places to start from than the start of new routes. */
  depots?: Depot[]
  stops: ImportStop[]
  /** Spread the destinations over all vehicles. */
  balance: boolean
  roundTrip: boolean
  /** The profile whose settings the routes start with. */
  profile?: string
  /** Only show the plan. */
  dryRun: boolean
}
export interface Plan {
  routes: PlannedRoute[]
  /** The new routes. */
  created: Route[]
  left: { stop: number; reason: string }[]
}
export type BulkAction = 'update' | 'dispatch' | 'duplicate' | 'remove' | 'optimize' | 'reverse' | 'merge' | 'refresh'

export interface BulkResult {
  routes: Route[]
  removed: string[]
  skipped: { id: string; reason: string }[]
}

const at = (id: string) => `/routes/${encodeURIComponent(id)}`

export const api = {
  list: () => request<Route[]>('GET', '/routes'),
  templates: () => request<Route[]>('GET', '/templates'),
  sendMessage: (id: string, text: string) => request<Route>('POST', `${at(id)}/messages`, { text }),
  createTemplate: (id: string, name: string) => request<Route>('POST', `${at(id)}/template`, { name }),
  removeTemplate: (id: string) => request<void>('DELETE', `/templates/${encodeURIComponent(id)}`),
  setRecurrence: (id: string, input: RecurrenceInput) => request<Route>('PUT', `/templates/${encodeURIComponent(id)}/recurrence`, input),
  makeFromTemplate: (id: string) => request<Route[]>('POST', `/templates/${encodeURIComponent(id)}/routes`),
  live: () => request<LiveRoute[]>('GET', '/live'),
  geometry: (id: string) => request<{ points: { lat: number; lng: number }[] }>('GET', `${at(id)}/geometry`),
  // A driver's phone has its own endpoints, which give only the driver's routes.
  driver: {
    routes: () => request<Route[]>('GET', '/driver/routes'),
    status: (id: string, status: RouteStatus) => request<Route>('PUT', `/driver${at(id)}/status`, { status }),
    visit: (id: string, stopId: number, status: VisitStatus, times?: VisitTimes) =>
      request<Route>('PUT', `/driver${at(id)}/stops/${stopId}/visit`, { status, ...times }),
    note: (id: string, stopId: number, text: string) => request<Route>('POST', `/driver${at(id)}/stops/${stopId}/notes`, { text }),
    track: (id: string, points: Fix[]) => request<void>('POST', `/driver${at(id)}/tracking`, { points }),
    /** data is the picture in base64. */
    proof: (id: string, stopId: number, proof: { kind: ProofKind; by?: string; key: string; data: string }) =>
      request<Route>('POST', `/driver${at(id)}/stops/${stopId}/proofs`, proof),
    pictureUrl: (id: string, proofId: number) => `/api/v1/driver${at(id)}/proofs/${proofId}`,
  },
  pictureUrl: (id: string, proofId: number) => `/api/v1${at(id)}/proofs/${proofId}`,
  removeProof: (id: string, proofId: number) => request<Route>('DELETE', `${at(id)}/proofs/${proofId}`),
  sharedGeometry: (token: string) => request<{ points: { lat: number; lng: number }[] }>('GET', `/shared/${encodeURIComponent(token)}/geometry`),
  get: (id: string) => request<Route>('GET', at(id)),
  contacts: () => request<Contact[]>('GET', '/contacts'),
  addContacts: (contacts: NewContact[]) => request<Contact[]>('POST', '/contacts', { contacts }),
  editContact: (id: number, contact: NewContact) => request<Contact>('PUT', `/contacts/${id}`, contact),
  removeContacts: (ids: number[]) => request<void>('POST', '/contacts/remove', { ids }),
  orders: () => request<Order[]>('GET', '/orders'),
  addOrders: (orders: NewOrder[]) => request<Order[]>('POST', '/orders', { orders }),
  editOrder: (id: number, order: NewOrder) => request<Order>('PUT', `/orders/${id}`, order),
  removeOrders: (ids: number[]) => request<void>('POST', '/orders/remove', { ids }),
  changeOrders: (ids: number[], action: 'reschedule' | 'cancel' | 'restore', scheduledFor?: string) => request<Order[]>('POST', '/orders/bulk', { ids, action, scheduledFor }),
  territories: () => request<Territory[]>('GET', '/territories'),
  addTerritories: (territories: NewTerritory[]) => request<Territory[]>('POST', '/territories', { territories }),
  editTerritory: (id: number, territory: NewTerritory) => request<Territory>('PUT', `/territories/${id}`, territory),
  removeTerritories: (ids: number[]) => request<void>('POST', '/territories/remove', { ids }),
  directory: () => request<Directory>('GET', '/directory'),
  setDepot: (depot: Depot) => request<Directory>('PUT', '/directory/depot', depot),
  clearDepot: () => request<Directory>('DELETE', '/directory/depot'),
  setAlerts: (alerts: DriverAlerts) => request<Directory>('PUT', '/directory/alerts', alerts),
  setGeofences: (settings: GeofenceSettings) => request<Directory>('PUT', '/directory/geofences', settings),
  setNotifications: (settings: NotificationSettings) => request<Directory>('PUT', '/directory/notifications', settings),
  setTrackingPage: (settings: TrackingPageSettings) => request<Directory>('PUT', '/directory/tracking-page', settings),
  setSurvey: (settings: SurveySettings) => request<Directory>('PUT', '/directory/survey', settings),
  ratings: (from: string, to: string) => request<RatingRecord[]>('GET', `/ratings?from=${from}&to=${to}`),
  ratingPage: (number: string) => request<SurveyPage>('GET', `/track/${encodeURIComponent(number)}/survey`),
  rate: (number: string, score: number, comment: string) => request<SurveyPage>('PUT', `/track/${encodeURIComponent(number)}/survey`, { score, comment }),
  /** Open to anybody who has the number. */
  tracked: (number: string) => request<TrackedOrder>('GET', `/track/${encodeURIComponent(number)}`),
  trackedPhotoUrl: (number: string, proofId: number) => `/api/v1/track/${encodeURIComponent(number)}/photos/${proofId}`,
  notifications: (from: string, to: string) => request<NotificationRecord[]>('GET', `/notifications?from=${from}&to=${to}`),
  addEntry: (kind: DirectoryKind, entry: { name: string }) => request<Directory>('POST', `/directory/${kind}`, entry),
  setCapacity: (vehicle: Vehicle) => request<Directory>('PUT', `/directory/vehicles/${encodeURIComponent(vehicle.name)}`, vehicle),
  setSkills: (kind: 'drivers' | 'vehicles', name: string, skills: string[]) =>
    request<Directory>('PUT', `/directory/${kind}/${encodeURIComponent(name)}/skills`, { skills }),
  addServiceRule: (rule: ServiceRule) => request<Directory>('POST', '/service-rules', rule),
  saveServiceRule: (name: string, rule: ServiceRule) => request<Directory>('PUT', `/service-rules/${encodeURIComponent(name)}`, rule),
  removeServiceRule: (name: string) => request<Directory>('DELETE', `/service-rules/${encodeURIComponent(name)}`),
  applyServiceRules: (id: string) => request<Route>('POST', `${at(id)}/service-rules`),
  addProfile: (profile: Profile) => request<Directory>('POST', '/profiles', profile),
  saveProfile: (name: string, profile: Profile) => request<Directory>('PUT', `/profiles/${encodeURIComponent(name)}`, profile),
  setDefaultProfile: (name: string) => request<Directory>('PUT', `/profiles/${encodeURIComponent(name)}/default`),
  removeProfile: (name: string) => request<Directory>('DELETE', `/profiles/${encodeURIComponent(name)}`),
  removeEntry: (kind: DirectoryKind, name: string) => request<Directory>('DELETE', `/directory/${kind}/${encodeURIComponent(name)}`),
  plan: (plan: PlanRequest) => request<Plan>('POST', '/plans', plan),
  create: (name: string, date: string, startMinutes: number, extra?: { stops: ImportStop[]; keepOrder: boolean; profile?: string }) =>
    request<Route>('POST', '/routes', { name, date, startMinutes, ...extra }),
  addStops: (id: string, stops: ImportStop[]) => request<Route>('POST', `${at(id)}/stops/batch`, { stops }),
  geocode: (q: string) => request<Place[]>('GET', `/geocode?q=${encodeURIComponent(q)}`),
  geocodeMany: (addresses: string[]) => request<{ results: Place[][]; failed: number[] }>('POST', '/geocode', { addresses }),
  bulk: (action: BulkAction, ids: string[], patch?: RoutePatch) => request<BulkResult>('POST', '/routes/bulk', { action, ids, patch }),
  update: (id: string, patch: RoutePatch) => request<Route>('PATCH', at(id), patch),
  cancelDispatch: (id: string) => request<Route>('DELETE', `${at(id)}/dispatch`),
  setLock: (id: string, locked: boolean) => request<Route>('PUT', `${at(id)}/lock`, { locked }),
  setStatus: (id: string, status: RouteStatus) => request<Route>('PUT', `${at(id)}/status`, { status }),
  /** The route, and a second one when stops were left out of it, being in avoidance zones. */
  optimize: (id: string) => request<Route[]>('POST', `${at(id)}/optimize`),
  addStop: (id: string, stop: NewStop) => request<Route>('POST', `${at(id)}/stops`, stop),
  editStop: (id: string, stopId: number, patch: StopPatch) => request<Route>('PATCH', `${at(id)}/stops/${stopId}`, patch),
  orderStops: (id: string, stopIds: number[]) => request<Route>('PUT', `${at(id)}/stops/order`, { stopIds }),
  removeStops: (id: string, stopIds: number[]) => request<Route>('POST', `${at(id)}/stops/remove`, { stopIds }),
  duplicateStop: (id: string, stopId: number) => request<Route>('POST', `${at(id)}/stops/${stopId}/duplicate`),
  reverseEntire: (id: string) => request<Route>('POST', `${at(id)}/reverse-entire`),
  makeStart: (id: string, stopId: number) => request<Route>('POST', `${at(id)}/stops/${stopId}/start`),
  setVisitStatus: (id: string, stopId: number, status: VisitStatus, times?: VisitTimes) => request<Route>('PUT', `${at(id)}/stops/${stopId}/visit`, { status, ...times }),
  activity: (from: string, to: string, facility?: string) =>
    request<ActivityEvent[]>('GET', `/activity?from=${from}&to=${to}${facility ? `&facility=${encodeURIComponent(facility)}` : ''}`),
  events: (id: string) => request<RouteEvent[]>('GET', `${at(id)}/events`),
  tracking: (id: string) => request<{ points: Fix[] }>('GET', `${at(id)}/tracking`),
  share: (id: string) => request<Route>('POST', `${at(id)}/share`),
  unshare: (id: string) => request<Route>('DELETE', `${at(id)}/share`),
  shared: (token: string) => request<Route>('GET', `/shared/${encodeURIComponent(token)}`),
  repeat: (id: string, everyDays: number, times: number) => request<Route[]>('POST', `${at(id)}/repeat`, { everyDays, times }),
  /** `moving` is a destination being taken off its route, which is then left out. */
  insertions: (date: string, lat: number, lng: number, moving?: { routeId: string; stopId: number }) =>
    request<Insertion[]>('POST', '/insertions', { date, lat, lng, moving }),
  addNote: (id: string, stopId: number, text: string) => request<Route>('POST', `${at(id)}/stops/${stopId}/notes`, { text }),
  removeNote: (id: string, stopId: number, noteId: number) => request<Route>('DELETE', `${at(id)}/stops/${stopId}/notes/${noteId}`),
  moveStop: (id: string, stopId: number, routeId: string, after?: number) => request<Route[]>('POST', `${at(id)}/stops/${stopId}/move`, { routeId, after }),
}
