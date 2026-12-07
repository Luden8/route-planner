import { Pause, Play, Radio } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Fix } from '@/entities/route'
import { formatTime } from '@/shared/lib'
import { Popover } from '@/shared/ui'

export interface TrackingOptions {
  path: boolean
  breadcrumbs: boolean
  playback: boolean
}
export const NO_TRACKING: TrackingOptions = { path: false, breadcrumbs: false, playback: false }

const LABELS = { path: 'Tracking Path', breadcrumbs: 'Breadcrumbs', playback: 'Playback' } as const

/** The button over the map that chooses what of the GPS data is drawn. */
export function TrackingMenu({ value, onChange }: { value: TrackingOptions; onChange: (value: TrackingOptions) => void }) {
  return (
    <Popover
      trigger={(open, toggle) => (
        <button type="button" aria-label="Tracking" title="Tracking" aria-expanded={open} onClick={toggle} className={`p-2 hover:bg-slate-100 ${value.path ? 'text-brand-600' : ''}`}>
          <Radio className="size-5" />
        </button>
      )}
    >
      {() => (
        <fieldset className="px-3 py-1">
          {(Object.keys(LABELS) as (keyof TrackingOptions)[]).map((key) => (
            <label key={key} className={`flex items-center gap-2 py-1 ${key === 'path' ? '' : 'pl-6'}`}>
              <input
                type="checkbox"
                className="size-4 accent-brand-800"
                checked={value[key]}
                // Breadcrumbs and playback belong to the path.
                onChange={(e) => onChange(key === 'path' ? (e.target.checked ? { ...value, path: true } : NO_TRACKING) : { ...value, [key]: e.target.checked, path: true })}
              />
              {LABELS[key]}
            </label>
          ))}
        </fieldset>
      )}
    </Popover>
  )
}

/** Moves the vehicle along the reported positions. */
export function Playback({ fixes, at, onChange }: { fixes: Fix[]; at: number; onChange: (at: number) => void }) {
  const [playing, setPlaying] = useState(false)
  const last = fixes.length - 1
  useEffect(() => {
    if (!playing) return
    if (at >= last) return setPlaying(false)
    const timer = setTimeout(() => onChange(at + 1), 120)
    return () => clearTimeout(timer)
  }, [playing, at, last, onChange])
  return (
    <div role="group" aria-label="Playback" className="absolute bottom-8 left-1/2 flex w-96 max-w-[80%] -translate-x-1/2 items-center gap-3 rounded-md bg-white px-3 py-2 shadow-lg">
      <button
        type="button"
        aria-label={playing ? 'Pause' : 'Play'}
        onClick={() => {
          if (!playing && at >= last) onChange(0)
          setPlaying(!playing)
        }}
        className="rounded p-1 hover:bg-slate-100"
      >
        {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
      </button>
      <input type="range" aria-label="Playback position" min={0} max={last} value={at} onChange={(e) => { setPlaying(false); onChange(Number(e.target.value)) }} className="min-w-0 flex-1 accent-brand-800" />
      <span className="w-16 text-right whitespace-nowrap">{formatTime(fixes[at].second / 60)}</span>
    </div>
  )
}
