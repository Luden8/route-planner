import { useEffect, useState } from 'react'
import { api } from '../api/routeApi'
import type { Fix, Route } from './types'

const AT_ONCE = 8

/**
 * The reported positions of the routes that were ever started, by route id, all asked for again when `again`
 * changes. `failed` counts the routes whose positions could not be read.
 */
export function useTrackSet(routes: Route[], again = 0): { tracks: Record<string, Fix[]>; loading: boolean; failed: number } {
  const [state, setState] = useState({ tracks: {} as Record<string, Fix[]>, loading: true, failed: 0, key: '' })
  // A planned route has nothing to report yet.
  const ids = routes.filter((r) => r.status !== 'planned').map((r) => r.id).join()
  const key = `${ids}|${again}`
  useEffect(() => {
    let current = true
    const queue = ids ? ids.split(',') : []
    const tracks: Record<string, Fix[]> = {}
    let failed = 0
    const worker = async () => {
      for (let id = queue.shift(); id !== undefined && current; id = queue.shift()) {
        try {
          tracks[id] = (await api.tracking(id)).points
        } catch {
          failed++
        }
      }
    }
    void Promise.all(Array.from({ length: Math.min(AT_ONCE, queue.length) }, worker)).then(() => current && setState({ tracks, loading: false, failed, key }))
    return () => {
      current = false
    }
  }, [ids, again, key])
  // Until the answers of this very list are in, the old ones are not shown.
  return state.key === key ? state : { tracks: {}, loading: true, failed: 0 }
}
