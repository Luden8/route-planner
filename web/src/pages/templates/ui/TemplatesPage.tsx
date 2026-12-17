import { ArrowLeft, CalendarClock, CalendarPlus, Play, SquareArrowOutUpRight, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useStore, type Route } from '@/entities/route'
import { ScheduleDialog } from '@/features/manage-templates'
import { formatDate } from '@/shared/lib'
import { Modal } from '@/shared/ui'

type Open = { kind: 'schedule'; id: string } | { kind: 'remove'; id: string }

const action = 'rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:hover:bg-transparent'

/**
 * Route templates: routes kept to make new ones from. The schedule of a template says on which days
 * a route is made, and how many days ahead.
 */
export function TemplatesPage() {
  const store = useStore()
  const [open, setOpen] = useState<Open | null>(null)
  const [note, setNote] = useState('')
  const close = () => setOpen(null)
  const target = (store.find(open?.id ?? '') ?? null) as Route | null

  return (
    <main className="h-screen overflow-auto bg-slate-100 p-6 text-sm text-slate-700">
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <a href="#/routes" aria-label="Back to routes" className="rounded p-1.5 hover:bg-white"><ArrowLeft className="size-5" /></a>
        <h1 className="text-2xl font-semibold text-slate-900">Route Templates</h1>
        <span className="text-slate-500">{store.templates.length} templates</span>
        {note && <span role="status" className="ml-auto text-slate-600">{note}</span>}
      </header>

      <section aria-label="Route templates" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        {store.templates.length === 0 ? (
          <p className="text-slate-500">There are no templates. Open a route and choose Create Route Template.</p>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-200 text-left">
                <th scope="col" className="py-1">Name</th>
                <th scope="col" className="px-2">Schedule</th>
                <th scope="col" className="px-2">Next Routes</th>
                <th scope="col" className="px-2">Routes Made</th>
                <th scope="col" className="px-2">User</th>
                <th scope="col" className="px-2">Vehicle</th>
                <th scope="col" className="px-2">Destinations</th>
                <th className="w-36" />
              </tr>
            </thead>
            <tbody>
              {store.templates.map((t) => {
                const plan = t.recurrence!
                return (
                  <tr key={t.id} className="border-b border-slate-100 align-top">
                    <th scope="row" className="py-1.5 text-left font-medium text-slate-900">{t.name}</th>
                    <td className="px-2 py-1.5">{plan.summary || 'No schedule'}</td>
                    <td className="px-2 py-1.5 text-xs">
                      {plan.upcoming.length === 0 ? '–' : plan.upcoming.slice(0, 3).map((d) => <div key={d}>{formatDate(d)}</div>)}
                    </td>
                    <td className="px-2 py-1.5">{plan.generated.length}</td>
                    <td className="px-2 py-1.5">{t.driver ?? 'Unassigned'}</td>
                    <td className="px-2 py-1.5">{t.vehicle ?? 'Unassigned'}</td>
                    <td className="px-2 py-1.5">{t.destinations.length - 1}</td>
                    <td className="text-right whitespace-nowrap">
                      <button type="button" aria-label={`Edit schedule of ${t.name}`} title="Edit Schedule" className={action} onClick={() => setOpen({ kind: 'schedule', id: t.id })}><CalendarPlus className="size-4" /></button>
                      <a href={`#/routes/${t.id}`} aria-label={`Edit route of ${t.name}`} title="Edit Route" className={`${action} inline-block`}><SquareArrowOutUpRight className="size-4" /></a>
                      <button
                        type="button"
                        aria-label={`Make routes now from ${t.name}`}
                        title="Make the routes that are due now"
                        className={action}
                        onClick={() => void store.makeFromTemplate(t.id).then((n) => n !== null && setNote(n ? `Made ${n} ${n === 1 ? 'route' : 'routes'} from ${t.name}` : `${t.name} has no route due`))}
                      >
                        <Play className="size-4" />
                      </button>
                      <button type="button" aria-label={`Remove ${t.name}`} title="Remove" className={action} onClick={() => setOpen({ kind: 'remove', id: t.id })}><Trash2 className="size-4" /></button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </section>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500"><CalendarClock className="size-4" />Routes are made by themselves for the days that are due, as far ahead as each schedule says.</p>

      {open?.kind === 'schedule' && target?.recurrence && <ScheduleDialog template={target} onClose={close} />}
      {open?.kind === 'remove' && target && (
        <Modal
          title="Remove Template"
          submitLabel="Remove"
          onClose={close}
          onSubmit={() => {
            store.removeTemplate(target.id)
            close()
          }}
        >
          <p>Remove “{target.name}”? The routes it made stay.</p>
        </Modal>
      )}
    </main>
  )
}
