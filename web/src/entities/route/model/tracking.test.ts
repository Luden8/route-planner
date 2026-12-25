import { describe, expect, it } from 'vitest'
import { arrivalText, orderFieldLabel, spanText, trackingLink } from './tracking'

describe('arrivalText', () => {
  it('is the time, or a window when it is padded', () => {
    expect(arrivalText({ from: 600 })).toBe('10:00 AM')
    expect(arrivalText({ from: 600, to: 600 })).toBe('10:00 AM')
    expect(arrivalText({ from: 600, to: 630 })).toBe('10:00 AM – 10:30 AM')
  })
  it('is empty once the stop is visited', () => {
    expect(arrivalText({})).toBe('')
  })
})

describe('trackingLink', () => {
  it('holds the number, made safe for an address', () => {
    expect(trackingLink('TRK 1/2', 'https://x.test')).toBe('https://x.test/#/track/TRK%201%2F2')
  })
})

describe('orderFieldLabel', () => {
  it('is the name of a field, or of an own field without its prefix', () => {
    expect(orderFieldLabel('order_no')).toBe('Order No')
    expect(orderFieldLabel('custom_fields.Floor')).toBe('Floor')
  })
})

describe('spanText', () => {
  it('says hours and minutes', () => {
    expect(spanText(0)).toBe('0 minutes')
    expect(spanText(1)).toBe('1 minute')
    expect(spanText(60)).toBe('1 hour')
    expect(spanText(150)).toBe('2 hours 30 minutes')
  })
})
