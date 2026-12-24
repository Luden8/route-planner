import { GripVertical, X } from 'lucide-react'
import { useState } from 'react'
import { METRIC_SECTIONS, arrangeSections, type MetricLayout } from '@/entities/route'
import { Button, Drawer, useDragSort } from '@/shared/ui'

/** What can be shown: sections of rows, each with a key and a name. */
export type Sections = { title: string; rows: { key: string; label: string }[] }[]

const EMPTY: MetricLayout = { hidden: [], order: [] }

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])

/** Which metric rows are shown and in what order, remembered in this browser. */
export function useMetricLayout(key = 'metric-layout'): [MetricLayout, (layout: MetricLayout) => void] {
  const [layout, setLayout] = useState<MetricLayout>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<MetricLayout> | null
      return { hidden: strings(saved?.hidden), order: strings(saved?.order) }
    } catch {
      return EMPTY
    }
  })
  return [
    layout,
    (next) => {
      setLayout(next)
      try {
        localStorage.setItem(key, JSON.stringify(next))
      } catch {
        // Private mode: the choice lasts until the page is closed.
      }
    },
  ]
}

const handle = 'cursor-grab rounded p-0.5 text-slate-400 hover:bg-slate-100'
const draggable = 'rounded data-[over]:ring-2 data-[over]:ring-brand-600'

export function MetricColumnsDrawer({ layout, onApply, onClose, sections: available = METRIC_SECTIONS }: { layout: MetricLayout; onApply: (layout: MetricLayout) => void; onClose: () => void; sections?: Sections }) {
  const [draft, setDraft] = useState(layout)
  const [search, setSearch] = useState('')
  const show = (keys: string[], visible: boolean) =>
    setDraft((d) => ({ ...d, hidden: visible ? d.hidden.filter((k) => !keys.includes(k)) : [...new Set([...d.hidden, ...keys])] }))
  const sections = arrangeSections(available, draft.order)
  const all = sections.flatMap((s) => s.rows.map((r) => r.key))
  // Titles and keys as one list: each is only ever compared with its own kind.
  const order = sections.flatMap((s) => [s.title, ...s.rows.map((r) => r.key)])
  const reorder = (next: string[]) => setDraft((d) => ({ ...d, order: next }))
  const titles = useDragSort(sections.map((s) => s.title), (next) => reorder([...next, ...all]))
  const rows = useDragSort(order, reorder)
  const shownCount = all.filter((k) => !draft.hidden.includes(k)).length

  const box = (label: string, keys: string[], strong = false) => (
    <label className={`flex items-center gap-2 py-1 ${strong ? 'font-semibold' : 'pl-6'}`}>
      <input type="checkbox" className="size-4 accent-brand-800" checked={keys.every((k) => !draft.hidden.includes(k))} onChange={(e) => show(keys, e.target.checked)} />
      {label}
    </label>
  )
  return (
    <Drawer
      title="Display Columns"
      width="max-w-3xl"
      onClose={onClose}
      footer={
        <>
          <Button className="mr-auto" onClick={() => setDraft(EMPTY)}>Reset to Default</Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => { onApply(draft); onClose() }}>Apply</Button>
        </>
      }
    >
      <div className="flex-1 overflow-auto px-5 py-3 text-sm">
        <input aria-label="Search columns" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className="mb-2 w-full rounded-md border border-slate-200 px-3 py-1.5 outline-none focus:border-brand-600" />
        {box('Select All', all, true)}
        {sections.map((section) => {
          const found = section.rows.filter((r) => r.label.toLowerCase().includes(search.trim().toLowerCase()))
          if (found.length === 0) return null
          return (
            <fieldset key={section.title} className="border-t border-slate-100 py-2">
              {box(section.title, section.rows.map((r) => r.key), true)}
              {found.map((r) => <div key={r.key}>{box(r.label, [r.key])}</div>)}
            </fieldset>
          )
        })}
      </div>
      <section aria-label="Arrange Columns" className="w-80 shrink-0 overflow-auto border-l border-slate-200 bg-brand-50 p-4 text-sm">
        <h3 className="mb-3 font-semibold text-slate-900">
          Arrange Columns <span className="rounded-full bg-brand-800 px-2 text-xs text-white">{shownCount}</span>
        </h3>
        {sections.map((section) => {
          const visible = section.rows.filter((r) => !draft.hidden.includes(r.key))
          if (visible.length === 0) return null
          return (
            <div key={section.title} {...titles.item(section.title)} className={`mb-2 bg-white p-2 ${draggable}`}>
              <div className="flex items-center gap-1 font-semibold">
                <button type="button" aria-label={`Move section ${section.title}`} className={handle} {...titles.keys(section.title)}><GripVertical className="size-4" /></button>
                {section.title}
              </div>
              <ul>
                {visible.map((r) => (
                  <li key={r.key} {...rows.item(r.key)} className={`flex items-center gap-1 pl-6 ${draggable}`}>
                    <button type="button" aria-label={`Move ${r.label}`} className={handle} {...rows.keys(r.key)}><GripVertical className="size-4" /></button>
                    <span className="mr-auto">{r.label}</span>
                    <button type="button" aria-label={`Hide ${r.label}`} onClick={() => show([r.key], false)} className="rounded p-0.5 hover:bg-slate-100"><X className="size-4" /></button>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </section>
    </Drawer>
  )
}
