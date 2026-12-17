import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { MAX_RULE_RANGES, MAX_SERVICE_RULES, RANGE_METHODS, useStore, type QuantityRange, type ServiceRule } from '@/entities/route'
import { Button, Field, Modal, inputClass } from '@/shared/ui'

type Open = { kind: 'edit'; rule: ServiceRule; name: string | null } | { kind: 'remove'; name: string }

const action = 'rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:hover:bg-transparent'

const blank = (): ServiceRule => ({ name: '', serviceType: '', customer: '', baseSeconds: 300, impactType: 'absolute', priority: 1, ranges: [] })
const newRange = (): QuantityRange => ({ min: 1, max: 0, method: 'per_unit', impact: 30 })

const describe = (r: QuantityRange, relative: boolean) => {
  const span = r.max > 0 ? `${r.min}–${r.max}` : `${r.min}+`
  const unit = relative ? '%' : ' s'
  return `${span} pieces: ${r.method === 'per_unit' ? '+' + r.impact + unit + ' each' : '+' + r.impact + unit}${r.method === 'threshold' ? ' from ' + r.min : ''}`
}

/**
 * Rules that work out how long a stop takes. A stop that comes from a file without a service
 * time is given the time of the rule that fits it; Route → Apply Service Time Rules does it for a route.
 */
export function ServiceRulesPage() {
  const store = useStore()
  const { serviceRules } = store.directory
  const [open, setOpen] = useState<Open | null>(null)
  const close = () => setOpen(null)
  const full = serviceRules.length >= MAX_SERVICE_RULES

  return (
    <main className="h-screen overflow-auto bg-slate-100 p-6 text-sm text-slate-700">
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <a href="#/routes" aria-label="Back to routes" className="rounded p-1.5 hover:bg-white"><ArrowLeft className="size-5" /></a>
        <h1 className="text-2xl font-semibold text-slate-900">Dynamic Service Time Rules</h1>
        <span className="text-slate-500">{serviceRules.length} rules</span>
        <Button variant="primary" className="ml-auto" disabled={full} title={full ? `At most ${MAX_SERVICE_RULES} rules` : undefined} onClick={() => setOpen({ kind: 'edit', rule: blank(), name: null })}>
          <Plus className="size-4" />Add Dynamic Service Time Rule
        </Button>
      </header>

      <section aria-label="Service rules" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        {serviceRules.length === 0 ? (
          <p className="text-slate-500">There are no rules. A rule gives a stop of a service type a base duration, and adds to it for the pieces it carries.</p>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-200 text-left">
                <th scope="col" className="py-1">Name</th>
                <th scope="col" className="px-2">Service Type</th>
                <th scope="col" className="px-2">Customer</th>
                <th scope="col" className="px-2">Base Duration</th>
                <th scope="col" className="px-2">Priority</th>
                <th scope="col" className="px-2">Quantity Ranges</th>
                <th className="w-24" />
              </tr>
            </thead>
            <tbody>
              {serviceRules.map((rule) => (
                <tr key={rule.name} className="border-b border-slate-100 align-top">
                  <th scope="row" className="py-1.5 text-left font-medium text-slate-900">{rule.name}</th>
                  <td className="px-2 py-1.5">{rule.serviceType}</td>
                  <td className="px-2 py-1.5">{rule.customer || 'Any'}</td>
                  <td className="px-2 py-1.5">{rule.baseSeconds} s</td>
                  <td className="px-2 py-1.5">{rule.priority}</td>
                  <td className="px-2 py-1.5 text-xs">
                    {rule.ranges.length === 0 ? '–' : rule.ranges.map((r, i) => <div key={i}>{describe(r, rule.impactType === 'relative')}</div>)}
                  </td>
                  <td className="text-right whitespace-nowrap">
                    <button type="button" aria-label={`Edit ${rule.name}`} title="Edit" className={action} onClick={() => setOpen({ kind: 'edit', rule, name: rule.name })}><Pencil className="size-4" /></button>
                    <button type="button" aria-label={`Delete ${rule.name}`} title="Delete" className={action} onClick={() => setOpen({ kind: 'remove', name: rule.name })}><Trash2 className="size-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {open?.kind === 'edit' && <RuleDialog rule={open.rule} existing={serviceRules.map((r) => r.name).filter((n) => n !== open.name)} onClose={close} onSave={(rule) => {
        if (open.name === null) store.addServiceRule(rule)
        else store.saveServiceRule(open.name, rule)
        close()
      }} />}
      {open?.kind === 'remove' && (
        <Modal
          title="Delete Rule"
          submitLabel="Delete"
          onClose={close}
          onSubmit={() => {
            store.removeServiceRule(open.name)
            close()
          }}
        >
          <p>Delete “{open.name}”? The routes keep the service time their stops have.</p>
        </Modal>
      )}
    </main>
  )
}

function RuleDialog({ rule, existing, onClose, onSave }: { rule: ServiceRule; existing: string[]; onClose: () => void; onSave: (rule: ServiceRule) => void }) {
  const [draft, setDraft] = useState(rule)
  const set = (change: Partial<ServiceRule>) => setDraft({ ...draft, ...change })
  const setRange = (i: number, change: Partial<QuantityRange>) => set({ ranges: draft.ranges.map((r, at) => (at === i ? { ...r, ...change } : r)) })
  const whole = (text: string) => Math.max(0, Math.floor(Number(text) || 0))
  const relative = draft.impactType === 'relative'

  const blocker =
    !draft.name.trim() || !draft.serviceType.trim() ? 'A name and a service type are needed'
    : existing.includes(draft.name.trim()) ? 'There is a rule of that name'
    : draft.ranges.some((r) => r.max > 0 && r.max < r.min) ? 'A range must not end before it starts'
    : relative && draft.ranges.some((r) => r.impact > 1000) ? 'A percent is at most 1000'
    : null

  return (
    <Modal title={draft.name && rule.name ? 'Edit Service Time Rule' : 'Add Service Time Rule'} submitLabel="Save" submitDisabled={!!blocker} onClose={onClose} onSubmit={() => onSave({ ...draft, name: draft.name.trim(), serviceType: draft.serviceType.trim(), customer: draft.customer.trim() })}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Rule Name"><input autoFocus required maxLength={100} className={inputClass} value={draft.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Service Type"><input required maxLength={100} className={inputClass} value={draft.serviceType} onChange={(e) => set({ serviceType: e.target.value })} /></Field>
        <Field label="Customer (optional)"><input maxLength={100} className={inputClass} value={draft.customer} onChange={(e) => set({ customer: e.target.value })} /></Field>
        <Field label="Priority"><input type="number" min={0} className={inputClass} value={draft.priority} onChange={(e) => set({ priority: whole(e.target.value) })} /></Field>
        <Field label="Base Duration, sec"><input type="number" min={0} max={86400} className={inputClass} value={draft.baseSeconds} onChange={(e) => set({ baseSeconds: whole(e.target.value) })} /></Field>
        <Field label="Impact Type">
          <select className={inputClass} value={draft.impactType} onChange={(e) => set({ impactType: e.target.value as ServiceRule['impactType'] })}>
            <option value="absolute">Absolute (sec)</option>
            <option value="relative">Relative (%)</option>
          </select>
        </Field>
      </div>
      <fieldset className="mt-3 space-y-2">
        <legend className="mb-1 text-xs font-medium text-slate-500">Quantity Ranges (pieces)</legend>
        {draft.ranges.map((r, i) => (
          <div key={i} className="flex items-end gap-2">
            <Field label="Min"><input type="number" min={0} aria-label={`Range ${i + 1} min`} className={inputClass} value={r.min} onChange={(e) => setRange(i, { min: whole(e.target.value) })} /></Field>
            <Field label="Max (0: no limit)"><input type="number" min={0} aria-label={`Range ${i + 1} max`} className={inputClass} value={r.max} onChange={(e) => setRange(i, { max: whole(e.target.value) })} /></Field>
            <Field label="Method">
              <select aria-label={`Range ${i + 1} method`} className={inputClass} value={r.method} onChange={(e) => setRange(i, { method: e.target.value as QuantityRange['method'] })}>
                {Object.entries(RANGE_METHODS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
            <Field label={relative ? 'Impact, %' : 'Impact, sec'}><input type="number" min={0} aria-label={`Range ${i + 1} impact`} className={inputClass} value={r.impact} onChange={(e) => setRange(i, { impact: whole(e.target.value) })} /></Field>
            <button type="button" aria-label={`Remove range ${i + 1}`} className={action} onClick={() => set({ ranges: draft.ranges.filter((_, at) => at !== i) })}><Trash2 className="size-4" /></button>
          </div>
        ))}
        {draft.ranges.length < MAX_RULE_RANGES && <Button onClick={() => set({ ranges: [...draft.ranges, newRange()] })}><Plus className="size-4" />Add Quantity Range</Button>}
      </fieldset>
      {blocker && <p role="alert" className="mt-2 text-xs text-red-700">{blocker}</p>}
    </Modal>
  )
}
