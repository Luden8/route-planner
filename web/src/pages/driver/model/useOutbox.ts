import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type Route } from '@/entities/route'
import { ApiError } from '@/shared/api'
import { worthRetrying, type Report } from './outbox'
import { toBase64 } from './picture'
import { pictures } from './pictures'

async function send(r: Report) {
  if (r.kind === 'status') return api.driver.status(r.routeId, r.status)
  if (r.kind === 'visit') return api.driver.visit(r.routeId, r.stopId, r.status, r.times)
  if (r.kind === 'note') return api.driver.note(r.routeId, r.stopId, r.text)
  const picture = await pictures.get(r.key)
  if (!picture) throw new ApiError('A picture is no longer on the phone', 410)
  return api.driver.proof(r.routeId, r.stopId, { kind: r.proof, by: r.by || undefined, key: r.key, data: await toBase64(picture) })
}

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
      const report = queue.current[0]
      try {
        const route = await send(report)
        // The answer first, so that the report never disappears from the screen in between.
        sent.current(route)
      } catch (error) {
        if (worthRetrying(error)) break
        setRefused((error as Error).message)
      }
      set(queue.current.slice(1))
      // Taken or refused for good: the phone need not keep it.
      if (report.kind === 'proof') void pictures.drop(report.key)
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
