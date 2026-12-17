import { useVirtualizer } from '@tanstack/react-virtual'
import { useMemo, useRef } from 'react'
import { STOP_TYPE_LABELS, VisitBadge, formatWindows, scheduleOf, type Route } from '@/entities/route'
import { formatDate, formatDayTime, routeHref } from '@/shared/lib'

const ROW = 40
const COLUMNS: [string, number][] = [['Alias', 140], ['Address', 280], ['Route Name', 250], ['#', 48], ['Date', 110], ['Arrival', 90], ['Time Windows', 160], ['Type', 90], ['Status', 90], ['Order ID', 110]]
const cell = (i: number) => ({ flex: `${COLUMNS[i][1]} 0 ${COLUMNS[i][1]}px`, minWidth: 0 })

/** Every destination of the listed routes, without their starts. */
export function DestinationsTable({ routes }: { routes: Route[] }) {
  const rows = useMemo(() => routes.flatMap((route) => route.destinations.flatMap((stop, i) => (stop.isDepot ? [] : [{ route, stop, i }]))), [routes])
  const scroller = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: () => ROW, overscan: 12 })

  return (
    <>
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto">
        <div role="table" aria-label="Destinations" aria-rowcount={rows.length + 1} className="whitespace-nowrap" style={{ minWidth: COLUMNS.reduce((n, c) => n + c[1], 0) }}>
          <div role="row" className="sticky top-0 z-10 flex h-10 items-center bg-slate-50 font-semibold text-slate-900 shadow-[0_1px_0] shadow-slate-200">
            {COLUMNS.map(([label], i) => (
              <div role="columnheader" key={label} style={cell(i)} className="px-2">{label}</div>
            ))}
          </div>
          <div className="relative" style={{ height: virtual.getTotalSize() }}>
            {virtual.getVirtualItems().map((item) => {
              const { route, stop, i } = rows[item.index]
              const values = [
                stop.alias,
                stop.address,
                <a href={routeHref(route.id)} className="hover:text-brand-600 hover:underline">{route.name}</a>,
                i,
                formatDate(route.date),
                <span className={scheduleOf(route).late[i] ? 'font-semibold text-red-700' : undefined}>{formatDayTime(scheduleOf(route).arrivals[i])}</span>,
                formatWindows(stop.timeWindows),
                STOP_TYPE_LABELS[stop.stopType],
                <VisitBadge status={stop.visitStatus} />,
                stop.orderNo,
              ]
              return (
                <div role="row" key={`${route.id}:${stop.id}`} style={{ height: ROW, transform: `translateY(${item.start}px)` }} className="absolute inset-x-0 top-0 flex items-center border-b border-slate-100 hover:bg-slate-50">
                  {values.map((value, c) => (
                    <div role="cell" key={c} style={cell(c)} className="truncate px-2">{value}</div>
                  ))}
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <footer className="border-t border-slate-200 px-4 py-2"><b>{rows.length}</b> destinations in {routes.length} routes</footer>
    </>
  )
}
