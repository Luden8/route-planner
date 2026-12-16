import { describe, expect, it } from 'vitest'
import { createMockRoutes } from '../testing'
import { earlyDropoffs } from './queries'
import type { Destination } from './types'

const [route] = createMockRoutes('2026-12-07')
const stop = (id: number, stopType: Destination['stopType'], pair: string): Destination => ({ ...route.destinations[1], id, stopType, pair })

describe('pickups and drop-offs', () => {
  it('flags a drop-off that comes before a pickup of its pair', () => {
    const stops = [stop(1, 'DELIVERY', 'a'), stop(2, 'PICKUP', 'a'), stop(3, 'PICKUP', 'b'), stop(4, 'DELIVERY', 'b'), stop(5, 'DELIVERY', 'c')]
    expect([...earlyDropoffs(stops)]).toEqual([1])
  })

  it('has nothing to say about stops without a pair or of another type', () => {
    const stops = [stop(1, 'DELIVERY', ''), stop(2, 'PICKUP', ''), stop(3, 'SERVICE', 'a'), stop(4, 'PICKUP', 'a')]
    expect(earlyDropoffs(stops).size).toBe(0)
  })
})
