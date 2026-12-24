import { ArrowLeft, GripVertical, MoreVertical, Plus, Shuffle } from 'lucide-react'
import { useState } from 'react'
import {
  ASSIGNEES, MAX_DASHBOARD_DAYS, Status, assignBlocker, daysOf, proposeAssignments, routesOfDay, useStore,
  type Assignee, type Route,
} from '@/entities/route'
import { RouteDialog, useRouteMenu, type DialogState } from '@/features/manage-routes'
import { addDays, formatDate, openRoute } from '@/shared/lib'
import { Button, Field, Menu, Modal, cx, inputClass } from '@/shared/ui'

/** The place something is dropped on or picked: a name and a day, or Unassigned (null) for a whole row. */
interface Place {
  to: string | null
  day?: string
}
type Open = { kind: 'confirm'; route: Route; place: Place } | { kind: 'pick'; place: Place } | { kind: 'auto' }

const UNASSIGNED = 'Unassigned'

/**
 * Who does which route on which day, on one page: a row for each user, vehicle or facility, a column for each
 * day, and the routes without one at the bottom. A route is given by dragging it, by choosing it in a cell, or
 * by Auto Assign.
 */
export function AssignmentsPage() {
  const store = useStore()
  const [tab, setTab] = useState<Assignee>('driver')
  const [from, setFrom] = useState(store.today)
  const [to, setTo] = useState(addDays(store.today, MAX_DASHBOARD_DAYS - 1))
  const [days, setDays] = useState(() => daysOf(store.today, addDays(store.today, MAX_DASHBOARD_DAYS - 1)) ?? [])
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<Open | null>(null)
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [dragged, setDragged] = useState<string | null>(null)
  const menu = useRouteMenu(setDialog)
  const kind = ASSIGNEES.find((a) => a.key === tab)!
  const { directory } = store

  const names = tab === 'driver' ? directory.drivers : tab === 'vehicle' ? directory.vehicles.map((v) => v.name) : directory.facilities
  const shown = names.filter((n) => n.toLowerCase().includes(search.trim().toLowerCase()))
  const inRange = store.routes.filter((r) => days.includes(r.date))
  const cell = (name: string | null, day: string) => routesOfDay(inRange, day).filter((r) => (r[tab] ?? null) === name)
  const rangeError = daysOf(from, to) ? null : `Choose from one to ${MAX_DASHBOARD_DAYS} days`

  const place = (to: string | null, day?: string) => ({
    onDragOver: (e: React.DragEvent) => dragged && e.preventDefault(),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const route = store.routes.find((r) => r.id === dragged)
      setDragged(null)
      if (route) setOpen({ kind: 'confirm', route, place: { to, day } })
    },
  })

  const chip = (r: Route) => (
    <li
      key={r.id}
      draggable
      aria-label={r.name}
      onDragStart={() => setDragged(r.id)}
      onDragEnd={() => setDragged(null)}
      className="flex items-start gap-1 rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-xs"
    >
      <GripVertical className="mt-0.5 size-3 shrink-0 text-slate-400" />
      <span className="min-w-0 flex-1">
        <button type="button" onClick={() => openRoute(r.id)} title={r.name} className="block w-full truncate text-left font-medium text-slate-900 hover:underline">
          {r.name}
        </button>
        <span className="flex items-center gap-1.5 text-slate-500">{formatClock(r.startMinutes)}<Status status={r.status} /></span>
      </span>
      <Menu label={<MoreVertical role="img" aria-label={`Actions of ${r.name}`} className="size-3.5" />} caret={false} align="right" items={menu(r)} />
    </li>
  )

  return (
    <main className="flex h-screen flex-col bg-slate-100 p-6 text-sm text-slate-700">
      <header className="mb-3 flex flex-wrap items-center gap-3">
        <a href="#/routes" aria-label="Back to routes" className="rounded p-1.5 hover:bg-white"><ArrowLeft className="size-5" /></a>
        <h1 className="text-2xl font-semibold text-slate-900">Assignment Dashboard</h1>
        <div role="tablist" aria-label="Assign to" className="ml-4 inline-flex rounded-md bg-white p-0.5 shadow-sm">
          {ASSIGNEES.map((a) => (
            <button
              key={a.key}
              type="button"
              role="tab"
              aria-selected={tab === a.key}
              onClick={() => setTab(a.key)}
              className={cx('rounded px-3 py-1.5 font-medium', tab === a.key ? 'bg-brand-800 text-white' : 'hover:bg-slate-100')}
            >
              {a.tab}
            </button>
          ))}
        </div>
        <div className="w-48">
          <input aria-label="Search" placeholder={`Search ${kind.tab.toLowerCase()}`} className={inputClass} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <form
          aria-label="Scheduled For"
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const next = daysOf(from, to)
            if (next) setDays(next)
          }}
        >
          <Field label="Scheduled For"><input type="date" aria-label="From" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To"><input type="date" aria-label="To" className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <Button type="submit" disabled={!!rangeError}>Apply</Button>
          {rangeError && <span role="alert" className="pb-2 text-red-700">{rangeError}</span>}
        </form>
        <div className="ml-auto flex gap-2">
          <Button onClick={() => setOpen({ kind: 'auto' })}><Shuffle className="size-4" />Auto Assign</Button>
          <Button variant="primary" onClick={() => setDialog({ kind: 'create', ids: [] })}><Plus className="size-4" />New Route</Button>
        </div>
      </header>

      <section aria-label="Assignments" className="min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200 bg-white shadow-sm">
        <table className="w-full table-fixed border-collapse">
          <thead className="sticky top-0 z-10 bg-white">
            <tr className="border-b border-slate-200">
              <th scope="col" className="w-44 px-2 py-2 text-left">{kind.tab}</th>
              {days.map((d) => (
                <th key={d} scope="col" aria-current={d === store.today ? 'date' : undefined} className={cx('px-2 py-2 text-left', d === store.today && 'bg-brand-50 text-brand-800')}>
                  {formatDate(d)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr><td colSpan={days.length + 1} className="px-2 py-3 text-slate-500">{names.length === 0 ? `There are no ${kind.tab.toLowerCase()}. Add them on the Team page.` : 'Nothing matches the search.'}</td></tr>
            )}
            {[...shown, null].map((name) => (
              <tr key={name ?? UNASSIGNED} aria-label={name ?? UNASSIGNED} className={cx('border-b border-slate-100 align-top', name === null && 'bg-amber-50/40')} {...place(name)}>
                <th scope="row" className="px-2 py-1.5 text-left font-medium text-slate-900">{name ?? UNASSIGNED}</th>
                {days.map((d) => {
                  const routes = cell(name, d)
                  return (
                    <td key={d} className="px-1 py-1" {...place(name, d)}>
                      <ul className="max-h-72 space-y-1 overflow-y-auto">{routes.map(chip)}</ul>
                      {name !== null && (
                        <button
                          type="button"
                          aria-label={`Assign a route to ${name} on ${formatDate(d)}`}
                          onClick={() => setOpen({ kind: 'pick', place: { to: name, day: d } })}
                          className="mt-1 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Plus className="size-3.5" />
                        </button>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {open?.kind === 'confirm' && <Confirm tab={tab} route={open.route} to={open.place.to} onClose={() => setOpen(null)} />}
      {open?.kind === 'pick' && <Pick tab={tab} to={open.place.to!} day={open.place.day!} routes={routesOfDay(inRange, open.place.day!)} onClose={() => setOpen(null)} />}
      {open?.kind === 'auto' && <Auto tab={tab} names={names} routes={inRange} onClose={() => setOpen(null)} />}
      {dialog && <RouteDialog state={dialog} onClose={() => setDialog(null)} onCreated={openRoute} onRemoved={() => undefined} />}
    </main>
  )
}

const formatClock = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** The question that follows a drop: "All associated parameters update automatically", so it is asked once. */
function Confirm({ tab, route, to, onClose }: { tab: Assignee; route: Route; to: string | null; onClose: () => void }) {
  const store = useStore()
  const one = ASSIGNEES.find((a) => a.key === tab)!.one
  const blocker = assignBlocker(route, tab, to)
  return (
    <Modal
      title="Assign Route"
      submitLabel={to === null ? 'Unassign' : 'Assign'}
      submitDisabled={!!blocker}
      onClose={onClose}
      onSubmit={() => {
        store.update(route.id, { [tab]: to })
        onClose()
      }}
    >
      <p>{to === null ? <>Take the {one.toLowerCase()} off <b>{route.name}</b>?</> : <>Give <b>{route.name}</b> to <b>{to}</b>?</>}</p>
      {blocker && <p role="alert" className="text-red-700">{blocker}</p>}
    </Modal>
  )
}

/** A position was clicked: the routes of that day to choose from. */
function Pick({ tab, to, day, routes, onClose }: { tab: Assignee; to: string; day: string; routes: Route[]; onClose: () => void }) {
  const store = useStore()
  const choices = routes.filter((r) => r[tab] !== to)
  const [id, setId] = useState('')
  const route = choices.find((r) => r.id === id)
  const blocker = route ? assignBlocker(route, tab, to) : null
  return (
    <Modal
      title={`Assign Route to ${to}`}
      submitLabel="Assign"
      submitDisabled={!route || !!blocker}
      onClose={onClose}
      onSubmit={() => {
        if (route) store.update(route.id, { [tab]: to })
        onClose()
      }}
    >
      <p className="text-slate-600">{formatDate(day)}</p>
      {choices.length === 0 ? (
        <p className="text-slate-500">There are no other routes on this day.</p>
      ) : (
        <Field label="Route">
          <select className={inputClass} value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">Choose a route</option>
            {choices.map((r) => <option key={r.id} value={r.id}>{r.name}{r[tab] ? ` (${r[tab]})` : ''}</option>)}
          </select>
        </Field>
      )}
      {blocker && <p role="alert" className="text-red-700">{blocker}</p>}
    </Modal>
  )
}

/** What Auto Assign would do, to look over before it is done. */
function Auto({ tab, names, routes, onClose }: { tab: Assignee; names: string[]; routes: Route[]; onClose: () => void }) {
  const store = useStore()
  const kind = ASSIGNEES.find((a) => a.key === tab)!
  const proposals = proposeAssignments(routes, tab, names)
  return (
    <Modal
      title="Auto Assignment"
      submitLabel="Assign"
      submitDisabled={proposals.length === 0}
      wide
      onClose={onClose}
      onSubmit={() => {
        for (const p of proposals) store.update(p.route.id, { [tab]: p.to })
        onClose()
      }}
    >
      {proposals.length === 0 ? (
        <p className="text-slate-500">Nothing to assign: every route of these days has a {kind.one.toLowerCase()} or cannot be changed.</p>
      ) : (
        <table className="w-full">
          <thead>
            <tr className="border-b border-slate-200 text-left">
              <th scope="col" className="py-1">Route</th>
              <th scope="col" className="px-2">Date</th>
              <th scope="col" className="px-2">Status</th>
              <th scope="col" className="px-2">{kind.one}</th>
            </tr>
          </thead>
          <tbody>
            {proposals.map(({ route, to }) => (
              <tr key={route.id} className="border-b border-slate-100">
                <th scope="row" className="py-1 text-left font-medium text-slate-900">{route.name}</th>
                <td className="px-2">{formatDate(route.date)}</td>
                <td className="px-2"><Status status={route.status} /></td>
                <td className="px-2">{to}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  )
}
