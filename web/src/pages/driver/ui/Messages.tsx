import { BellRing, Route as RouteIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Route } from '@/entities/route'
import { formatTime } from '@/shared/lib'
import { Button, cx } from '@/shared/ui'

interface Notice {
  id: number
  at: string
  text: string
}
const heardUpTo = (key: string) => Number(localStorage.getItem(key) ?? 0) || 0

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
  return <Notices list={route.messages ?? []} storage={`heard:${route.id}`} label="Messages from the office" icon={<BellRing className="size-4" />} />
}

/** What the phone says about the order of the visits: read aloud like a message, and kept until acknowledged. */
export function Alerts({ route }: { route: Route }) {
  return <Notices list={route.alerts ?? []} storage={`alerted:${route.id}`} label="Alerts" icon={<RouteIcon className="size-4" />} />
}

function Notices({ list, storage, label, icon }: { list: Notice[]; storage: string; label: string; icon: React.ReactNode }) {
  const [heard, setHeard] = useState(() => heardUpTo(storage))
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
    localStorage.setItem(storage, String(last))
    setHeard(last)
  }
  const shown = [...list].reverse().slice(0, unread.length ? Math.max(unread.length, 3) : 3)
  return (
    <section aria-label={label} className={cx('space-y-2 rounded-lg border p-3', unread.length ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white')}>
      <h2 className="flex items-center gap-2 font-semibold text-slate-900">
        {icon}{label}{unread.length > 0 && <span className="rounded-full bg-amber-500 px-2 text-xs text-white">{unread.length} new</span>}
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
