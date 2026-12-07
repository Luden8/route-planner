import { scheduleOf } from '../model/math'
import type { Insertion, Route } from '../model/types'

const added = (value: number, base: number, unit: string, digits: number) =>
  `+${value.toFixed(digits)} ${unit}${base > 0 ? ` (+${Math.round((value / base) * 100)}%)` : ''}`

/** The routes that would take a destination, with what each would add to its time and distance. */
export function InsertionOptions({ legend, options, routes, chosen, onChoose }: {
  legend: string
  options: Insertion[]
  routes: Route[]
  chosen: number
  onChoose: (index: number) => void
}) {
  return (
    <fieldset className="space-y-1">
      <legend className="mb-1 text-xs font-medium text-slate-500">{legend}</legend>
      {options.map((option, i) => {
        const route = routes.find((r) => r.id === option.routeId)
        const base = route && scheduleOf(route)
        return (
          <label key={option.routeId} className="flex items-start gap-2">
            <input type="radio" name="route" className="mt-1 accent-brand-800" checked={i === chosen} onChange={() => onChoose(i)} />
            <span>
              <span className="block text-slate-900">{route?.name}</span>
              <span className="text-xs text-slate-500">
                {added(option.extraMin, base?.durationMin ?? 0, 'min', 0)}, {added(option.extraKm, base?.distanceKm ?? 0, 'km', 1)}
                {option.late > 0 && `, ${option.late} more late`}
              </span>
            </span>
          </label>
        )
      })}
    </fieldset>
  )
}
