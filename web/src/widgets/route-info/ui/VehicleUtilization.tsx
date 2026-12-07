import { metricsOf, useStore, type Route } from '@/entities/route'
import { cx } from '@/shared/ui'

const ROWS = [['cube', 'Cube'], ['pieces', 'Pieces'], ['revenue', 'Revenue'], ['weight', 'Weight']] as const
const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_5rem_5rem_3rem] gap-1.5 px-4 whitespace-nowrap'

/** What the planned destinations load into the assigned vehicle. */
export function VehicleUtilization({ route }: { route: Route }) {
  const { directory } = useStore()
  const capacity = directory.vehicles.find((v) => v.name === route.vehicle)
  const load = metricsOf(route).planned
  return (
    <div role="table" aria-label="Vehicle utilization">
      <div role="row" className={`${COLUMNS} border-b border-slate-200 bg-slate-50 py-2 font-semibold text-slate-900`}>
        <span role="columnheader">Vehicle Utilization</span>
        <span role="columnheader" className="text-right">Capacity</span>
        <span role="columnheader" className="text-right">Load</span>
        <span role="columnheader" className="text-right">%</span>
      </div>
      {!capacity && <p className="px-4 py-2 text-slate-500">Assign a vehicle to see how full it is.</p>}
      {capacity &&
        ROWS.map(([key, label]) => {
          // No limit, no share.
          const share = capacity[key] ? Math.round((load[key] / capacity[key]) * 100) : null
          return (
            <div role="row" key={key} className={`${COLUMNS} border-b border-slate-100 py-1.5`}>
              <span role="rowheader" className="text-slate-500">{label}</span>
              <span role="cell" className="text-right">{capacity[key] ? capacity[key].toLocaleString('en-US') : '–'}</span>
              <span role="cell" className="text-right">{load[key].toLocaleString('en-US', { maximumFractionDigits: 1 })}</span>
              {/* Revenue over its target is good news, the rest does not fit. */}
              <span role="cell" className={cx('text-right font-semibold', share !== null && share > 100 && key !== 'revenue' && 'text-red-700')}>{share === null ? '–' : `${share}%`}</span>
            </div>
          )
        })}
    </div>
  )
}
