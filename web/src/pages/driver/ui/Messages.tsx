import { BellRing } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Route } from '@/entities/route'
import { formatTime } from '@/shared/lib'
import { Button, cx } from '@/shared/ui'

const key = (route: Route) => `heard:${route.id}`
const heardUpTo = (route: Route) => Number(localStorage.getItem(key(route)) ?? 0) || 0

/** Read aloud, the way the office wants a driver to hear it without looking at the phone. */
function speak(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  try {
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text))
  } catch {
    // A phone without a voice just shows it.
  }
}

/** What the office told the driver. A new message is read aloud once, and stays marked until it is acknowledged. */
export function Messages({ route }: { route: Route }) {
  const list = route.messages ?? []
  const [heard, setHeard] = useState(() => heardUpTo(route))
  const spoken = useRef(new Set<number>())
  const unread = list.filter((m) => m.id > heard)

  useEffect(() => {
    for (const m of unread) {
      if (spoken.current.has(m.id)) continue
      spoken.current.add(m.id)
      speak(m.text)
    }
  }, [unread])

  if (list.length === 0) return null
  const acknowledge = () => {
    const last = list[list.length - 1].id
    localStorage.setItem(key(route), String(last))
    setHeard(last)
  }
  const shown = [...list].reverse().slice(0, unread.length ? Math.max(unread.length, 3) : 3)
  return (
    <section aria-label="Messages from the office" className={cx('space-y-2 rounded-lg border p-3', unread.length ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white')}>
      <h2 className="flex items-center gap-2 font-semibold text-slate-900">
        <BellRing className="size-4" />Messages from the office{unread.length > 0 && <span className="rounded-full bg-amber-500 px-2 text-xs text-white">{unread.length} new</span>}
      </h2>
      <ul className="space-y-1.5">
        {shown.map((m) => {
          const at = new Date(m.at)
          return (
            <li key={m.id} className={cx(m.id > heard ? 'text-slate-900' : 'text-slate-500')}>
              <p>{m.text}</p>
              <p className="text-xs text-slate-500">{formatTime(at.getHours() * 60 + at.getMinutes())}</p>
            </li>
          )
        })}
      </ul>
      {unread.length > 0 && <Button className="w-full justify-center" onClick={acknowledge}>Got it</Button>}
    </section>
  )
}
