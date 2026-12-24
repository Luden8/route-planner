import { Download, RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  NOTIFICATION_CHANNELS, NOTIFICATION_EVENTS, NOTIFICATION_STATUS, api, rangeOf, useStore, type NotificationEvent, type NotificationRecord,
} from '@/entities/route'
import { downloadCsv, formatDate, routeHref, toISODate } from '@/shared/lib'
import { Button, Field, cx, inputClass } from '@/shared/ui'

const STATUS_STYLE: Record<NotificationRecord['status'], string> = {
  recorded: 'bg-green-50 text-green-800 border-green-300',
  'no-recipient': 'bg-amber-50 text-amber-800 border-amber-300',
  'outside-hours': 'bg-slate-50 text-slate-600 border-slate-300',
}

const when = (at: string) => {
  const d = new Date(at)
  return `${formatDate(toISODate(d))} ${d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`
}

/** Every message written for the customers of the routes of some days. */
export function History() {
  const { today } = useStore()
  const [range, setRange] = useState(() => rangeOf('week', today))
  const [event, setEvent] = useState<NotificationEvent | ''>('')
  const [route, setRoute] = useState('')
  const [records, setRecords] = useState<NotificationRecord[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [syncedAt, setSyncedAt] = useState<Date | null>(null)
  const rangeError = range.to < range.from ? 'The last day is before the first' : null

  const [again, setAgain] = useState(0)
  useEffect(() => {
    if (range.to < range.from) return
    // An answer for days that are no longer asked for must not replace the one that is.
    let current = true
    api.notifications(range.from, range.to).then(
      (list) => current && (setRecords(list), setSyncedAt(new Date()), setFailed(false)),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [range, again])

  const needle = route.trim().toLowerCase()
  const shown = useMemo(
    () => (records ?? []).filter((r) => (!event || r.event === event) && (!needle || r.routeId.toLowerCase() === needle || r.routeName.toLowerCase().includes(needle))),
    [records, event, needle],
  )
  const download = () =>
    downloadCsv(`notifications-${range.from}-${range.to}`, [
      ['Time', 'Trigger', 'Channel', 'Route', 'Stop', 'To', 'Subject', 'Message', 'Status'],
      ...shown.map((r) => [r.at, NOTIFICATION_EVENTS[r.event], NOTIFICATION_CHANNELS[r.channel], r.routeName, r.alias, r.to, r.subject, r.text, NOTIFICATION_STATUS[r.status]]),
    ])

  return (
    <section aria-label="Notification History" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <Field label="Time Frame"><input type="date" aria-label="From" className={inputClass} value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
        <Field label="To"><input type="date" aria-label="To" className={inputClass} value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
        <Field label="Trigger">
          <select className={inputClass} value={event} onChange={(e) => setEvent(e.target.value as NotificationEvent | '')}>
            <option value="">All triggers</option>
            {Object.entries(NOTIFICATION_EVENTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </Field>
        <Field label="Route ID"><input className={inputClass} placeholder="Name or ID" value={route} onChange={(e) => setRoute(e.target.value)} /></Field>
        {rangeError && <span role="alert" className="pb-2 text-red-700">{rangeError}</span>}
        <div className="ml-auto flex items-center gap-2">
          {syncedAt && <span role="status" className="text-slate-500">Data synced {syncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>}
          <Button type="button" onClick={() => setAgain(again + 1)}><RefreshCw className="size-4" />Refresh</Button>
          <Button type="button" onClick={download} disabled={shown.length === 0}><Download className="size-4" />Download</Button>
        </div>
      </div>
      {failed && <p role="alert" className="mb-2 text-red-700">The notifications could not be loaded; press Refresh to try again.</p>}
      <p aria-label="Count" className="mb-2 text-slate-500">
        {records === null ? 'Loading…' : `${shown.length} ${shown.length === 1 ? 'message' : 'messages'}${records.length >= 500 ? '; the newest 500 are listed' : ''}`}
      </p>
      {records !== null && shown.length === 0 ? (
        <p className="text-slate-500">No message was written on the routes of these days.</p>
      ) : (
        <div className="overflow-auto">
          <table aria-label="Notification messages" className="w-full">
            <thead>
              <tr className="border-b border-slate-200 text-left">
                {['Time', 'Trigger', 'Channel', 'Route', 'Stop', 'To', 'Message', 'Status'].map((h) => <th key={h} scope="col" className="px-2 py-1 whitespace-nowrap">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={`${r.routeId}-${r.id}`} className="border-b border-slate-100 align-top">
                  <td className="px-2 py-1.5 whitespace-nowrap">{when(r.at)}</td>
                  <th scope="row" className="px-2 text-left font-medium whitespace-nowrap">{NOTIFICATION_EVENTS[r.event]}</th>
                  <td className="px-2">{NOTIFICATION_CHANNELS[r.channel]}</td>
                  <td className="px-2 whitespace-nowrap"><a href={routeHref(r.routeId)} className="hover:underline">{r.routeName}</a></td>
                  <td className="px-2 whitespace-nowrap">{r.alias}</td>
                  <td className="px-2 whitespace-nowrap">{r.to || '–'}</td>
                  <td className="max-w-md px-2">{r.subject && <strong>{r.subject}: </strong>}{r.text}</td>
                  <td className="px-2"><span className={cx('rounded border px-1.5 py-0.5 text-xs whitespace-nowrap', STATUS_STYLE[r.status])}>{NOTIFICATION_STATUS[r.status]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
