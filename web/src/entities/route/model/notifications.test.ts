import { describe, expect, it } from 'vitest'
import { hoursText, unknownVariables } from './notifications'

describe('variables of a message', () => {
  it('are known by name, with or without spaces, and a custom field of the stop', () => {
    expect(unknownVariables('Hi {{first_name}}, {{ arrival_time_formatted }} {{custom_fields.gate}}')).toEqual([])
  })
  it('are named when unknown, once each', () => {
    expect(unknownVariables('{{nope}} {{first_name}} {{nope}} {{custom_fields.}} {{eta}}')).toEqual(['nope', 'custom_fields.', 'eta'])
  })
  it('are not looked for in single braces or plain text', () => {
    expect(unknownVariables('{eta} {{ }} text')).toEqual([])
  })
})

describe('hours', () => {
  it('are written as a clock', () => {
    expect(hoursText(480)).toBe('08:00')
    expect(hoursText(1439)).toBe('23:59')
  })
})
