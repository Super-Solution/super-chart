import { describe, expect, it } from 'vitest'
import { indexAtTime, timeAtIndex } from './timeIndex'

const hour = 3_600_000
const bars = [0, 1, 2, 3, 4].map(i => ({ timestamp: 1_000_000 + i * hour }))

describe('bar index and time', () => {
  it('maps whole and fractional positions inside the data', () => {
    expect(timeAtIndex(bars, 0)).toBe(1_000_000)
    expect(timeAtIndex(bars, 2)).toBe(1_000_000 + 2 * hour)
    expect(timeAtIndex(bars, 2.5)).toBe(1_000_000 + 2.5 * hour)
  })

  it('repeats the end bar length past either end', () => {
    expect(timeAtIndex(bars, -2)).toBe(1_000_000 - 2 * hour)
    expect(timeAtIndex(bars, 6)).toBe(1_000_000 + 6 * hour)
    expect(indexAtTime(bars, 1_000_000 - 3 * hour)).toBeCloseTo(-3, 10)
    expect(indexAtTime(bars, 1_000_000 + 7.5 * hour)).toBeCloseTo(7.5, 10)
  })

  it('is its own inverse, including over uneven bars (a weekend gap)', () => {
    const uneven = [0, 1, 2, 5, 6].map(i => ({ timestamp: i * hour }))
    for (const index of [-1.5, 0, 0.25, 1.9, 2, 2.5, 3.5, 4, 5.25]) {
      const time = timeAtIndex(uneven, index)
      expect(time).not.toBeNull()
      expect(indexAtTime(uneven, time as number)).toBeCloseTo(index, 9)
    }
  })

  it('has no answer without bars, and a minute per bar for one bar', () => {
    expect(timeAtIndex([], 1)).toBeNull()
    expect(indexAtTime([], 1)).toBeNull()
    expect(timeAtIndex([{ timestamp: 5 }], 2)).toBe(5 + 2 * 60_000)
    expect(indexAtTime([{ timestamp: 5 }], 5 + 60_000)).toBeCloseTo(1, 10)
  })
})
