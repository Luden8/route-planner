// The line of each route on a map.
import { useEffect, useMemo, useState } from 'react'
import { api } from '../api/routeApi'
import { hasRoadsFor, pathOf } from './math'
import type { Route } from './types'

type Line = { lat: number; lng: number }[]

// What the server drew, by route and the roads it was drawn from.
const drawn = new Map<string, Line>()
// The length is part of it: a relocated stop keeps its id.
const keyOf = (route: Route) => `${route.id}:${route.roads?.map((l) => `${l.from}>${l.to}>${l.km}`).join()}`

/** Along the roads where the server knows them; straight until then and everywhere else. */
export function useRouteLines(routes: Route[], load: (id: string) => Promise<{ points: Line }> = api.geometry): Line[] {
  const [loaded, setLoaded] = useState(0)
  useEffect(() => {
    for (const route of routes) {
      const key = keyOf(route)
      if (!hasRoadsFor(route) || drawn.has(key)) continue
      // A failed request leaves the straight line.
      load(route.id).then(
        ({ points }) => {
          drawn.set(key, points)
          setLoaded((n) => n + 1)
        },
        () => {},
      )
    }
  }, [routes])
  return useMemo(() => routes.map((r) => (hasRoadsFor(r) ? drawn.get(keyOf(r)) : undefined) ?? pathOf(r)), [routes, loaded])
}
