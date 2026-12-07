import { ChevronDown } from 'lucide-react'
import { arrangeMetrics, formatMetric, type MetricLayout, type MetricRow, type PlanAndActual } from '../model/metrics'

const share = (row: MetricRow, m: PlanAndActual, unit: 'km' | 'mi') => {
  // A ratio of two densities says nothing.
  if (row.key.startsWith('per')) return '–'
  const planned = row.value(m.planned, unit)
  return planned ? `${Math.round((row.value(m.actual, unit) / planned) * 100)}%` : '–'
}

const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_2.5rem] items-center gap-1.5 px-4 whitespace-nowrap'

/** Planned against actual, in collapsible sections. */
export function MetricsTable({ metrics, unit, layout }: { metrics: PlanAndActual; unit: 'km' | 'mi'; layout: MetricLayout }) {
  return (
    <div role="table" aria-label="Plan and actual" className="text-sm">
      <div role="row" className={`${COLUMNS} border-b border-slate-200 py-2 font-medium text-slate-900`}>
        <span role="columnheader" aria-label="Metric" />
        <span role="columnheader" className="text-right">Planned</span>
        <span role="columnheader" className="text-right">Actual</span>
        <span role="columnheader" className="text-right">%</span>
      </div>
      {arrangeMetrics(layout.order).map((section) => {
        const rows = section.rows.filter((r) => !layout.hidden.includes(r.key))
        if (rows.length === 0) return null
        return (
          <details key={section.title} open className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2 font-semibold text-slate-900">
              {section.title}
              <ChevronDown className="size-4 -rotate-90 transition-transform group-open:rotate-0" />
            </summary>
            {rows.map((row) => (
              <div role="row" key={row.key} className={`${COLUMNS} border-b border-slate-100 py-1.5`}>
                <span role="rowheader" className="whitespace-normal text-slate-500">{row.label}</span>
                <span role="cell" className="text-right">{formatMetric(row, metrics.planned, unit)}</span>
                <span role="cell" className="text-right">{formatMetric(row, metrics.actual, unit)}</span>
                <span role="cell" className="text-right font-semibold">{share(row, metrics, unit)}</span>
              </div>
            ))}
          </details>
        )
      })}
    </div>
  )
}
