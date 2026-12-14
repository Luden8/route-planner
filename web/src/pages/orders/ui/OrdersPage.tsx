import { ArrowLeft, Ban, CalendarClock, Plus, RotateCcw, Route as RouteIcon, Trash2, Upload, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { ORDER_VIEWS, TerritoryFilter, canPlan, contains, isOpen, matchesOrder, orderStop, useOrders, useStore, useTerritories, type NewOrder, type Order } from '@/entities/route'
import { ImportDialog } from '@/features/import-addresses'
import { InsertStopDialog, PlanDialog } from '@/features/plan-stops'
import { Button, Field, Modal, cx, inputClass } from '@/shared/ui'
import { OrderDrawer } from './OrderDrawer'
import { OrdersTable } from './OrdersTable'

type Open =
  | { kind: 'edit'; order: Order | null }
  | { kind: 'remove'; orders: Order[] }
  | { kind: 'insert'; order: Order }
  | { kind: 'plan'; orders: Order[] }
  | { kind: 'reschedule'; orders: Order[] }
  | { kind: 'cancel'; orders: Order[] }
  | { kind: 'upload' }

const some = (orders: Order[]) => (orders.length === 1 ? `“${orders[0].contact.alias}”` : `${orders.length} orders`)

/** What is to be delivered: orders by state and day, planned into routes. */
export function OrdersPage() {
  const store = useStore()
  const book = useOrders()
  const places = useTerritories()
  const [territory, setTerritory] = useState(0)
  const [query, setQuery] = useState('')
  const [view, setView] = useState('open')
  const [day, setDay] = useState('')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [open, setOpen] = useState<Open | null>(null)
  const [newDay, setNewDay] = useState(store.today)
  const current = ORDER_VIEWS.find((v) => v.key === view)!
  // The lists are counted for the day and the search, so that each says what it would show.
  const area = places.territories?.find((t) => t.id === territory)
  const found = useMemo(
    () => (book.orders ?? []).filter((o) => (!day || o.scheduledFor === day) && (!area || contains(area.shape, o.contact)) && matchesOrder(o, query)),
    [book.orders, day, area, query],
  )
  const counts = useMemo(() => Object.fromEntries(ORDER_VIEWS.map((v) => [v.key, found.filter((o) => v.has.includes(o.status)).length])), [found])
  const shown = useMemo(() => found.filter((o) => current.has.includes(o.status)), [found, current])
  // Only what is in view is acted on: a hidden tick must not change anything.
  const chosen = shown.filter((o) => selected.has(o.id))
  const close = () => setOpen(null)
  const select = (ids: number[], on: boolean) =>
    setSelected((now) => {
      const next = new Set(now)
      for (const id of ids) on ? next.add(id) : next.delete(id)
      return next
    })
  // What was acted on is no longer chosen.
  const done = (ids: number[]) => (ok: boolean) => ok && select(ids, false)
  const save = (order: Order | null) => (value: NewOrder) => (order ? book.edit(order.id, value) : book.add([value]))

  return (
    <main className="flex h-screen flex-col gap-3 bg-slate-100 p-6 text-sm text-slate-700">
      <header className="flex flex-wrap items-center gap-3">
        <a href="#/routes" aria-label="Back to routes" className="rounded p-1.5 hover:bg-white"><ArrowLeft className="size-5" /></a>
        <h1 className="text-2xl font-semibold text-slate-900">Orders</h1>
        {book.orders && <span className="text-slate-500">{shown.length} orders</span>}
        <div className="ml-auto flex gap-2">
          <Button onClick={() => setOpen({ kind: 'upload' })}><Upload className="size-4" />Upload Orders</Button>
          <Button variant="primary" onClick={() => setOpen({ kind: 'edit', order: null })}><Plus className="size-4" />Create Order</Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="w-72">
          <input aria-label="Search orders" placeholder="Number, name, address, route…" className={inputClass} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="flex items-center gap-1">
          <input type="date" aria-label="Scheduled For Date" className={cx(inputClass, 'w-40')} value={day} onChange={(e) => setDay(e.target.value)} />
          {day && <button type="button" aria-label="Any day" title="Any day" onClick={() => setDay('')} className="rounded p-1.5 hover:bg-white"><X className="size-4" /></button>}
        </div>
        <TerritoryFilter territories={places.territories ?? []} value={area ? territory : 0} onChange={setTerritory} />
        <div role="group" aria-label="Orders to show" className="flex flex-wrap rounded-md border border-slate-300 bg-white p-0.5">
          {ORDER_VIEWS.map((v) => (
            <button key={v.key} type="button" aria-pressed={view === v.key} onClick={() => setView(v.key)} className={cx('rounded px-3 py-1', view === v.key && 'bg-brand-800 text-white')}>
              {v.label} <span className={view === v.key ? 'text-white/70' : 'text-slate-400'}>{counts[v.key]}</span>
            </button>
          ))}
        </div>
      </div>

      {chosen.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={!chosen.every(canPlan)} title="Scheduled and failed orders can be planned" onClick={() => setOpen({ kind: 'plan', orders: chosen })}><RouteIcon className="size-4" />Plan New Route ({chosen.length})</Button>
          <Button disabled={!chosen.every(isOpen)} onClick={() => setOpen({ kind: 'reschedule', orders: chosen })}><CalendarClock className="size-4" />Reschedule ({chosen.length})</Button>
          {chosen.every((o) => o.status === 'canceled') ? (
            <Button onClick={() => void book.restore(chosen.map((o) => o.id)).then(done(chosen.map((o) => o.id)))}><RotateCcw className="size-4" />Restore ({chosen.length})</Button>
          ) : (
            <Button disabled={!chosen.every((o) => isOpen(o) && o.status !== 'canceled')} onClick={() => setOpen({ kind: 'cancel', orders: chosen })}><Ban className="size-4" />Cancel Orders ({chosen.length})</Button>
          )}
          <Button onClick={() => setOpen({ kind: 'remove', orders: chosen })}><Trash2 className="size-4" />Delete ({chosen.length})</Button>
        </div>
      )}

      {book.error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">{book.error}</p>}
      {!book.orders && !book.error && <p className="text-slate-400">Loading…</p>}
      {book.orders?.length === 0 && <p>There are no orders. Create one, or upload a file of them.</p>}
      {!!book.orders?.length && !shown.length && <p>No order matches.</p>}
      {!!shown.length && (
        <OrdersTable
          orders={shown}
          selected={selected}
          onSelect={select}
          onEdit={(order) => setOpen({ kind: 'edit', order })}
          onInsert={(order) => setOpen({ kind: 'insert', order })}
          onRemove={(order) => setOpen({ kind: 'remove', orders: [order] })}
        />
      )}

      {open?.kind === 'edit' && <OrderDrawer order={open.order} day={day || ''} onClose={close} onSave={save(open.order)} />}
      {open?.kind === 'upload' && <ImportDialog orders={book.add} onClose={close} />}
      {open?.kind === 'plan' && <PlanDialog stops={open.orders.map(orderStop)} name="Route from Orders" day={day || open.orders[0].scheduledFor} onClose={close} />}
      {open?.kind === 'insert' && <InsertStopDialog stop={orderStop(open.order)} day={open.order.scheduledFor} onClose={close} onInserted={book.reload} />}
      {open?.kind === 'reschedule' && (
        <Modal title="Reschedule Orders" submitLabel="Reschedule" submitDisabled={!newDay} onClose={close} onSubmit={() => { const ids = open.orders.map((o) => o.id); void book.reschedule(ids, newDay).then(done(ids)); close() }}>
          <p>Move {some(open.orders)} to another day. A canceled order is brought back.</p>
          <Field label="Scheduled For"><input type="date" required autoFocus className={inputClass} value={newDay} onChange={(e) => setNewDay(e.target.value)} /></Field>
        </Modal>
      )}
      {open?.kind === 'cancel' && (
        <Modal title="Cancel Orders" submitLabel="Cancel Orders" onClose={close} onSubmit={() => { const ids = open.orders.map((o) => o.id); void book.cancel(ids).then(done(ids)); close() }}>
          <p>Cancel {some(open.orders)}? They stay in the list and can be restored. Routes keep their destinations.</p>
        </Modal>
      )}
      {open?.kind === 'remove' && (
        <Modal title="Delete Orders" submitLabel="Delete" onClose={close} onSubmit={() => { const ids = open.orders.map((o) => o.id); void book.remove(ids).then(done(ids)); close() }}>
          <p>Delete {some(open.orders)} for good? Routes keep their destinations.</p>
        </Modal>
      )}
    </main>
  )
}
