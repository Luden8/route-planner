import { METRIC_SECTIONS, STATUS_LABELS, formatMetric, lateCount, metricsOf, visitCount, type Route } from '@/entities/route'
import { formatDate, formatTime, routeHref } from '@/shared/lib'
import { Button, Drawer } from '@/shared/ui'

const FACTS: [string, (r: Route) => string | number][] = [
  ['Status', (r) => STATUS_LABELS[r.status]],
  ['Scheduled Start', (r) => `${formatDate(r.date)} ${formatTime(r.startMinutes)}`],
  ['User', (r) => r.driver ?? '–'],
  ['Vehicle', (r) => r.vehicle ?? '–'],
  ['Late', lateCount],
  ['Failed', (r) => visitCount(r, 'failed')],
]

/** The planned figures of several routes side by side. */
export function CompareDialog({ routes, onClose }: { routes: Route[]; onClose: () => void }) {
  const row = (label: string, value: (r: Route) => string | number) => (
    <tr key={label} className="border-b border-slate-100">
      <th scope="row" className="sticky left-0 bg-white py-1.5 pr-4 pl-5 text-left font-normal whitespace-nowrap text-slate-500">{label}</th>
      {routes.map((r) => <td key={r.id} className="px-3 py-1.5 whitespace-nowrap">{value(r)}</td>)}
    </tr>
  )
  return (
    <Drawer title="Compare Routes" width="max-w-5xl" onClose={onClose} footer={<Button onClick={onClose}>Close</Button>}>
      <div className="flex-1 overflow-auto text-sm">
        <table className="min-w-full">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              <th scope="col" className="sticky left-0 bg-slate-50 py-2 pl-5 text-left">Route</th>
              {routes.map((r) => (
                <th scope="col" key={r.id} className="px-3 py-2 text-left">
                  <a href={routeHref(r.id)} className="hover:text-brand-600 hover:underline">{r.name}</a>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FACTS.map(([label, value]) => row(label, value))}
            {METRIC_SECTIONS.flatMap((s) => s.rows).map((m) => row(m.label, (r) => formatMetric(m, metricsOf(r).planned, 'km')))}
          </tbody>
        </table>
      </div>
    </Drawer>
  )
}
