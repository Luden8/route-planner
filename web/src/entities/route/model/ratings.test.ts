import { describe, expect, it } from 'vitest'
import { averageText, byDriver, summarize } from './ratings'

describe('summarize', () => {
  it('counts each score and averages', () => {
    const s = summarize([{ score: 5 }, { score: 4 }, { score: 4 }, { score: 1 }])
    expect(s.count).toBe(4)
    expect(s.average).toBe(3.5)
    expect(s.counts).toEqual({ 1: 1, 2: 0, 3: 0, 4: 2, 5: 1 })
  })
  it('has no average without ratings', () => {
    expect(summarize([]).average).toBe(0)
    expect(averageText(0, 0)).toBe('–')
    expect(averageText(4.25, 4)).toBe('4.3')
  })
})

describe('byDriver', () => {
  it('puts the best average first and names a missing driver', () => {
    const list = byDriver([
      { driver: 'Ann', score: 3 },
      { driver: 'Bob', score: 5 },
      { driver: 'Ann', score: 4 },
      { driver: null, score: 1 },
    ])
    expect(list.map((d) => [d.driver, d.average, d.count])).toEqual([['Bob', 5, 1], ['Ann', 3.5, 2], ['No driver', 1, 1]])
  })
  it('breaks a tie by the number of ratings, then by name', () => {
    const list = byDriver([{ driver: 'Zed', score: 4 }, { driver: 'Amy', score: 4 }, { driver: 'Kim', score: 4 }, { driver: 'Kim', score: 4 }])
    expect(list.map((d) => d.driver)).toEqual(['Kim', 'Amy', 'Zed'])
  })
})
