import type { RatingRecord } from './types'

/** What a customer chooses, from the best to the worst. */
export const SCORE_LABELS: Record<number, string> = {
  5: 'Very Satisfied',
  4: 'Satisfied',
  3: 'Neutral',
  2: 'Dissatisfied',
  1: 'Very Dissatisfied',
}
export const SCORES = [5, 4, 3, 2, 1]
export const MAX_COMMENT = 1000
export const MAX_QUESTION = 200
export const DEFAULT_QUESTION = 'How satisfied are you with the delivery?'

export interface RatingSummary {
  count: number
  /** 0 when nothing was rated. */
  average: number
  /** How many gave each score, 1 to 5. */
  counts: Record<number, number>
}

export function summarize(records: Pick<RatingRecord, 'score'>[]): RatingSummary {
  const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  let sum = 0
  for (const r of records) {
    counts[r.score] = (counts[r.score] ?? 0) + 1
    sum += r.score
  }
  return { count: records.length, average: records.length ? sum / records.length : 0, counts }
}

export interface DriverRating extends RatingSummary {
  driver: string
}

/** The ratings of each driver, the best average first; the routes with no driver are under "No driver". */
export function byDriver(records: Pick<RatingRecord, 'score' | 'driver'>[]): DriverRating[] {
  const groups = new Map<string, Pick<RatingRecord, 'score'>[]>()
  for (const r of records) {
    const key = r.driver ?? 'No driver'
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  return [...groups]
    .map(([driver, list]) => ({ driver, ...summarize(list) }))
    .sort((a, b) => b.average - a.average || b.count - a.count || a.driver.localeCompare(b.driver))
}

/** "4.3" for an average, "–" when there is none. */
export const averageText = (average: number, count: number) => (count === 0 ? '–' : average.toFixed(1))
