import { describe, expect, it } from 'vitest'
import { buildEngineFrame, percentageBaseIndex, type EngineLayout, type FrameIndicator } from './frame'
import { validatePriceScale } from './priceScale'
import { RealtimeSeries } from '../realtimeSeries'
import { RealtimeView } from '../realtimeView'
import type { MarketBar } from '../types'

const T0 = 1_700_000_000_000
const bars: MarketBar[] = Array.from({ length: 100 }, (_, i) => ({ timestamp: T0 + i * 60_000, open: 100 + i, high: 101 + i, low: 99 + i, close: 100 + i, volume: 1 }))

function frameOf (layout: EngineLayout, indicators: readonly FrameIndicator[] = [], count = 20): ReturnType<typeof buildEngineFrame> {
  const series = new RealtimeSeries()
  series.applyNewData(bars)
  const view = new RealtimeView(series, { count })
  return buildEngineFrame(view.getSnapshot(), series.getDataList(), indicators, 800, 400, layout)
}

describe('percentage base', () => {
  it('is the leftmost bar in view, or the bar a given time falls in', () => {
    expect(percentageBaseIndex(bars, 30, undefined)).toBe(30)
    expect(percentageBaseIndex(bars, 30.4, 'visible')).toBe(31)
    expect(percentageBaseIndex(bars, -5, 'visible')).toBe(0)
    expect(percentageBaseIndex(bars, 30, T0 + 10 * 60_000 + 500)).toBe(10)
    expect(percentageBaseIndex(bars, 30, T0 - 1)).toBe(0)
    expect(percentageBaseIndex([], 0, undefined)).toBe(0)
  })

  it('skips a bar that closed at zero', () => {
    const holed = bars.map((bar, i) => i === 30 ? { ...bar, close: 0 } : bar)
    expect(percentageBaseIndex(holed, 30, undefined)).toBe(31)
  })

  it('reads 0% at the first bar in view, or at the fixed time', () => {
    const visible = frameOf({ priceScale: { mode: 'percentage' } })
    const first = bars[Math.ceil(visible.snapshot.viewport.i0 - 1e-6)]
    expect(first.timestamp).toBeGreaterThan(bars[0].timestamp)
    expect(visible.panes[0].scale.label(first.close, 2)).toBe('0.00%')
    const fixed = frameOf({ priceScale: { mode: 'percentage', base: bars[50].timestamp } })
    expect(fixed.panes[0].scale.label(bars[50].close, 2)).toBe('0.00%')
  })

  it('starts a relative line at the same 0% as the candles, and leaves it alone on other scales', () => {
    // The other market is half the price and moves with it: rebased to the chart's first loaded bar.
    const line: FrameIndicator = { id: 'c', name: 'C', pane: 'price', figures: [{ key: 'c', title: 'c', type: 'line', rebase: true }], rows: bars.map(bar => ({ c: bar.close * 2 })) }
    const lineY = (layout: EngineLayout): number => {
      const frame = frameOf(layout, [line])
      const drawn = frame.panes[0].frame.model.plottedSeries[0].source
      const at = Math.ceil(frame.snapshot.viewport.i0 - 1e-6)
      const point = drawn.points.find(item => item[0] === bars[at].timestamp)
      return (point?.[1] ?? NaN) / bars[at].close
    }
    expect(lineY({ priceScale: { mode: 'percentage' } })).toBeCloseTo(1, 9)
    expect(lineY({})).toBeCloseTo(2, 9)
  })

  it('refuses a base that is neither visible nor a time', () => {
    expect(() => validatePriceScale({ mode: 'percentage', base: 'first' as never })).toThrow(RangeError)
    expect(() => validatePriceScale({ mode: 'percentage', base: NaN })).toThrow(RangeError)
  })
})
