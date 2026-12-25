import { describe, expect, it } from 'vitest'

import { TickFader, tickKey } from './tickFade'

const read = (fader: TickFader): Map<number, number> => {
  const out = new Map<number, number>()
  fader.each((value, opacity) => { out.set(tickKey(value), opacity) })
  return out
}
const frames = (fader: TickFader, ticks: number[], step: number, count: number, dt = 1000 / 60): boolean => {
  let fading = false
  for (let i = 0; i < count; i++) fading = fader.update(ticks, step, dt, true)
  return fading
}

describe('tick fade', () => {
  it('shows the first ticks at once', () => {
    const fader = new TickFader()
    expect(fader.update([100, 105, 110], 5, 16, true)).toBe(false)
    expect([...read(fader).values()]).toEqual([1, 1, 1])
  })

  it('zooming out: the in-between ticks fade out quickly, the ones that stay stay opaque', () => {
    const fader = new TickFader()
    fader.update([100, 102.5, 105, 107.5, 110], 2.5, 16, true)
    expect(fader.update([100, 105, 110], 5, 1000 / 60, true)).toBe(true)
    let o = read(fader)
    expect(o.get(100)).toBe(1); expect(o.get(105)).toBe(1); expect(o.get(110)).toBe(1)
    const first = o.get(102.5)!
    expect(first).toBeGreaterThan(0); expect(first).toBeLessThan(1)
    // Monotonic, and gone in about 120 ms.
    let previous = first
    for (let i = 0; i < 6; i++) {
      fader.update([100, 105, 110], 5, 1000 / 60, true)
      const now = read(fader).get(102.5) ?? 0
      expect(now).toBeLessThanOrEqual(previous); previous = now
    }
    expect(frames(fader, [100, 105, 110], 5, 2)).toBe(false)
    o = read(fader)
    expect(o.has(102.5)).toBe(false); expect(fader.size).toBe(3)
  })

  it('zooming in: new in-between ticks fade in and are opaque within about 160 ms', () => {
    const fader = new TickFader()
    fader.update([100, 105, 110], 5, 16, true)
    fader.update([100, 102.5, 105, 107.5, 110], 2.5, 1000 / 60, true)
    const start = read(fader).get(102.5)!
    expect(start).toBeGreaterThan(0); expect(start).toBeLessThan(0.5)
    expect(read(fader).get(105)).toBe(1)
    expect(frames(fader, [100, 102.5, 105, 107.5, 110], 2.5, 9)).toBe(false)
    expect(read(fader).get(107.5)).toBe(1)
  })

  it('a pan with the same step adds and drops edge ticks at once', () => {
    const fader = new TickFader()
    fader.update([100, 105, 110], 5, 16, true)
    expect(fader.update([105, 110, 115], 5, 16, true)).toBe(false)
    expect([...read(fader).entries()].sort((a, b) => a[0] - b[0])).toEqual([[105, 1], [110, 1], [115, 1]])
  })

  it('a reversal mid-fade continues from the opacity it has (no flicker)', () => {
    const fader = new TickFader()
    fader.update([100, 102.5, 105], 2.5, 16, true)
    fader.update([100, 105], 5, 1000 / 60, true)
    fader.update([100, 105], 5, 1000 / 60, true)
    const mid = read(fader).get(102.5)!
    fader.update([100, 102.5, 105], 2.5, 1000 / 60, true)
    const back = read(fader).get(102.5)!
    expect(back).toBeGreaterThanOrEqual(mid)
    expect(back - mid).toBeLessThan(0.5)
    // Flipping every frame keeps it between 0 and 1 and never snaps to 0.
    for (let i = 0; i < 20; i++) {
      fader.update(i % 2 === 0 ? [100, 105] : [100, 102.5, 105], i % 2 === 0 ? 5 : 2.5, 1000 / 60, true)
      const o = read(fader).get(102.5)
      expect(o).toBeGreaterThan(0.2)
    }
  })

  it('reduced motion lands at once; floating-point noise keeps identity; the tracked set is capped', () => {
    const fader = new TickFader({ cap: 8 })
    fader.update([100, 102.5, 105], 2.5, 16, false)
    expect(fader.update([100, 105], 5, 16, false)).toBe(false)
    expect(fader.size).toBe(2)
    const noisy = new TickFader()
    noisy.update([0.1 + 0.2, 0.6], 0.3, 16, true)
    expect(noisy.update([0.3, 0.6], 0.3, 16, true)).toBe(false)
    expect(noisy.size).toBe(2)
    expect(read(noisy).get(tickKey(0.3))).toBe(1)
    for (let k = 0; k < 10; k++) fader.update(Array.from({ length: 6 }, (_, i) => k * 100 + i), k + 1, 1, true)
    expect(fader.size).toBeLessThanOrEqual(8)
  })
})
