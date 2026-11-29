import { describe, expect, it } from 'vitest'
import { barsToCsv } from './csv'

describe('barsToCsv', () => {
  it('writes a header and one row per bar, oldest first, with the time in UTC', () => {
    const csv = barsToCsv([
      { timestamp: Date.UTC(2026, 10, 29, 10, 0), open: 1.5, high: 2, low: 1, close: 1.75, volume: 300 },
      { timestamp: Date.UTC(2026, 10, 29, 10, 1), open: 1.75, high: 2.25, low: 1.5, close: 2 }
    ])
    expect(csv.split('\n')).toEqual([
      'time,timestamp,open,high,low,close,volume',
      '2026-11-29T10:00:00.000Z,1795946400000,1.5,2,1,1.75,300',
      '2026-11-29T10:01:00.000Z,1795946460000,1.75,2.25,1.5,2,',
      ''
    ])
  })
  it('is just the header without bars and leaves the time empty for a timestamp a date cannot hold', () => {
    expect(barsToCsv([])).toBe('time,timestamp,open,high,low,close,volume\n')
    expect(barsToCsv([{ timestamp: Infinity, open: 1, high: 1, low: 1, close: 1 }]).split('\n')[1]).toBe(',Infinity,1,1,1,1,')
  })
})
