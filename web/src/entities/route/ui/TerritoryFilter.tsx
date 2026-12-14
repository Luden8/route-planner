import type { Territory } from '../model/types'
import { inputClass } from '@/shared/ui'

/** Narrows a list to what is in one territory; 0 is anywhere. */
export function TerritoryFilter({ territories, value, onChange }: { territories: Territory[]; value: number; onChange: (id: number) => void }) {
  if (territories.length === 0) return null
  return (
    <select aria-label="Territory" className={`${inputClass} w-48`} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      <option value={0}>Any territory</option>
      {territories.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
    </select>
  )
}
