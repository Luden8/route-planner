import { useState } from 'react'
import { Button, Field, MenuList, RangeCalendar, inputClass } from '@/shared/ui'
import { DATE_FIELDS, DATE_PRESETS, type DateField, type DatePreset, type DateRange } from '../model/filters'

export function DateMenu({ field, preset, custom, onField, onPick }: {
  field: DateField
  preset: DatePreset
  custom: DateRange
  onField: (field: DateField) => void
  onPick: (preset: DatePreset, range?: DateRange) => void
}) {
  const [range, setRange] = useState(custom)
  return (
    <div className="flex">
      <div className="max-h-96 w-48 overflow-auto border-r border-slate-100">
        <MenuList
          close={() => {}}
          items={[
            ...(Object.keys(DATE_FIELDS) as DateField[]).map((key) => ({ label: DATE_FIELDS[key], checked: key === field, onSelect: () => onField(key) })),
            'separator' as const,
            ...(Object.keys(DATE_PRESETS) as (keyof typeof DATE_PRESETS)[]).map((key) => ({
              label: DATE_PRESETS[key],
              checked: key === preset,
              onSelect: () => onPick(key),
            })),
          ]}
        />
      </div>
      <div className="space-y-3 p-3">
        <RangeCalendar value={range} onChange={setRange} />
        <div className="grid grid-cols-2 gap-2">
        <Field label="From">
          <input type="date" className={inputClass} value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
        </Field>
        <Field label="To">
          <input type="date" className={inputClass} value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
        </Field>
        </div>
        <Button variant="primary" disabled={!range.from || !range.to || range.from > range.to} onClick={() => onPick('custom', range)}>
          Apply
        </Button>
      </div>
    </div>
  )
}
