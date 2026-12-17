import { describe, expect, it } from 'vitest'
import { parseCsv } from '@/shared/lib'
import { guessMapping, parseDay, parseTime, parseWindows, toDrafts } from './parse'

describe('reading a file', () => {
  it('takes quotes, separators of any kind and a byte order mark', () => {
    expect(parseCsv('﻿a,b\r\n"x, ""y""","two\nlines"\r\n\r\n')).toEqual([['a', 'b'], ['x, "y"', 'two\nlines']])
    expect(parseCsv('a;b\n1,5;2')).toEqual([['a', 'b'], ['1,5', '2']])
    expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']])
  })

  it('reads times and windows as people write them', () => {
    expect(['9', '09:30', '12:15 AM', '12pm', '5:05 p.m.'].map(parseTime)).toEqual([540, 570, 15, 720, 1025])
    expect(['25:00', '13pm', 'noon', ''].map(parseTime)).toEqual([null, null, null, null])
    expect(parseWindows('10:00 AM – 11:00 AM, 1pm-3pm')).toEqual([{ from: 600, to: 660 }, { from: 780, to: 900 }])
    expect(parseWindows('10-11-12')).toBeNull()
    // A later day: Day 1 is the day after the route date, and the end takes the day of the start.
    expect(parseWindows('Day 1 9am-12pm')).toEqual([{ from: 1440 + 540, to: 1440 + 720 }])
    expect(parseWindows('5pm - Day 1 8am')).toEqual([{ from: 1020, to: 1440 + 480 }])
    expect(parseWindows('Day 7 9am-12pm')).toBeNull()
  })

  it('makes destinations out of the recognized columns', () => {
    const rows = parseCsv('Name,Street,City,Zip,Window From,Window To,Order ID,Weight,Notes,Type\nAnn,1 Main St,Houston,77002,9am,11am,A-1,"1,200",Ring,Pickup')
    const [draft] = toDrafts(rows, guessMapping(rows[0]))
    expect(draft).toMatchObject({
      row: 2,
      alias: 'Ann',
      query: '1 Main St, Houston, 77002',
      point: null,
      note: 'Ring',
      problems: [],
      details: { stopType: 'PICKUP', timeWindows: [{ from: 540, to: 660 }], orderNo: 'A-1', weight: 1200 },
    })
  })

  it('leaves out what it cannot read and says what', () => {
    const rows = parseCsv('Address,Lat,Lng,Time Windows,Weight\nx,29.7,-95.3,later,-1\ny,here,there,,')
    const [first, second] = toDrafts(rows, guessMapping(rows[0]))
    expect(first).toMatchObject({ point: { lat: 29.7, lng: -95.3 }, details: {}, problems: ['time window', 'weight'] })
    expect(second).toMatchObject({ point: null, problems: ['coordinates'] })
  })

  it('does not take the start of our own export for a destination', () => {
    const rows = parseCsv('#,Alias,Address,Lat,Lng\n0,Start,Depot,29.7,-95.3\n1,Stop A,x,29.8,-95.4')
    expect(toDrafts(rows, guessMapping(rows[0])).map((d) => d.alias)).toEqual(['Stop A'])
  })

  it('reads the day of an order as people write it, and not a day that is not there', () => {
    expect(parseDay('2026-12-20')).toBe('2026-12-20')
    expect(parseDay('12/20/2026')).toBe('2026-12-20')
    expect(parseDay('2026-2-3')).toBe('2026-02-03')
    expect(parseDay('2026-02-30')).toBeNull()
    expect(parseDay('20.12.2026')).toBeNull()
    const rows = [['Address', 'Scheduled For'], ['1 Main St', '12/20/2026'], ['2 Oak St', 'soon'], ['3 Elm St', '']]
    const drafts = toDrafts(rows, guessMapping(rows[0]))
    expect(drafts.map((d) => d.scheduledFor)).toEqual(['2026-12-20', '', ''])
    expect(drafts.map((d) => d.problems)).toEqual([[], ['scheduled date'], []])
  })

  it('ties a pickup to its drop-off by the label in either column', () => {
    const rows = parseCsv('Name,Lat,Lng,Pickup,Dropoff\nFetch,29.8,-95.3,Stop_1,\nLeave,29.9,-95.3,,Stop_1\nPlain,29.7,-95.3,,\nBoth,29.6,-95.3,a,b\nLong,29.5,-95.3,'+'x'.repeat(51)+',')
    const drafts = toDrafts(rows, guessMapping(rows[0]))
    expect(drafts.map((d) => [d.details.stopType, d.details.pair, d.problems])).toEqual([
      ['PICKUP', 'Stop_1', []],
      ['DELIVERY', 'Stop_1', []],
      [undefined, undefined, []],
      [undefined, undefined, ['pickup and drop-off in one line']],
      [undefined, undefined, ['pair label']],
    ])
  })

  it('reads the skills a stop asks for, between commas, without repeats', () => {
    const rows = parseCsv('Name,Lat,Lng,Required_Skills\nA,29.8,-95.3,"Fridge, fridge ,Hazmat"\nB,29.9,-95.3,\nC,29.7,-95.3,'+'x'.repeat(51)+'\nD,29.6,-95.3,"'+Array.from({ length: 21 }, (_, n) => `s${n}`).join(',')+'"')
    const drafts = toDrafts(rows, guessMapping(rows[0]))
    expect(drafts.map((d) => [d.details.skills, d.problems])).toEqual([
      [['Fridge', 'Hazmat'], []],
      [undefined, []],
      [undefined, ['skills']],
      [undefined, ['skills']],
    ])
  })
})
