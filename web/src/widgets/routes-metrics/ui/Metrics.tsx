import { ROUTE_STATUSES, STATUS_LABELS, VISIT_LABELS, VISIT_STATUSES } from '@/entities/route'
import { Bar } from '@/shared/ui'
import type { summarize } from '../model/summarize'

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0)
const hours = (minutes: number) => Math.round(minutes / 60)

function Ring({ value }: { value: number }) {
  return (
    <svg viewBox="0 0 36 36" className="size-8 -rotate-90" aria-hidden>
      <circle cx="18" cy="18" r="14" fill="none" strokeWidth="6" className="stroke-slate-200" />
      <circle cx="18" cy="18" r="14" fill="none" strokeWidth="6" pathLength="100" strokeDasharray={`${value} 100`} className="stroke-go-500" />
    </svg>
  )
}

function Block({ title, value, hint, ring, rows }: { title: string; value: string; hint?: string; ring?: number; rows: [string, string, number][] }) {
  return (
    <div className="flex flex-1 shrink-0 items-center gap-4 px-4 py-2">
      <div>
        <div className="font-medium whitespace-nowrap">{title}</div>
        <div className="flex items-center gap-2">
          <span className="text-3xl font-semibold whitespace-nowrap text-slate-900">{value}</span>
          {ring !== undefined && <Ring value={ring} />}
        </div>
        {hint && <div className="text-xs whitespace-nowrap text-slate-500">{hint}</div>}
      </div>
      <dl className="grid grid-cols-[auto_auto_auto] items-center gap-x-3 text-xs text-slate-500">
        {rows.map(([label, text, share]) => (
          <div key={label} className="contents">
            <dt>{label}</dt>
            <dd className="text-right whitespace-nowrap">{text}</dd>
            <dd><Bar value={share} color="bg-brand-800" className="w-14" /></dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function Metrics({ summary: s }: { summary: ReturnType<typeof summarize> }) {
  const completed = percent(s.byStatus.completed, s.total)
  const done = percent(s.visits.done, s.stops)
  // One line that scrolls sideways when narrow: wrapping would take the table's height.
  return (
    <div className="flex shrink-0 divide-x divide-slate-200 overflow-x-auto border-b border-slate-200">
      <Block
        title="Routes completed"
        value={`${completed}%`}
        ring={completed}
        rows={ROUTE_STATUSES.map((k) => [STATUS_LABELS[k], String(s.byStatus[k]), percent(s.byStatus[k], s.total)])}
      />
      <Block
        title="Destinations done"
        value={`${done}%`}
        ring={done}
        hint={`${s.stops} in total`}
        rows={VISIT_STATUSES.map((k) => [VISIT_LABELS[k], String(s.visits[k]), percent(s.visits[k], s.stops)])}
      />
      <Block
        title="Planned Time"
        value={`${hours(s.plannedMin)} hr`}
        rows={[
          ['Travel', `${hours(s.travelMin)} hr`, percent(s.travelMin, s.plannedMin)],
          ['Service', `${hours(s.serviceMin)} hr`, percent(s.serviceMin, s.plannedMin)],
          ['Wait', `${hours(s.waitMin)} hr`, percent(s.waitMin, s.plannedMin)],
        ]}
      />
      <Block title="Actual Time" value={`${hours(s.actualMin)} hr`} hint={`${percent(s.actualMin, s.plannedMin)}% of planned (estimate)`} rows={[]} />
    </div>
  )
}
