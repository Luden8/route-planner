import { ChevronDown, Search } from 'lucide-react'
import { useState } from 'react'
import { ROUTE_STATUSES, STATUS_LABELS, UNASSIGNED, type Route, type RouteStatus } from '@/entities/route'
import { Button, inputClass } from '@/shared/ui'
import { EMPTY_FILTERS, type Bounds, type Filters } from '../model/filters'

type ListKey = 'status' | 'driver' | 'vehicle' | 'facility' | 'contract'
type RangeKey = 'hours' | 'km'

const RANGES: [RangeKey, string][] = [
  ['hours', 'Planned Total Route Duration (h)'],
  ['km', 'Planned Total Distance (km)'],
]

export function FilterPanel({ value, routes, onApply }: { value: Filters; routes: Route[]; onApply: (f: Filters) => void }) {
  const [draft, setDraft] = useState(value)
  const [search, setSearch] = useState('')
  const unique = (values: (string | null)[]) => [...new Set(values.map((v) => v ?? UNASSIGNED))].sort()
  const sections: [ListKey, string, string[]][] = [
    ['status', 'Status', ROUTE_STATUSES],
    ['driver', 'User', unique(routes.map((r) => r.driver))],
    ['vehicle', 'Vehicle', unique(routes.map((r) => r.vehicle))],
    ['facility', 'Facility', unique(routes.map((r) => r.facility))],
    ['contract', 'Contract', unique(routes.map((r) => r.contract))],
  ]
  const toggle = (key: ListKey, option: string) => {
    const list = draft[key] as string[]
    setDraft({ ...draft, [key]: list.includes(option) ? list.filter((o) => o !== option) : [...list, option] })
  }
  const bound = (key: RangeKey, side: keyof Bounds, text: string) =>
    setDraft({ ...draft, [key]: { ...draft[key], [side]: text === '' ? null : Math.max(0, Number(text)) } })
  const needle = search.trim().toLowerCase()
  const matches = (title: string) => title.toLowerCase().includes(needle)

  const section = (key: string, title: string, chosen: boolean, children: React.ReactNode) =>
    matches(title) && (
      <details key={key} open={chosen || undefined} className="group border-b border-slate-100 px-3 py-2">
        <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
          {title}
          <ChevronDown className="size-4 -rotate-90 transition-transform group-open:rotate-0" />
        </summary>
        <div className="pt-1">{children}</div>
      </details>
    )

  return (
    <div className="w-80">
      <label className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
        <Search className="size-4 text-slate-400" />
        <input aria-label="Search filters" placeholder="Search Filters" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full outline-none" />
      </label>
      <div className="max-h-80 overflow-auto">
        {sections.map(([key, title, options]) =>
          section(
            key,
            title,
            draft[key].length > 0,
            options.map((option) => (
              <label key={option} className="flex items-center gap-2 py-1">
                <input type="checkbox" className="size-4 accent-brand-800" checked={(draft[key] as string[]).includes(option)} onChange={() => toggle(key, option)} />
                {key === 'status' ? STATUS_LABELS[option as RouteStatus] : option}
              </label>
            )),
          ),
        )}
        {RANGES.map(([key, title]) =>
          section(
            key,
            title,
            draft[key].min !== null || draft[key].max !== null,
            <div className="flex gap-2 py-1">
              {(['min', 'max'] as const).map((side) => (
                <input key={side} type="number" min={0} aria-label={`${title}, ${side}`} placeholder={side === 'min' ? 'From' : 'To'} className={inputClass} value={draft[key][side] ?? ''} onChange={(e) => bound(key, side, e.target.value)} />
              ))}
            </div>,
          ),
        )}
      </div>
      <div className="flex justify-between border-t border-slate-100 p-3">
        <Button onClick={() => onApply(EMPTY_FILTERS)}>Reset</Button>
        <Button variant="primary" onClick={() => onApply(draft)}>Apply</Button>
      </div>
    </div>
  )
}
