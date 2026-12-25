import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { toISODate } from '@/shared/lib'
import { Button } from '@/shared/ui'
import { api, type ImportStop, type NewStop, type Plan, type PlanRequest, type RoutePatch, type StopPatch, type VisitTimes } from '../api/routeApi'
import { moveStop, reverseOrder } from './math'
import { applyEdit, applyStatus, applyVisitStatus, cancelDispatch, dispatchRoute, mergeFields } from './rules'
import type { RecurrenceInput, Depot, Directory, DriverAlerts, GeofenceSettings, NotificationSettings, TrackingPageSettings, SurveySettings, DirectoryKind, Profile, Route, RouteStatus, ServiceRule, Vehicle, VisitStatus } from './types'

interface Store {
  today: string
  /** The routes; route templates are kept apart. */
  routes: Route[]
  templates: Route[]
  /** A route or a template. */
  find: (id: string) => Route | undefined
  directory: Directory
  setDepot: (depot: Depot) => void
  clearDepot: () => void
  setAlerts: (alerts: DriverAlerts) => void
  setGeofences: (settings: GeofenceSettings) => void
  setNotifications: (settings: NotificationSettings) => void
  setTrackingPage: (settings: TrackingPageSettings) => void
  setSurvey: (settings: SurveySettings) => void
  addEntry: (kind: DirectoryKind, name: string) => void
  setCapacity: (vehicle: Vehicle) => void
  /** Skills of a driver, or what a vehicle has. */
  setSkills: (kind: 'drivers' | 'vehicles', name: string, skills: string[]) => void
  addServiceRule: (rule: ServiceRule) => void
  saveServiceRule: (name: string, rule: ServiceRule) => void
  removeServiceRule: (name: string) => void
  /** Gives the stops the service time the rules work out for them. */
  applyServiceRules: (id: string) => void
  addProfile: (profile: Profile) => void
  saveProfile: (name: string, profile: Profile) => void
  setDefaultProfile: (name: string) => void
  removeProfile: (name: string) => void
  removeEntry: (kind: DirectoryKind, name: string) => void
  /** Creates the routes of a plan. Resolves to what was made, or null if it was refused. */
  plan: (request: PlanRequest) => Promise<Plan | null>
  /** Reads one route again, for what changes without us: a driver on the road. */
  refresh: (id: string) => void
  /** Changes show at once; the server has the last word and a refusal reloads its data. */
  update: (ids: string | string[], patch: RoutePatch) => void
  create: (name: string, date: string, startMinutes: number, extra?: { stops: ImportStop[]; keepOrder: boolean; profile?: string }) => Promise<string | null>
  /** Adds all the destinations or none. Resolves to whether they were added. */
  addStops: (id: string, stops: ImportStop[]) => Promise<boolean>
  duplicate: (ids: string[]) => void
  remove: (ids: string[]) => void
  dispatch: (ids: string[]) => void
  cancelDispatch: (id: string) => void
  setLocked: (id: string, locked: boolean) => void
  setStatus: (id: string, status: RouteStatus) => void
  optimize: (id: string) => void
  moveStop: (id: string, from: number, to: number) => void
  reverseStops: (id: string) => void
  /** Every stop id, start included, in the wanted order. */
  orderStops: (id: string, stopIds: number[]) => void
  optimizeMany: (ids: string[]) => void
  reverseMany: (ids: string[]) => void
  duplicateStop: (id: string, stopId: number) => void
  makeStart: (id: string, stopId: number) => void
  reverseEntire: (id: string) => void
  /** `after` puts the stop right after that destination of the other route. */
  moveStopToRoute: (id: string, stopId: number, routeId: string, after?: number) => void
  /** Resolves to the id of the new stop. */
  addStop: (id: string, stop: NewStop) => Promise<number | null>
  editStop: (id: string, stopId: number, patch: StopPatch) => void
  removeStops: (id: string, stopIds: number[]) => void
  setVisitStatus: (id: string, stopId: number, status: VisitStatus, times?: VisitTimes) => void
  /** Makes a new route out of these; the first one gives it its start, assignments and settings. */
  merge: (ids: string[]) => void
  /** Asks the road server about the routes again. */
  refreshRoads: (ids: string[]) => void
  repeat: (id: string, everyDays: number, times: number) => void
  /** Tells the driver of the route something. Resolves to whether it was sent. */
  sendMessage: (id: string, text: string) => Promise<boolean>
  /** Keeps a copy of the route as a template. Resolves to its id, or null if it was refused. */
  createTemplate: (id: string, name: string) => Promise<string | null>
  removeTemplate: (id: string) => void
  setRecurrence: (id: string, input: RecurrenceInput) => void
  /** Makes the routes that the template has due now; resolves to how many. */
  makeFromTemplate: (id: string) => Promise<number | null>
  share: (id: string) => void
  unshare: (id: string) => void
  addNote: (id: string, stopId: number, text: string) => void
  removeNote: (id: string, stopId: number, noteId: number) => void
  removeProof: (id: string, proofId: number) => void
}

const StoreContext = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [today] = useState(() => toISODate(new Date()))
  const [routes, setRoutes] = useState<Route[] | null>(null)
  const [directory, setDirectory] = useState<Directory | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The latest routes for actions, which must not be recreated on every change.
  const current = useRef<Route[]>([])
  // Requests run one after another, so the server sees changes in the order they were made.
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  const set = useCallback((next: (all: Route[]) => Route[]) => {
    current.current = next(current.current)
    setRoutes(current.current)
  }, [])

  const load = useCallback(
    () =>
      Promise.all([api.list(), api.templates(), api.directory()]).then(
        ([list, templates, lists]) => {
          set(() => [...list, ...templates])
          setDirectory(lists)
        },
        (e: Error) => setError(e.message),
      ),
    [set],
  )
  useEffect(() => {
    void load()
  }, [load])

  const actions = useMemo(() => {
    function send<T>(call: () => Promise<T>, apply?: (result: T) => void): Promise<T | null> {
      const done = queue.current.then(async () => {
        try {
          const result = await call()
          apply?.(result)
          return result
        } catch (e) {
          setError((e as Error).message)
          await load()
          return null
        }
      })
      queue.current = done
      return done
    }
    const replace = (changed: Route[]) => {
      const byId = new Map(changed.map((r) => [r.id, r]))
      set((all) => all.map((r) => byId.get(r.id) ?? r))
    }
    /** Like replace, and routes the page does not have yet, such as an unrouted one, are added in front. */
    const merge = (changed: Route[]) =>
      set((all) => {
        const known = new Set(all.map((r) => r.id))
        const byId = new Map(changed.map((r) => [r.id, r]))
        return [...changed.filter((r) => !known.has(r.id)), ...all.map((r) => byId.get(r.id) ?? r)]
      })
    const local = (ids: string[], next: (r: Route) => Route) => {
      const wanted = new Set(ids)
      set((all) => all.map((r) => (wanted.has(r.id) ? next(r) : r)))
    }
    /** One route: show the expected result now, then take the server's. */
    const one = (id: string, expected: (r: Route) => Route, call: () => Promise<Route>) => {
      local([id], expected)
      void send(call, (r) => replace([r]))
    }
    const stops = (id: string, next: (r: Route) => Route['destinations']) => {
      const route = current.current.find((r) => r.id === id)
      if (!route || route.locked) return
      const destinations = next(route)
      one(id, (r) => applyEdit(r, { destinations }), () => api.orderStops(id, destinations.map((d) => d.id)))
    }

    return {
      update: (ids: string | string[], patch: RoutePatch) => {
        const list = [ids].flat()
        local(list, (r) => applyEdit(r, patch))
        if (list.length === 1) void send(() => api.update(list[0], patch), (r) => replace([r]))
        else void send(() => api.bulk('update', list, patch), (result) => replace(result.routes))
      },
      create: async (name: string, date: string, startMinutes: number, extra?: { stops: ImportStop[]; keepOrder: boolean; profile?: string }) => {
        const route = await send(
          () => api.create(name, date, startMinutes, extra),
          (r) => set((all) => [r, ...all]),
        )
        return route?.id ?? null
      },
      duplicate: (ids: string[]) =>
        void send(
          () => api.bulk('duplicate', ids),
          (result) => set((all) => [...result.routes, ...all]),
        ),
      remove: (ids: string[]) => {
        const wanted = new Set(ids)
        set((all) => all.filter((r) => r.locked || !wanted.has(r.id)))
        void send(() => api.bulk('remove', ids))
      },
      dispatch: (ids: string[]) => {
        local(ids, (r) => dispatchRoute(r, today))
        void send(() => api.bulk('dispatch', ids), (result) => replace(result.routes))
      },
      cancelDispatch: (id: string) => one(id, cancelDispatch, () => api.cancelDispatch(id)),
      setLocked: (id: string, locked: boolean) => one(id, (r) => ({ ...r, locked }), () => api.setLock(id, locked)),
      setStatus: (id: string, status: RouteStatus) => one(id, (r) => applyStatus(r, status), () => api.setStatus(id, status)),
      // Only the server optimizes: with time windows the search is too slow for the page.
      optimize: (id: string) => void send(() => api.optimize(id), merge),
      moveStop: (id: string, from: number, to: number) => stops(id, (r) => moveStop(r.destinations, from, to, r.settings.lockLast)),
      reverseStops: (id: string) => stops(id, (r) => reverseOrder(r.destinations, r.settings.lockLast)),
      orderStops: (id: string, stopIds: number[]) =>
        stops(id, (r) => stopIds.flatMap((stopId) => r.destinations.find((d) => d.id === stopId) ?? [])),
      optimizeMany: (ids: string[]) => void send(() => api.bulk('optimize', ids), (result) => merge(result.routes)),
      reverseMany: (ids: string[]) => void send(() => api.bulk('reverse', ids), (result) => replace(result.routes)),
      duplicateStop: (id: string, stopId: number) => void send(() => api.duplicateStop(id, stopId), (r) => replace([r])),
      reverseEntire: (id: string) => void send(() => api.reverseEntire(id), (r) => replace([r])),
      makeStart: (id: string, stopId: number) => void send(() => api.makeStart(id, stopId), (r) => replace([r])),
      moveStopToRoute: (id: string, stopId: number, routeId: string, after?: number) => void send(() => api.moveStop(id, stopId, routeId, after), replace),
      setDepot: (depot: Depot) => void send(() => api.setDepot(depot), setDirectory),
      clearDepot: () => void send(() => api.clearDepot(), setDirectory),
      setAlerts: (alerts: DriverAlerts) => void send(() => api.setAlerts(alerts), setDirectory),
      setGeofences: (settings: GeofenceSettings) => void send(() => api.setGeofences(settings), setDirectory),
      setNotifications: (settings: NotificationSettings) => void send(() => api.setNotifications(settings), setDirectory),
      setTrackingPage: (settings: TrackingPageSettings) => void send(() => api.setTrackingPage(settings), setDirectory),
      setSurvey: (settings: SurveySettings) => void send(() => api.setSurvey(settings), setDirectory),
      addEntry: (kind: DirectoryKind, name: string) => void send(() => api.addEntry(kind, { name }), setDirectory),
      setCapacity: (vehicle: Vehicle) => void send(() => api.setCapacity(vehicle), setDirectory),
      setSkills: (kind: 'drivers' | 'vehicles', name: string, skills: string[]) => void send(() => api.setSkills(kind, name, skills), setDirectory),
      addServiceRule: (rule: ServiceRule) => void send(() => api.addServiceRule(rule), setDirectory),
      saveServiceRule: (name: string, rule: ServiceRule) => void send(() => api.saveServiceRule(name, rule), setDirectory),
      removeServiceRule: (name: string) => void send(() => api.removeServiceRule(name), setDirectory),
      applyServiceRules: (id: string) => void send(() => api.applyServiceRules(id), (r) => replace([r])),
      addProfile: (profile: Profile) => void send(() => api.addProfile(profile), setDirectory),
      saveProfile: (name: string, profile: Profile) => void send(() => api.saveProfile(name, profile), setDirectory),
      setDefaultProfile: (name: string) => void send(() => api.setDefaultProfile(name), setDirectory),
      removeProfile: (name: string) => void send(() => api.removeProfile(name), setDirectory),
      removeEntry: (kind: DirectoryKind, name: string) => void send(() => api.removeEntry(kind, name), setDirectory),
      plan: (request: PlanRequest) => send(() => api.plan(request), (done) => set((all) => [...done.created, ...all])),
      refresh: (id: string) =>
        void send(
          () => api.get(id),
          // Only a change is worth redrawing everything for.
          (r) => JSON.stringify(r) !== JSON.stringify(current.current.find((x) => x.id === id)) && replace([r]),
        ),
      addStops: async (id: string, stops: ImportStop[]) => (await send(() => api.addStops(id, stops), (r) => replace([r]))) !== null,
      addStop: async (id: string, stop: NewStop) => {
        const known = new Set(current.current.find((r) => r.id === id)?.destinations.map((d) => d.id))
        const route = await send(() => api.addStop(id, stop), (r) => replace([r]))
        return route?.destinations.find((d) => !known.has(d.id))?.id ?? null
      },
      editStop: (id: string, stopId: number, patch: StopPatch) =>
        one(
          id,
          (r) => {
            const next = applyEdit(r, {
              destinations: r.destinations.map((d) => (d.id === stopId ? { ...d, ...patch, custom: mergeFields(d.custom, patch.custom ?? []) } : d)),
            })
            // The known roads lead to the old place.
            const moved = next !== r && (patch.lat !== undefined || patch.lng !== undefined)
            return moved ? { ...next, roads: next.roads?.filter((leg) => leg.from !== stopId && leg.to !== stopId) } : next
          },
          () => api.editStop(id, stopId, patch),
        ),
      setVisitStatus: (id: string, stopId: number, status: VisitStatus, times?: VisitTimes) =>
        one(id, (r) => applyVisitStatus(r, stopId, status, times), () => api.setVisitStatus(id, stopId, status, times)),
      merge: (ids: string[]) => void send(() => api.bulk('merge', ids), (result) => set((all) => [...result.routes, ...all])),
      refreshRoads: (ids: string[]) => void send(() => api.bulk('refresh', ids), (result) => replace(result.routes)),
      sendMessage: async (id: string, text: string) => (await send(() => api.sendMessage(id, text), (r) => replace([r]))) !== null,
      createTemplate: async (id: string, name: string) => {
        const made = await send(() => api.createTemplate(id, name), (r) => set((all) => [...all, r]))
        return made?.id ?? null
      },
      removeTemplate: (id: string) => {
        set((all) => all.filter((r) => r.id !== id))
        void send(() => api.removeTemplate(id))
      },
      setRecurrence: (id: string, input: RecurrenceInput) => void send(() => api.setRecurrence(id, input), (r) => replace([r])),
      makeFromTemplate: async (id: string) => {
        const made = await send(() => api.makeFromTemplate(id), (list) => set((all) => [...list, ...all]))
        // The template notes which days it has made.
        if (made) void send(() => api.get(id), (r) => replace([r]))
        return made?.length ?? null
      },
      repeat: (id: string, everyDays: number, times: number) =>
        void send(() => api.repeat(id, everyDays, times), (copies) => set((all) => [...copies, ...all])),
      share: (id: string) => void send(() => api.share(id), (r) => replace([r])),
      unshare: (id: string) => void send(() => api.unshare(id), (r) => replace([r])),
      addNote: (id: string, stopId: number, text: string) => void send(() => api.addNote(id, stopId, text), (r) => replace([r])),
      removeNote: (id: string, stopId: number, noteId: number) => void send(() => api.removeNote(id, stopId, noteId), (r) => replace([r])),
      removeProof: (id: string, proofId: number) => void send(() => api.removeProof(id, proofId), (r) => replace([r])),
      removeStops: (id: string, stopIds: number[]) =>
        one(
          id,
          (r) => applyEdit(r, { destinations: r.destinations.filter((d) => d.isDepot || !stopIds.includes(d.id)) }),
          () => api.removeStops(id, stopIds),
        ),
    }
  }, [today, set, load])

  const plain = routes?.filter((r) => !r.recurrence) ?? []
  const templates = routes?.filter((r) => r.recurrence) ?? []
  const find = (id: string) => routes?.find((r) => r.id === id)

  if (!routes || !directory) {
    return (
      <main className="grid h-screen place-items-center text-sm text-slate-600">
        {error ? (
          <div role="alert" className="text-center">
            <p className="mb-3">Cannot load routes: {error}. Is the API server running?</p>
            <Button onClick={() => window.location.reload()}>Try again</Button>
          </div>
        ) : (
          <p>Loading routes…</p>
        )}
      </main>
    )
  }

  return (
    <StoreContext.Provider value={{ today, routes: plain, templates, find, directory, ...actions }}>
      {children}
      {error && (
        <div role="alert" className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-md bg-red-700 px-4 py-2 text-sm text-white shadow-lg">
          Not saved: {error}
          <button type="button" className="underline" onClick={() => setError(null)}>Dismiss</button>
        </div>
      )}
    </StoreContext.Provider>
  )
}

export function useStore(): Store {
  const store = useContext(StoreContext)
  if (!store) throw new Error('StoreProvider is missing')
  return store
}
