import { useEffect, useState } from 'react'
import { api, type Fix } from '@/entities/route'
import { fromISODate } from '@/shared/lib'

export type Sharing = 'off' | 'on' | 'denied' | 'insecure'

const KEEP_EVERY = 10_000
const SEND_EVERY = 15_000

/**
 * While a route is being driven, the phone's positions are sent to the office. A web page
 * can only do this while it is open on the screen, so the screen is kept awake.
 */
export function useLocationSharing(route: { id: string; date: string } | null): Sharing {
  const [state, setState] = useState<Sharing>('off')
  const id = route?.id
  const date = route?.date

  useEffect(() => {
    if (!id || !date) return setState('off')
    // Browsers give positions only to pages that came over HTTPS (or from this device).
    if (!window.isSecureContext || !navigator.geolocation) return setState('insecure')
    const midnight = fromISODate(date).getTime()
    let waiting: Fix[] = []
    let kept = 0
    const watch = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        setState('on')
        const second = Math.round((timestamp - midnight) / 1000)
        if (timestamp - kept < KEEP_EVERY || second < 0 || second >= 2 * 86_400) return
        kept = timestamp
        waiting.push({ second, lat: coords.latitude, lng: coords.longitude, speedKmh: Math.min(500, Math.max(0, (coords.speed ?? 0) * 3.6)) })
      },
      (error) => setState(error.code === error.PERMISSION_DENIED ? 'denied' : 'off'),
      { enableHighAccuracy: true, maximumAge: 5000 },
    )
    const flush = () => {
      const points = waiting.slice(0, 500)
      if (!points.length) return
      api.driver.track(id, points).then(
        () => (waiting = waiting.slice(points.length)),
        // Kept for the next time; the newest matter most if there are too many.
        () => (waiting = waiting.slice(-500)),
      )
    }
    const timer = setInterval(flush, SEND_EVERY)
    let lock: { release: () => Promise<void> } | null = null
    const awake = () => void navigator.wakeLock?.request('screen').then((l) => (lock = l), () => {})
    const shown = () => document.visibilityState === 'visible' && awake()
    awake()
    document.addEventListener('visibilitychange', shown)
    return () => {
      navigator.geolocation.clearWatch(watch)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', shown)
      void lock?.release()
      flush()
    }
  }, [id, date])

  return state
}
