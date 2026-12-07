import { useEffect, useState } from 'react'
import { api } from '../api/routeApi'
import type { Fix, Route } from './types'

/** The reported positions of the routes, by route id; empty until loaded or when not wanted. */
export function useTracks(routes: Route[], wanted: boolean): Record<string, Fix[]> {
  const [tracks, setTracks] = useState<Record<string, Fix[]>>({})
  const ids = wanted ? routes.map((r) => r.id).join() : ''
  useEffect(() => {
    let current = true
    for (const id of ids ? ids.split(',') : []) {
      api.tracking(id).then(
        ({ points }) => current && setTracks((all) => ({ ...all, [id]: points })),
        // A failed request leaves the map without the path.
        () => {},
      )
    }
    return () => {
      current = false
    }
  }, [ids])
  return tracks
}
