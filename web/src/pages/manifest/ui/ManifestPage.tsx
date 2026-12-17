import { ArrowLeft, Printer } from 'lucide-react'
import { STOP_TYPE_LABELS, formatWindows, scheduleOf, stopCount, useStore, type Route } from '@/entities/route'
import { formatDate, formatDayTime, formatDuration, formatTime } from '@/shared/lib'
import { Button } from '@/shared/ui'

const HEADINGS = ['#', 'Destination', 'Arrival', 'Departure', 'Time Windows', 'Type', 'Customer', 'Order', 'Notes', 'Signature']
const cell = 'border border-slate-300 px-2 py-1 align-top'

function Sheet({ route }: { route: Route }) {
  const s = scheduleOf(route)
  const facts: [string, string][] = [
    ['Start', `${formatDate(route.date)} ${formatTime(route.startMinutes)}`],
    ['User', route.driver ?? '–'],
    ['Vehicle', route.vehicle ?? '–'],
    ['Facility', route.facility ?? '–'],
    ['Customer', route.customer ?? '–'],
    ['Destinations', String(stopCount(route))],
    ['Distance', `${s.distanceKm.toFixed(1)} km`],
    ['Duration', formatDuration(s.durationMin)],
  ]
  return (
    <section aria-label={route.name} className="mb-8 break-after-page last:break-after-auto">
      <h2 className="text-lg font-semibold text-slate-900">{route.name}</h2>
      <dl className="mb-2 flex flex-wrap gap-x-6">
        {facts.map(([label, value]) => (
          <div key={label} className="flex gap-1.5">
            <dt className="text-slate-500">{label}:</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="bg-slate-100">
            {HEADINGS.map((h) => <th key={h} scope="col" className={`${cell} text-left`}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {route.destinations.map((d, i) => (
            <tr key={d.id} className="break-inside-avoid">
              <td className={cell}>{d.isDepot ? 'S' : i}</td>
              <td className={cell}><b>{d.alias}</b><br />{d.address}</td>
              <td className={cell}>{formatDayTime(s.arrivals[i])}</td>
              <td className={cell}>{formatDayTime(s.departures[i])}{s.breaks[i] > 0 && <><br />Break {s.breaks[i]} min</>}</td>
              <td className={cell}>{formatWindows(d.timeWindows)}</td>
              <td className={cell}>{d.isDepot ? '' : STOP_TYPE_LABELS[d.stopType]}</td>
              <td className={cell}>{d.isDepot ? '' : <>{d.customerName}<br />{d.phone}</>}</td>
              <td className={cell}>{d.isDepot ? '' : d.orderNo}</td>
              <td className={cell}>{d.notes.map((n) => <p key={n.id}>{n.text}</p>)}</td>
              <td className={`${cell} w-28`} />
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** Printable sheets for the drivers, one route to a page. */
export function ManifestPage({ ids }: { ids: string[] }) {
  const store = useStore()
  const routes = ids.flatMap((id) => store.routes.find((r) => r.id === id) ?? [])
  return (
    <main className="min-h-screen bg-white p-6 text-sm text-slate-700 print:p-0">
      <header className="mb-4 flex items-center gap-3 print:hidden">
        <a href="#/routes" aria-label="Back to routes" className="rounded p-1.5 hover:bg-slate-100"><ArrowLeft className="size-5" /></a>
        <h1 className="mr-auto text-xl font-semibold text-slate-900">Manifest</h1>
        <Button variant="primary" disabled={!routes.length} onClick={() => window.print()}><Printer className="size-4" />Print</Button>
      </header>
      {routes.length === 0 && <p>Route not found.</p>}
      {routes.map((r) => <Sheet key={r.id} route={r} />)}
    </main>
  )
}
