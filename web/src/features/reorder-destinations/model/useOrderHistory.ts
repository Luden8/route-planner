import { useState } from 'react'
import { useStore, type Route } from '@/entities/route'

/**
 * Undo and redo of the stop order, for this visit to the editor.
 * Call `record` right before an action that reorders.
 */
export function useOrderHistory(route: Route) {
  const store = useStore()
  const [{ past, future }, setHistory] = useState<{ past: number[][]; future: number[][] }>({ past: [], future: [] })
  const current = route.destinations.map((d) => d.id)

  // An order taken before a stop was added, removed or made the start cannot be restored.
  const usable = (order: number[] | undefined) =>
    !route.locked &&
    !!order &&
    order[0] === current[0] &&
    order.length === current.length &&
    order.every((id) => current.includes(id)) &&
    order.join() !== current.join()

  const previous = past[past.length - 1]
  const next = future[future.length - 1]

  return {
    record: () => setHistory({ past: [...past.slice(-49), current], future: [] }),
    canUndo: usable(previous),
    canRedo: usable(next),
    undo: () => {
      setHistory({ past: past.slice(0, -1), future: [...future, current] })
      store.orderStops(route.id, previous)
    },
    redo: () => {
      setHistory({ past: [...past, current], future: future.slice(0, -1) })
      store.orderStops(route.id, next)
    },
  }
}
