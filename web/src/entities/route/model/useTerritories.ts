import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/routeApi'
import type { NewTerritory, Territory } from './types'

/**
 * The territories of the server, or with `avoid` its avoidance zones: the two kinds are kept
 * together but are never mixed. A change resolves to whether it was done; a refusal is left in
 * `error`.
 */
export function useTerritories(avoid = false) {
  const [territories, setTerritories] = useState<Territory[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    api.territories().then(
      (list) => current && setTerritories(list),
      (e: Error) => current && setError(e.message),
    )
    return () => {
      current = false
    }
  }, [])

  const change = useCallback(async (work: () => Promise<(all: Territory[]) => Territory[]>) => {
    setError(null)
    try {
      const apply = await work()
      setTerritories((all) => apply(all ?? []))
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    }
  }, [])

  return {
    territories: territories && territories.filter((t) => t.avoid === avoid),
    error,
    add: (list: NewTerritory[]) =>
      change(async () => {
        const added = await api.addTerritories(list.map((t) => ({ ...t, avoid })))
        return (all) => [...all, ...added]
      }),
    edit: (id: number, territory: NewTerritory) =>
      change(async () => {
        const saved = await api.editTerritory(id, { ...territory, avoid })
        return (all) => all.map((t) => (t.id === id ? saved : t))
      }),
    remove: (ids: number[]) =>
      change(async () => {
        await api.removeTerritories(ids)
        return (all) => all.filter((t) => !ids.includes(t.id))
      }),
  }
}

/** The avoidance zones with these ids, asked for only when there are any. */
export function useZones(ids: number[]): Territory[] {
  const [all, setAll] = useState<Territory[]>([])
  const wanted = ids.length > 0
  useEffect(() => {
    if (!wanted) return
    let current = true
    api.territories().then(
      (list) => current && setAll(list),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [wanted])
  return all.filter((t) => t.avoid && ids.includes(t.id))
}
