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
  it('appends indicator columns, empty while an indicator warms up, and quotes a header that holds a comma', () => {
    const bars = [1, 2, 3].map(n => ({ timestamp: n * 60000, open: n, high: n, low: n, close: n }))
    const csv = barsToCsv(bars, [
      { header: 'MA 2', key: 'ma', rows: [{ ma: null }, { ma: 1.5 }, { ma: 2.5 }] },
      { header: 'BOLL (2, 2) "mid"', key: 'mid', rows: [{ mid: NaN }, { mid: 2 }] }
    ])
    expect(csv.split('\n')).toEqual([
      'time,timestamp,open,high,low,close,volume,MA 2,"BOLL (2, 2) ""mid"""',
      '1970-01-01T00:01:00.000Z,60000,1,1,1,1,,,',
      '1970-01-01T00:02:00.000Z,120000,2,2,2,2,,1.5,2',
      '1970-01-01T00:03:00.000Z,180000,3,3,3,3,,2.5,',
      ''
    ])
  })
})
