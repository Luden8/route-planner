import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type Route } from '@/entities/route'
import { worthRetrying, type Report } from './outbox'

const send = (r: Report) =>
  r.kind === 'status' ? api.driver.status(r.routeId, r.status)
  : r.kind === 'visit' ? api.driver.visit(r.routeId, r.stopId, r.status, r.times)
  : api.driver.note(r.routeId, r.stopId, r.text)

/** The queue of one account, kept in the phone's storage and sent in order. */
export function useOutbox(login: string, onSent: (route: Route) => void) {
  const key = `outbox:${login}`
  const queue = useRef<Report[]>([])
  const [waiting, setWaiting] = useState<Report[]>([])
  const [refused, setRefused] = useState<string | null>(null)
  const sending = useRef(false)
  const sent = useRef(onSent)
  sent.current = onSent

  const set = useCallback(
    (next: Report[]) => {
      queue.current = next
      setWaiting(next)
      try {
        localStorage.setItem(key, JSON.stringify(next))
      } catch {
        // Private mode: the queue lasts as long as the page.
      }
    },
    [key],
  )

  const flush = useCallback(async () => {
    if (sending.current) return
    sending.current = true
    while (queue.current.length) {
      try {
        const route = await send(queue.current[0])
        // The answer first, so that the report never disappears from the screen in between.
        sent.current(route)
      } catch (error) {
        if (worthRetrying(error)) break
        setRefused((error as Error).message)
      }
      set(queue.current.slice(1))
    }
    sending.current = false
  }, [set])

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
      if (Array.isArray(saved)) set(saved as Report[])
    } catch {
      // An unreadable queue is lost; better than a page that does not open.
    }
    void flush()
    const again = () => void flush()
    window.addEventListener('online', again)
    const timer = setInterval(again, 10_000)
    return () => {
      window.removeEventListener('online', again)
      clearInterval(timer)
    }
  }, [key, set, flush])

  const add = useCallback(
    (report: Report) => {
      setRefused(null)
      set([...queue.current, report])
      void flush()
    },
    [set, flush],
  )

  return { waiting, refused, add, dismiss: () => setRefused(null) }
}
