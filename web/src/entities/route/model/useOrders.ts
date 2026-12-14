import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/routeApi'
import type { NewOrder, Order } from './types'

/**
 * The orders of the server. Read only where they are looked at: they can be many. A change
 * resolves to whether it was done; a refusal is left in `error`.
 */
export function useOrders() {
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    let current = true
    api.orders().then(
      (list) => current && setOrders(list),
      (e: Error) => current && setError(e.message),
    )
    return () => {
      current = false
    }
  }, [])
  useEffect(load, [load])

  const change = useCallback(async (work: () => Promise<(all: Order[]) => Order[]>) => {
    setError(null)
    try {
      const apply = await work()
      setOrders((all) => apply(all ?? []))
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    }
  }, [])
  const replaced = (changed: Order[]) => (all: Order[]) => all.map((o) => changed.find((c) => c.id === o.id) ?? o)

  return {
    orders,
    error,
    /** Asks again, for what routes did to the orders. */
    reload: () => {
      setError(null)
      load()
    },
    add: (list: NewOrder[]) =>
      change(async () => {
        const added = await api.addOrders(list)
        return (all) => [...all, ...added]
      }),
    edit: (id: number, order: NewOrder) =>
      change(async () => {
        const saved = await api.editOrder(id, order)
        return replaced([saved])
      }),
    remove: (ids: number[]) =>
      change(async () => {
        await api.removeOrders(ids)
        return (all) => all.filter((o) => !ids.includes(o.id))
      }),
    reschedule: (ids: number[], day: string) => change(async () => replaced(await api.changeOrders(ids, 'reschedule', day))),
    cancel: (ids: number[]) => change(async () => replaced(await api.changeOrders(ids, 'cancel'))),
    restore: (ids: number[]) => change(async () => replaced(await api.changeOrders(ids, 'restore'))),
  }
}
