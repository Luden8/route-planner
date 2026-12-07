import { useState } from 'react'
import { METRIC_SECTIONS } from '@/entities/route'
import { Button, Drawer } from '@/shared/ui'

const KEY = 'hidden-metrics'

/** Which metric rows are hidden, remembered in this browser. */
export function useHiddenMetrics(): [string[], (hidden: string[]) => void] {
  const [hidden, setHidden] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
      return Array.isArray(saved) ? saved.filter((v) => typeof v === 'string') : []
    } catch {
      return []
    }
  })
  return [
    hidden,
    (next) => {
      setHidden(next)
      try {
        localStorage.setItem(KEY, JSON.stringify(next))
      } catch {
        // Private mode: the choice lasts until the page is closed.
      }
    },
  ]
}

export function MetricColumnsDrawer({ hidden, onApply, onClose }: { hidden: string[]; onApply: (hidden: string[]) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(hidden)
  const [search, setSearch] = useState('')
  const show = (keys: string[], visible: boolean) => setDraft((d) => (visible ? d.filter((k) => !keys.includes(k)) : [...new Set([...d, ...keys])]))
  const all = METRIC_SECTIONS.flatMap((s) => s.rows.map((r) => r.key))
  const box = (label: string, keys: string[], strong = false) => (
    <label className={`flex items-center gap-2 py-1 ${strong ? 'font-semibold' : 'pl-6'}`}>
      <input type="checkbox" className="size-4 accent-brand-800" checked={keys.every((k) => !draft.includes(k))} onChange={(e) => show(keys, e.target.checked)} />
      {label}
    </label>
  )
  return (
    <Drawer
      title="Display Columns"
      width="max-w-md"
      onClose={onClose}
      footer={
        <>
          <Button className="mr-auto" onClick={() => setDraft([])}>Reset to Default</Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => { onApply(draft); onClose() }}>Apply</Button>
        </>
      }
    >
      <div className="flex-1 overflow-auto px-5 py-3 text-sm">
        <input aria-label="Search columns" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className="mb-2 w-full rounded-md border border-slate-200 px-3 py-1.5 outline-none focus:border-brand-600" />
        {box('Select All', all, true)}
        {METRIC_SECTIONS.map((section) => {
          const rows = section.rows.filter((r) => r.label.toLowerCase().includes(search.trim().toLowerCase()))
          if (rows.length === 0) return null
          return (
            <fieldset key={section.title} className="border-t border-slate-100 py-2">
              {box(section.title, section.rows.map((r) => r.key), true)}
              {rows.map((r) => <div key={r.key}>{box(r.label, [r.key])}</div>)}
            </fieldset>
          )
        })}
      </div>
    </Drawer>
  )
}
