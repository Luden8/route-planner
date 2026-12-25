// Our own model with the field names of api/openapi.yaml. Enum values follow the public schemas
// (references/schemas/Address.json, RouteStatus.json, RouteParameters.json).

export const STOP_TYPE_LABELS = {
  DELIVERY: 'Delivery',
  PICKUP: 'Pickup',
  SERVICE: 'Service',
  VISIT: 'Visit',
  MEETUP: 'Meetup',
  BREAK: 'Break',
  DRIVEBY: 'Drive-by',
} as const
export type StopType = keyof typeof STOP_TYPE_LABELS

export const VISIT_LABELS = {
  pending: 'Pending',
  done: 'Done',
  failed: 'Failed',
  skipped: 'Skipped',
} as const
export type VisitStatus = keyof typeof VISIT_LABELS
export const VISIT_STATUSES = Object.keys(VISIT_LABELS) as VisitStatus[]

/** When a destination accepts the visit, minutes from midnight of the route date. */
export interface TimeWindow {
  from: number
  to: number
}
export const MAX_WINDOWS = 2
/** A window may reach this many days from the route date: Day 0 to Day 6. */
export const MAX_WINDOW_DAYS = 7
/** Longest pause of a break rule, minutes: it may be a night's rest. */
export const MAX_BREAK_MINUTES = 16 * 60

export interface Note {
  id: number
  text: string
  createdAt: string
}
export const MAX_NOTE_LENGTH = 2000

export type ProofKind = 'photo' | 'signature'
/** A photo of a delivery or the signature of who took it. */
export interface Proof {
  id: number
  kind: ProofKind
  /** Who signed; empty for a photo. */
  by: string
  /** What the phone called it. */
  key: string
  at: string
}
export const MAX_PHOTOS = 5

/** A value the user names themselves. */
export interface CustomField {
  name: string
  value: string
}
export const MAX_FIELDS = 20

export const BREAK_TYPES = { elapsed: 'Elapsed Time', travel: 'Travel Time', stop: 'Location Number' } as const
export type BreakType = keyof typeof BREAK_TYPES

/**
 * A rule: a pause of `minutes` once `after` is reached (minutes on the route, minutes driving,
 * or the number of the destination), again every `after` more, `repeats` times in all.
 */
export interface Break {
  type: BreakType
  after: number
  minutes: number
  repeats: number
}
export const MAX_BREAKS = 3

/** What happened to a route. */
/** An event of some route, with how much it matters to someone watching them all. */
export interface ActivityEvent extends RouteEvent {
  routeId: string
  routeName: string
  driver: string | null
  priority: 'high' | 'medium' | 'low'
}

export interface RouteEvent {
  at: string
  kind: string
  text: string
  /** The login of who did it, if known. */
  by: string
}

/** Where the driver was; `second` counts from midnight of the route date. */
/** A route being driven, and where its driver was last. */
export interface LiveRoute {
  routeId: string
  name: string
  status: RouteStatus
  driver: string | null
  /** Without the start. */
  destinations: number
  reported: number
  failed: number
  /** Absent if nothing was ever reported; `ageSeconds` if it is not known when it came. */
  position?: { lat: number; lng: number; speedKmh: number; ageSeconds?: number }
}

export interface Fix {
  second: number
  lat: number
  lng: number
  speedKmh: number
}

/** A point an address search found. */
export interface Place {
  label: string
  lat: number
  lng: number
  /** False when only something near the address was found, such as the street. */
  exact: boolean
}

export const MAX_IMPORT = 200
/** How many destinations one plan shares between drivers. */
export const MAX_PLANNED = 500
/** How long the label that ties a pickup to its drop-off may be. */
export const MAX_PAIR_LABEL = 50
/** Starting places a plan takes besides the start of new routes. */
export const MAX_DEPOTS = 10

/** What a vehicle can carry; 0 means no limit. Revenue is what a run should bring in. */
export interface Vehicle {
  name: string
  cube: number
  pieces: number
  weight: number
  revenue: number
  /** What the vehicle has; a stop can ask for it. */
  attributes: string[]
}

/** Route settings kept under a name, to start new routes from. Empty facility, driver and vehicle mean none. */
export interface Profile {
  name: string
  /** Goes before the name of every route made with the profile. */
  routePrefix: string
  startMinutes: number
  facility: string
  driver: string
  vehicle: string
  settings: RouteSettings
}
export const MAX_PROFILES = 50

/** Adds to the base time of a rule when the pieces of a stop fall in it; max 0 is no upper limit. */
export interface QuantityRange {
  min: number
  max: number
  /** Flat adds the impact once, per unit for each unit in range, threshold once from min on. */
  method: 'flat' | 'per_unit' | 'threshold'
  impact: number
}
/** Works out how long a stop takes from its service type, customer and pieces. */
export interface ServiceRule {
  name: string
  serviceType: string
  /** Empty for any customer. */
  customer: string
  baseSeconds: number
  /** Whether the impact of a range is seconds or a percent of the base time. */
  impactType: 'absolute' | 'relative'
  /** Of the rules that fit a stop the higher wins. */
  priority: number
  ranges: QuantityRange[]
}
export const MAX_SERVICE_RULES = 50
export const MAX_RULE_RANGES = 5
export const RANGE_METHODS: Record<QuantityRange['method'], string> = { flat: 'Flat', per_unit: 'Per Unit', threshold: 'Threshold' }

/** Where new routes start. */
export interface Depot {
  address: string
  lat: number
  lng: number
}

/** What drivers are told about the order of their visits. */
export interface DriverAlerts {
  voice: boolean
  /** The percentage of visits in sequence under which the driver is warned; 0 for never. */
  adherence: number
}

/** How a driver's positions tell that they are at a stop. */
export interface GeofenceSettings {
  /** Arrivals and departures are written down from the positions. */
  enabled: boolean
  /** Metres; the circle around a stop that has no geofence of its own. */
  radius: number
  /** How long the driver stays inside for the visit to count. */
  minVisitSeconds: number
}

export type NotificationEvent = 'scheduled' | 'next-stop' | 'geofence-entered' | 'geofence-left' | 'completed' | 'skipped' | 'failed'
export type NotificationChannel = 'sms' | 'email'

/** A message for one event and one channel. */
export interface NotificationTemplate {
  event: NotificationEvent
  channel: NotificationChannel
  /** Only for email. */
  subject: string
  /** With variables in double braces. */
  text: string
  enabled: boolean
}

/** What the customers of the stops are told, and in which hours (minutes from midnight). */
export interface NotificationSettings {
  from: number
  to: number
  templates: NotificationTemplate[]
}

/** A message written for the customer of a stop. */
export interface NotificationRecord {
  id: number
  routeId: string
  routeName: string
  driver: string | null
  at: string
  event: NotificationEvent
  channel: NotificationChannel
  stopId: number
  alias: string
  to: string
  subject: string
  text: string
  status: 'recorded' | 'no-recipient' | 'outside-hours'
}

/** What a team sets once: the names routes are assigned to and where they start. */
export interface Directory {
  /** Absent until chosen: new routes then start at a demonstration point. */
  depot?: Depot
  drivers: string[]
  vehicles: Vehicle[]
  facilities: string[]
  contracts: string[]
  customers: string[]
  crews: string[]
  /** The skills of each driver that has any. */
  driverSkills: Record<string, string[]>
  profiles: Profile[]
  /** The profile the forms offer first; empty while there are none. */
  defaultProfile: string
  serviceRules: ServiceRule[]
  alerts: DriverAlerts
  geofences: GeofenceSettings
  notifications: NotificationSettings
  trackingPage: TrackingPageSettings
  survey: SurveySettings
}
export type DirectoryKind = Exclude<keyof Directory, 'depot' | 'driverSkills' | 'profiles' | 'defaultProfile' | 'serviceRules' | 'alerts' | 'geofences' | 'notifications' | 'trackingPage' | 'survey'>

/** How the page where a customer follows an order looks, and when it hides things. */
export interface TrackingPageSettings {
  logoUrl: string
  /** Where the pages of customers are, for the links in messages. */
  baseUrl: string
  hideDriverName: boolean
  phone: string
  hideAddress: boolean
  /** Minutes added to the arrival time to make a window. */
  etaPadding: number
  /** Hours after the visit when the details are hidden; 0 never. */
  expireHours: number
  hideAddressHours: number
  /** The driver shows on the map when the arrival is this many minutes away or less; 0 always. */
  driverWithin: number
  etaSource: 'planned' | 'predicted'
  orderTitle: string
  orderFields: string[]
  gallery: 'off' | 'all' | 'first' | 'last'
  showNotes: boolean
}

/** How the page where a customer rates a delivery looks. */
export interface SurveySettings {
  /** Empty for the usual question. */
  question: string
  logoUrl: string
  /** The background of the page, #rrggbb; empty for the usual one. */
  color: string
}

/** What the page of the survey shows of one stop. */
export interface SurveyPage {
  number: string
  question: string
  logo: string
  color: string
  /** The order is delivered, so it can be rated. */
  available: boolean
  /** 1 to 5; 0 while nothing was said. */
  score: number
  comment: string
}

/** What a customer said of a delivery. */
export interface RatingRecord {
  routeId: string
  routeName: string
  driver: string | null
  date: string
  stopId: number
  alias: string
  customer: string
  number: string
  score: number
  comment: string
  at: string
}

export type TrackedStatus = 'preparing' | 'on-its-way' | 'done' | 'not-delivered'

/** What a customer sees of one stop. Minutes are from midnight of the date. */
export interface TrackedOrder {
  number: string
  status: TrackedStatus
  date: string
  logo: string
  driver: string
  phone: string
  address: string
  lat?: number
  lng?: number
  from?: number
  to?: number
  visitedAt?: number
  driverLat?: number
  driverLng?: number
  driverAt?: string
  title: string
  info: { name: string; value: string }[]
  photos: number[]
  notes: string[]
  expired: boolean
}

export interface PlannedRoute {
  /** Null while only looking. */
  routeId: string | null
  name: string
  vehicle: string
  driver: string | null
  /** The address the route begins at. */
  start: string
  /** Positions in the request, in driving order. */
  stops: number[]
  distanceKm: number
  durationMin: number
  late: number
  pieces: number
  weight: number
  cube: number
}

export interface Insertion {
  routeId: string
  /** The destination the new one would follow. */
  after: number
  extraKm: number
  extraMin: number
  /** How many more destinations would be reached too late. */
  late: number
}

/** The area of a client in which a driver counts as being at the stop. */
export interface Geofence {
  name: string
  shape: Shape
  /** How long the driver stays inside for the visit to count. */
  minVisitSeconds: number
}

/** A saved client of the address book. */
export interface Contact {
  id: number
  alias: string
  address: string
  lat: number
  lng: number
  group: string
  firstName: string
  lastName: string
  phone: string
  email: string
  referenceNo: string
  stopType: StopType
  serviceSeconds: number
  priority: number
  pieces: number
  weight: number
  cube: number
  revenue: number
  timeWindows: TimeWindow[]
  custom: { name: string; value: string }[]
  /** The area of the client; absent takes the circle of the team. */
  geofence?: Geofence
}
export type NewContact = Omit<Contact, 'id'>
/** How many contacts the server takes at a time. */
export const MAX_CONTACTS = 500

/** A polygon is its corners in order, a rectangle two opposite corners, a circle its centre and a radius in metres. */
export interface Shape {
  type: 'polygon' | 'rectangle' | 'circle'
  points: { lat: number; lng: number }[]
  radius?: number
}
/**
 * A named area of the map. Which orders and contacts are in it is read from their points. An
 * avoidance zone is one too: routes that avoid it leave the stops in it out.
 */
export interface Territory {
  id: number
  name: string
  /** #rrggbb */
  color: string
  shape: Shape
  avoid: boolean
}
export type NewTerritory = Omit<Territory, 'id' | 'avoid'> & { avoid?: boolean }
/** How many avoidance zones one route can avoid. */
export const MAX_AVOID_ZONES = 25
/** How many territories the server takes at a time. */
export const MAX_TERRITORIES = 100

export type OrderStatus = 'new' | 'scheduled' | 'routed' | 'closed' | 'failed' | 'canceled'
/** Something to deliver, on a day, and where it stands in the routes. */
export interface Order {
  id: number
  /** What it says; its id is the order's. */
  contact: Contact
  /** Year-month-day, empty while it is not planned for any. */
  scheduledFor: string
  canceled: boolean
  createdAt: string
  status: OrderStatus
  /** The latest route it is in, empty for none. */
  routeId: string
  routeName: string
  routes: number
}
export interface NewOrder {
  contact: NewContact
  scheduledFor: string
}
/** How many orders the server takes at a time. */
export const MAX_ORDERS = 500

export interface Destination {
  /** The address book contact it was made from. */
  contactId?: number
  /** The order it was made from. */
  orderId?: number
  id: number
  alias: string
  address: string
  isDepot: boolean
  lat: number
  lng: number
  stopType: StopType
  visitStatus: VisitStatus
  /** At most two, in order and without overlapping. */
  timeWindows: TimeWindow[]
  notes: Note[]
  proofs: Proof[]
  /** Service time at the stop. */
  serviceSeconds: number
  /** 0 is the highest priority. */
  priority: number
  /** Ties a PICKUP to the DELIVERY that takes what it picked up: the same label, the pickup first. Empty for none. */
  pair: string
  /** What the stop asks of the driver and the vehicle together. */
  skills: string[]
  trackingNumber: string
  orderNo: string
  invoiceNo: string
  referenceNo: string
  revenue: number
  cost: number
  cube: number
  pieces: number
  weight: number
  serviceType: string
  serviceCode: string
  customerName: string
  phone: string
  email: string
  custom: CustomField[]
  /** Reported times, minutes from midnight of the route date. */
  arrivedAt: number | null
  departedAt: number | null
  /** The driver reported it while an earlier stop was still to be visited. */
  outOfSequence?: boolean
}

/** The road from one destination to another. */
export interface Leg {
  from: number
  to: number
  km: number
  /** By car, without slowdown. */
  min: number
}

export const STATUS_LABELS = {
  planned: 'Planned',
  started: 'Started',
  paused: 'Paused',
  completed: 'Completed',
} as const
export type RouteStatus = keyof typeof STATUS_LABELS
export const ROUTE_STATUSES = Object.keys(STATUS_LABELS) as RouteStatus[]

export type TravelMode = 'driving' | 'walking' | 'bicycling'
export type TurnRule = 'allow' | 'forbid'

export interface RouteSettings {
  roundTrip: boolean
  /** Reorder stops after changes. */
  autoOptimize: boolean
  /** Keep the last stop in place. */
  lockLast: boolean
  /** Extra travel time, percent. */
  travelSlowdown: number
  /** Extra service time, percent. */
  serviceSlowdown: number
  travelMode: TravelMode
  distanceUnit: 'km' | 'mi'
  // The fields below are stored only: they need a routing engine.
  directionsBias: 'distance' | 'time' | 'timeWithTraffic'
  avoidHighways: boolean
  avoidTolls: boolean
  /** The avoidance zones (their ids) whose stops the route leaves out when it is optimized. */
  avoidZones: number[]
  uTurns: TurnRule
  leftTurns: TurnRule
  rightTurns: TurnRule
  /** Replaces the service time of every stop in estimates; 0 keeps their own. */
  serviceOverrideSeconds: number
  /** Optimization picks the start time between the earliest and the latest (minutes from midnight). */
  flexibleStart: boolean
  startEarliest: number
  startLatest: number
  /** Minutes reserved at the start, before the route leaves, and after the last stop. */
  preTripMinutes: number
  postTripMinutes: number
  /** Destinations with the same address or point make up a bundle: the first of them takes the first time, the others the next. */
  bundleBy: BundleBy
  /** Service time of the first destination of a bundle and of the others; 0 keeps their own. */
  bundleFirstSeconds: number
  bundleNextSeconds: number
  /** Optimization fine-tuning, percent (0–100): how much the distance, the time on the road and the waiting count. All 0 leaves it to the directions bias. */
  priorityDistance: number
  priorityTravel: number
  priorityWait: number
}

export type BundleBy = 'none' | 'address' | 'coordinates'
export const BUNDLE_OPTIONS: { value: BundleBy; label: string }[] = [
  { value: 'none', label: 'Off' },
  { value: 'address', label: 'Same address' },
  { value: 'coordinates', label: 'Same coordinates' },
]

export const DEFAULT_SETTINGS: RouteSettings = {
  roundTrip: true,
  autoOptimize: true,
  lockLast: false,
  travelSlowdown: 0,
  serviceSlowdown: 0,
  travelMode: 'driving',
  distanceUnit: 'km',
  directionsBias: 'time',
  avoidHighways: false,
  avoidTolls: false,
  avoidZones: [],
  uTurns: 'allow',
  leftTurns: 'allow',
  rightTurns: 'allow',
  serviceOverrideSeconds: 0,
  flexibleStart: false,
  startEarliest: 8 * 60,
  startLatest: 10 * 60,
  preTripMinutes: 0,
  postTripMinutes: 0,
  bundleBy: 'none',
  bundleFirstSeconds: 0,
  bundleNextSeconds: 0,
  priorityDistance: 0,
  priorityTravel: 0,
  priorityWait: 0,
}

export interface Route {
  id: string
  name: string
  /** Local calendar date, YYYY-MM-DD. */
  date: string
  /** Minutes from midnight. */
  startMinutes: number
  createdAt: string
  driver: string | null
  vehicle: string | null
  facility: string | null
  contract: string | null
  customer: string | null
  crew: string | null
  equipment: string[]
  custom: CustomField[]
  /** In the order of their time. */
  breaks: Break[]
  /** The secret of the public link. */
  share: string | null
  status: RouteStatus
  dispatchedAt: string | null
  locked: boolean
  settings: RouteSettings
  /** The first item is the start depot. */
  destinations: Destination[]
  /** The legs of the route known to the router; the others are estimated. */
  roads?: Leg[]
  /** Set on a route template, which is never driven and makes routes on the days it says. */
  recurrence?: Recurrence
  /** The template a route was made from. */
  templateId?: string
  /** What the office told the driver, oldest first. The driver cannot answer. */
  messages?: Message[]
  /** What the driver was told about the order of the visits, oldest first. */
  alerts?: Alert[]
  /** The percentage of the visited stops that were visited in their place; absent while nothing is visited. */
  sequenceAdherence?: number
}

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'annually'
export const FREQUENCIES: { value: Frequency; label: string; unit: string }[] = [
  { value: 'daily', label: 'Daily', unit: 'days' },
  { value: 'weekly', label: 'Weekly', unit: 'weeks' },
  { value: 'monthly', label: 'Monthly', unit: 'months' },
  { value: 'annually', label: 'Annually', unit: 'years' },
]
export const MAX_RECURRENCE_RULES = 10
export const MAX_EXCEPTIONS = 100
export const MAX_ADVANCE_DAYS = 90

/** Repeats every `every` days, weeks, months or years from `from` until `to`, or for ever. */
export interface RecurrenceRule {
  from: string
  to: string
  forever: boolean
  frequency: Frequency
  every: number
  active: boolean
}

export interface RecurrenceException {
  date: string
  active: boolean
}

/** What a user sets on a template. */
export interface RecurrenceInput {
  rules: RecurrenceRule[]
  exceptions: RecurrenceException[]
  /** How many days ahead of today the routes are made. */
  advanceDays: number
}

export interface Recurrence extends RecurrenceInput {
  /** The days that already have a route. */
  generated: string[]
  /** The days of the next 60 on which a route is made. */
  upcoming: string[]
  summary: string
}

export interface Alert {
  id: number
  at: string
  kind: 'sequence' | 'adherence'
  text: string
}

export interface Message {
  id: number
  at: string
  text: string
  by: string
}
export const MAX_MESSAGE_LENGTH = 1000
