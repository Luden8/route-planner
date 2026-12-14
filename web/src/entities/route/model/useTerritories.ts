import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/routeApi'
import type { NewTerritory, Territory } from './types'

/**
 * The territories of the server. A change resolves to whether it was done; a refusal is left
 * in `error`.
 */
export function useTerritories() {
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
    territories,
    error,
    add: (list: NewTerritory[]) =>
      change(async () => {
        const added = await api.addTerritories(list)
        return (all) => [...all, ...added]
      }),
    edit: (id: number, territory: NewTerritory) =>
      change(async () => {
        const saved = await api.editTerritory(id, territory)
        return (all) => all.map((t) => (t.id === id ? saved : t))
      }),
    remove: (ids: number[]) =>
      change(async () => {
        await api.removeTerritories(ids)
        return (all) => all.filter((t) => !ids.includes(t.id))
      }),
  }
}
