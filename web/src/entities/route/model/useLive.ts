import { useEffect, useState } from 'react'
import { api } from '../api/routeApi'
import type { LiveRoute } from './types'

const EVERY = 3000

/**
 * Who is on the road, asked again every few seconds while wanted. `routes` is null until the
 * first answer; `failed` means that what is shown is only what was last known.
 */
export function useLive(wanted: boolean): { routes: LiveRoute[] | null; failed: boolean } {
  const [state, setState] = useState<{ routes: LiveRoute[] | null; failed: boolean }>({ routes: null, failed: false })
  useEffect(() => {
    if (!wanted) return
    let current = true
    let timer: ReturnType<typeof setTimeout>
    // The next question waits for this answer, so a slow server is not buried in them.
    const load = () =>
      api
        .live()
        .then(
          (routes) => current && setState({ routes, failed: false }),
          () => current && setState((s) => ({ ...s, failed: true })),
        )
        .finally(() => {
          if (current) timer = setTimeout(load, EVERY)
        })
    void load()
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [wanted])
  return state
}
