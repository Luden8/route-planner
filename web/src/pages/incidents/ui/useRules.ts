import { useState } from 'react'
import { DEFAULT_RULES, rulesValid, type IncidentRules } from '@/entities/route'

const KEY = 'incident-rules'

/** The rules of what is an incident, as the office chose them in this browser. */
export function useRules(): [IncidentRules, (rules: IncidentRules) => void] {
  const [rules, setRules] = useState<IncidentRules>(() => {
    try {
      const saved = { ...DEFAULT_RULES, ...(JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<IncidentRules> | null) }
      return rulesValid(saved) ? saved : DEFAULT_RULES
    } catch {
      return DEFAULT_RULES
    }
  })
  return [
    rules,
    (next) => {
      setRules(next)
      try {
        localStorage.setItem(KEY, JSON.stringify(next))
      } catch {
        // Private mode: the choice lasts until the page is closed.
      }
    },
  ]
}
