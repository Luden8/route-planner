import { ArrowLeft, Download, RefreshCw, Settings } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  SCORES, SCORE_LABELS, api, averageText, byDriver, rangeOf, summarize, useStore, type RatingRecord,
} from '@/entities/route'
import { downloadCsv, formatDate, routeHref, toISODate } from '@/shared/lib'
import { Bar, Button, Field, inputClass } from '@/shared/ui'
import { SurveyDialog } from './SurveyDialog'

const when = (at: string) => {
  const d = new Date(at)
  return `${formatDate(toISODate(d))} ${d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`
}

/** What customers said of the deliveries of the routes of some days, and by whom they were driven. */
export function RatingsPage() {
  const { today, directory } = useStore()
  const [range, setRange] = useState(() => rangeOf('week', today))
  const [driver, setDriver] = useState('')
  const [score, setScore] = useState('')
  const [records, setRecords] = useState<RatingRecord[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [syncedAt, setSyncedAt] = useState<Date | null>(null)
  const [settings, setSettings] = useState(false)
  const [again, setAgain] = useState(0)
  const rangeError = range.to < range.from ? 'The last day is before the first' : null

  useEffect(() => {
    if (range.to < range.from) return
    // An answer for days that are no longer asked for must not replace the one that is.
    let current = true
    api.ratings(range.from, range.to).then(
      (list) => current && (setRecords(list), setSyncedAt(new Date()), setFailed(false)),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [range, again])

  const users = useMemo(() => [...new Set([...directory.drivers, ...(records ?? []).flatMap((r) => (r.driver ? [r.driver] : []))])].sort(), [directory.drivers, records])
  const shown = useMemo(
    () => (records ?? []).filter((r) => (!driver || r.driver === driver) && (!score || r.score === Number(score))),
    [records, driver, score],
  )
  const summary = useMemo(() => summarize(shown), [shown])
  const drivers = useMemo(() => byDriver(shown), [shown])
  const download = () =>
    downloadCsv(`ratings-${range.from}-${range.to}`, [
      ['Time', 'Driver', 'Route', 'Date', 'Stop', 'Customer', 'Tracking Number', 'Rating', 'Score', 'Comment'],
      ...shown.map((r) => [r.at, r.driver ?? '', r.routeName, r.date, r.alias, r.customer, r.number, SCORE_LABELS[r.score] ?? '', r.score, r.comment]),
    ])

  return (
    <main className="h-screen overflow-auto bg-slate-100 p-6 text-sm text-slate-700">
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <a href="#/routes" aria-label="Back to routes" className="rounded p-1.5 hover:bg-white"><ArrowLeft className="size-5" /></a>
        <h1 className="text-2xl font-semibold text-slate-900">Driver Rating Dashboard</h1>
        <Button type="button" className="ml-auto" onClick={() => setSettings(true)}><Settings className="size-4" />Survey Settings</Button>
      </header>
      <p className="mb-4 max-w-3xl text-slate-500">
        After a delivery the customer rates it on the page the link of a message leads to (add <code>{'{{driver_rating_short_link}}'}</code> to a notification). A rating belongs to the driver of the route.
      </p>

      <section aria-label="Ratings" className="space-y-4">
        <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <Field label="Time Frame"><input type="date" aria-label="From" className={inputClass} value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
          <Field label="To"><input type="date" aria-label="To" className={inputClass} value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
          <Field label="User">
            <select aria-label="User" className={inputClass} value={driver} onChange={(e) => setDriver(e.target.value)}>
              <option value="">All users</option>
              {users.map((u) => <option key={u}>{u}</option>)}
            </select>
          </Field>
          <Field label="Rating">
            <select aria-label="Rating" className={inputClass} value={score} onChange={(e) => setScore(e.target.value)}>
              <option value="">All ratings</option>
              {SCORES.map((s) => <option key={s} value={s}>{SCORE_LABELS[s]}</option>)}
            </select>
          </Field>
          {rangeError && <span role="alert" className="pb-2 text-red-700">{rangeError}</span>}
          <div className="ml-auto flex items-center gap-2">
            {syncedAt && <span role="status" className="text-slate-500">Data synced {syncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>}
            <Button type="button" onClick={() => setAgain(again + 1)}><RefreshCw className="size-4" />Refresh</Button>
            <Button type="button" onClick={download} disabled={shown.length === 0}><Download className="size-4" />Download</Button>
          </div>
        </div>
        {failed && <p role="alert" className="text-red-700">The ratings could not be loaded; press Refresh to try again.</p>}

        <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
          <div aria-label="Summary" role="group" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-medium text-slate-500">Average Rating</div>
            <div aria-label="Average" className="text-4xl font-semibold text-slate-900">{averageText(summary.average, summary.count)}<span className="text-base font-normal text-slate-400"> / 5</span></div>
            <div aria-label="Count" className="mb-3 text-slate-500">{records === null ? 'Loading…' : `${summary.count} ${summary.count === 1 ? 'rating' : 'ratings'}${records.length >= 500 ? '; the newest 500 are counted' : ''}`}</div>
            <ul aria-label="Rating distribution" className="space-y-1.5">
              {SCORES.map((s) => (
                <li key={s} className="flex items-center gap-2">
                  <span className="w-28 whitespace-nowrap">{SCORE_LABELS[s]}</span>
                  <Bar value={summary.count ? (summary.counts[s] / summary.count) * 100 : 0} color="bg-amber-400" className="w-16" />
                  <span className="w-6 text-right tabular-nums">{summary.counts[s]}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-2 font-semibold text-slate-900">Drivers</h2>
            {drivers.length === 0 ? (
              <p className="text-slate-500">{records === null ? 'Loading…' : 'No customer has rated a delivery of the routes of these days.'}</p>
            ) : (
              <table aria-label="Driver ratings" className="w-full">
                <thead><tr className="border-b border-slate-200 text-left">{['Driver', 'Ratings', 'Average'].map((h) => <th key={h} scope="col" className="px-2 py-1">{h}</th>)}</tr></thead>
                <tbody>
                  {drivers.map((d) => (
                    <tr key={d.driver} className="border-b border-slate-100">
                      <th scope="row" className="px-2 py-1.5 text-left font-medium">{d.driver}</th>
                      <td className="px-2">{d.count}</td>
                      <td className="px-2 font-semibold">{averageText(d.average, d.count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {shown.length > 0 && (
          <div className="overflow-auto rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <table aria-label="Customer ratings" className="w-full">
              <thead>
                <tr className="border-b border-slate-200 text-left">
                  {['Time', 'Driver', 'Route', 'Stop', 'Customer', 'Rating', 'Comment'].map((h) => <th key={h} scope="col" className="px-2 py-1 whitespace-nowrap">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={`${r.routeId}-${r.stopId}`} className="border-b border-slate-100 align-top">
                    <td className="px-2 py-1.5 whitespace-nowrap">{when(r.at)}</td>
                    <td className="px-2 whitespace-nowrap">{r.driver ?? '–'}</td>
                    <td className="px-2 whitespace-nowrap"><a href={routeHref(r.routeId)} className="hover:underline">{r.routeName}</a></td>
                    <td className="px-2 whitespace-nowrap">{r.alias}</td>
                    <td className="px-2 whitespace-nowrap">{r.customer || '–'}</td>
                    <td className="px-2 whitespace-nowrap font-medium">{SCORE_LABELS[r.score]} <span className="text-slate-400">({r.score})</span></td>
                    <td className="max-w-md px-2">{r.comment || <span className="text-slate-400">–</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {settings && <SurveyDialog onClose={() => setSettings(false)} />}
    </main>
  )
}
