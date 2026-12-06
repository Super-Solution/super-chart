import { describe, expect, it } from 'vitest'
import { buildEngineFrame, type MarketBar } from '@supersolutions/super-chart-core'
import { bufferedFrame, bufferTranslation, dragPriceRange, panStartAt } from './camera'
import { nearestOHLC, drawingSight, lensSegment } from './precision'
import { createStudyComputer, snapshotForWindow } from './model'

const bars: MarketBar[] = Array.from({ length: 380 }, (_, i) => ({
  timestamp: 1700000000000 + 60_000 * i, open: i + 11, close: i + 15, low: i + 9, high: i + 19, volume: 50 + i
}))
const studies = createStudyComputer([{ name: 'RSI' }], true)(bars)

describe('native pan buffer', () => {
  it.each([0, 124.25, 320])('projects the same prices, indicators, and bar pitch across a three-width buffer starting at %s', start => {
    const end = start + 59, snapshot = snapshotForWindow(bars, { i0: start, i1: end }, 'candles')
    const visible = buildEngineFrame(snapshot, bars, studies, 390, 620)
    const { frame, extra } = bufferedFrame(visible, 390, 620, bars, bars, studies, {})
    expect(frame.snapshot.dataStart).toBeGreaterThanOrEqual(0)
    expect(frame.model.geometry.plotWidth).toBeCloseTo(3 * visible.model.geometry.plotWidth)
    for (const bar of visible.snapshot.bars) {
      const original = visible.project(bar.timestamp, bar.close)!, wide = frame.project(bar.timestamp, bar.close)!
      expect(wide.x - extra).toBeCloseTo(original.x, 8)
      expect(wide.y).toBeCloseTo(original.y, 8)
    }
    expect(frame.panes.map(p => [p.scale.min, p.scale.max])).toEqual(visible.panes.map(p => [p.scale.min, p.scale.max]))
  })
  it('keeps a dragged candle under the finger, clamps at data boundaries and never paints outside the buffer while JS is delayed', () => {
    expect(panStartAt(100, 40, 4, 300)).toBe(90)
    expect(bufferTranslation(100, 90, 4, 320)).toBe(40)
    expect(panStartAt(4, 400, 4, 300)).toBe(0)
    expect(panStartAt(290, -400, 4, 300)).toBe(300)
    expect(bufferTranslation(100, 240, 4, 320)).toBe(-320)
  })
})
describe('native drawing and vertical scale', () => {
  it('clips magnified candle bodies and wicks to the circle after the sight moves', () => {
    expect(lensSegment(0, -100, 5, 39, 0)).toEqual({ from: -39, to: 5 })
    expect(lensSegment(-20, -50, 50, 25, 0)).toEqual({ from: -15, to: 15 })
    expect(lensSegment(17, -50, 50, 25, 3)).toEqual({ from: -15, to: 15 })
    expect(lensSegment(26, -10, 5, 25, 0)).toBeNull()
    expect(lensSegment(0, 31, 50, 25, 2)).toBeNull()
  })
  it('holds the price at the finger stationary in both linear and log space', () => {
    const regular = dragPriceRange([10, 30], 0.25, 80, 500, 'linear')
    expect(regular[0] + 0.25 * (regular[1] - regular[0])).toBeCloseTo(15)
    expect(regular[1] - regular[0]).toBeGreaterThan(20)
    const log = dragPriceRange([10, 1000], 0.5, -80, 500, 'log')
    expect(Math.sqrt(log[0] * log[1])).toBeCloseTo(100)
    expect(log[0]).toBeGreaterThan(10)
    expect(log[1]).toBeLessThan(1000)
  })
  it('snaps to actual OHLC anchors in screen space, preserves free prices, and keeps the sight inside the price pane', () => {
    const frame = buildEngineFrame(snapshotForWindow(bars, { i0: 124, i1: 160 }, 'candles'), bars, [], 390, 620)
    const bar = bars[140], wick = frame.project(bar.timestamp, bar.high)!
    expect(nearestOHLC(frame, { x: wick.x + 1, y: wick.y - 1 })).toMatchObject({ timestamp: bar.timestamp, price: bar.high })
    expect(nearestOHLC(frame, { x: wick.x, y: wick.y - 30 })).toBeNull()
    expect(drawingSight(frame, { x: wick.x, y: wick.y + 40 }, true).y).toBeCloseTo(wick.y)
    expect(drawingSight(frame, { x: -400, y: 1 }, true)).toEqual({ x: frame.model.geometry.left, y: frame.model.geometry.top })
  })
})
