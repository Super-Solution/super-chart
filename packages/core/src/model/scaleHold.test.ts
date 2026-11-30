// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { buildEngineFrame, holdEnvelope, type FrameIndicator, type ScaleHold } from './frame'
import { RealtimeSeries } from '../realtimeSeries'
import { RealtimeView } from '../realtimeView'
import type { MarketBar } from '../types'

function frameOf (last: number, hold?: ScaleHold, layout = {}, indicators: readonly FrameIndicator[] = []): ReturnType<typeof buildEngineFrame> {
  const bars: MarketBar[] = Array.from({ length: 40 }, (_, i) => {
    const close = i === 39 ? last : 100 + (i % 5)
    return { timestamp: 1_700_000_000_000 + i * 60_000, open: 100, high: Math.max(100, close) + 1, low: Math.min(100, close) - 1, close, volume: 10 }
  })
  const series = new RealtimeSeries()
  series.applyNewData(bars)
  const view = new RealtimeView(series, { count: 40 })
  return buildEngineFrame(view.getSnapshot(), series.getDataList(), indicators, 800, 400, layout, undefined, undefined, hold)
}

describe('holdEnvelope', () => {
  it('fits a fresh range to the data, and nothing to nothing', () => {
    expect(holdEnvelope([3, 1, 2], undefined, false)).toEqual([1, 3])
    expect(holdEnvelope([Number.NaN], undefined, false)).toBeNull()
    expect(holdEnvelope([-1, 2, 5], undefined, false, 'log')).toEqual([2, 5])
  })

  it('keeps a held range that still holds the data, however the data moved inside it', () => {
    expect(holdEnvelope([10, 20], [0, 30], true)).toEqual([0, 30])
    expect(holdEnvelope([11, 28], [10, 30], false)).toEqual([10, 30])
  })

  it('extends the range at once for data outside it, whether or not a hand is on the chart', () => {
    expect(holdEnvelope([5, 35], [10, 30], true)).toEqual([5, 35])
    expect(holdEnvelope([5, 35], [10, 30], false)).toEqual([5, 35])
    expect(holdEnvelope([10, 35], [10, 30], true)).toEqual([10, 35])
  })

  it('only shrinks once nothing is moving and the range has become much looser than the data', () => {
    expect(holdEnvelope([40, 60], [0, 100], true)).toEqual([0, 100])
    expect(holdEnvelope([40, 60], [0, 100], false)).toEqual([40, 60])
    expect(holdEnvelope([2, 98], [0, 100], false)).toEqual([0, 100])
  })

  it('ignores a held range that is not a range', () => {
    expect(holdEnvelope([1, 2], [5, 5], false)).toEqual([1, 2])
    expect(holdEnvelope([1, 2], [Number.NaN, 5], false)).toEqual([1, 2])
  })
})

describe('an automatic scale holds still between frames', () => {
  it('without hold input the scale is what it always was, and no envelope is claimed for a manual range', () => {
    const a = frameOf(103), b = frameOf(103, undefined)
    expect(a.panes[0].scale.min).toBe(b.panes[0].scale.min)
    expect(a.envelopes.size).toBe(0)
    const manual = frameOf(103, { held: new Map(), interacting: false }, { priceScale: { range: [50, 150] } })
    expect(manual.envelopes.has('price')).toBe(false)
    expect(manual.panes[0].scale.min).toBeCloseTo(50, 6)
  })

  it('a tick that stays inside the held range does not move the axis; a tick beyond it does, exactly', () => {
    const first = frameOf(103, { held: new Map(), interacting: false })
    const held = first.envelopes
    const inside = frameOf(102, { held, interacting: false })
    expect(inside.panes[0].scale.min).toBe(first.panes[0].scale.min)
    expect(inside.panes[0].scale.max).toBe(first.panes[0].scale.max)
    const beyond = frameOf(140, { held, interacting: false })
    expect(beyond.panes[0].scale.max).toBeGreaterThan(first.panes[0].scale.max)
    expect(beyond.panes[0].scale.max).toBeGreaterThanOrEqual(141)
  })

  it('a hand on the chart lets the range grow but never shrink; letting go fits it again', () => {
    const wide = frameOf(160, { held: new Map(), interacting: false })
    const held = wide.envelopes
    const during = frameOf(103, { held, interacting: true })
    expect(during.panes[0].scale.max).toBe(wide.panes[0].scale.max)
    const settled = frameOf(103, { held, interacting: false })
    expect(settled.panes[0].scale.max).toBeLessThan(wide.panes[0].scale.max)
  })

  it('holds an indicator pane steady too, with its reference levels still inside', () => {
    const rsi = (value: number): FrameIndicator => ({ id: 'r', name: 'RSI', label: 'RSI', pane: 'indicator:r', overlay: false, levels: [30, 70], figures: [{ key: 'v', title: 'RSI', type: 'line', color: '#fff' }], rows: Array.from({ length: 40 }, (_, i) => ({ v: i === 39 ? value : 45 + (i % 10) })) } as unknown as FrameIndicator)
    const first = frameOf(103, { held: new Map(), interacting: false }, {}, [rsi(50)])
    const second = frameOf(103, { held: first.envelopes, interacting: false }, {}, [rsi(52)])
    expect(second.envelopes.get('indicator:r')).toEqual(first.envelopes.get('indicator:r'))
    expect(second.panes[1].scale.min).toBe(first.panes[1].scale.min)
    expect(second.panes[1].scale.y(30)).toBeGreaterThan(0)
    expect(second.panes[1].scale.y(70)).toBeGreaterThan(0)
  })
})
