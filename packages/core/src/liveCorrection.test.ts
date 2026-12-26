import { describe, expect, it } from 'vitest'
import { correctionIndex, sameBarValues } from './liveCorrection'
import { RealtimeSeries, type RealtimeSeriesChange } from './realtimeSeries'
import { createDerivedSeriesPort } from './derivedPort'
import { deriveBars } from './derivedSeries'
import type { MarketBar } from './types'

const T0 = 1_700_000_000_000
const bar = (i: number, close: number): MarketBar => ({ timestamp: T0 + i * 60_000, open: close, high: close + 1, low: close - 1, close, volume: 1 })
const walk = (n: number): MarketBar[] => Array.from({ length: n }, (_, i) => bar(i, 100 + 10 * Math.sin(i / 4)))

describe('correctionIndex', () => {
  it('finds only the two bars closed before the newest, by their exact time', () => {
    const list = walk(6)
    expect(correctionIndex(list, list[4].timestamp)).toBe(4)
    expect(correctionIndex(list, list[3].timestamp)).toBe(3)
    expect(correctionIndex(list, list[2].timestamp)).toBe(-1)
    expect(correctionIndex(list, list[5].timestamp)).toBe(-1)
    expect(correctionIndex(list, list[4].timestamp - 1)).toBe(-1)
    expect(correctionIndex([], T0)).toBe(-1)
  })

  it('tells a repeat from a revision', () => {
    expect(sameBarValues(bar(0, 1), bar(0, 1))).toBe(true)
    expect(sameBarValues(bar(0, 1), { ...bar(0, 1), volume: 2 })).toBe(false)
  })
})

describe('RealtimeSeries corrections', () => {
  it('replaces the closed bar and recalculates what carried forward from it', () => {
    const raw = walk(40), series = new RealtimeSeries(), fresh = new RealtimeSeries()
    series.applyNewData(raw.map(item => ({ ...item })))
    const changes: RealtimeSeriesChange[] = []
    series.subscribe(change => { changes.push(change) })
    const revised = { ...raw[38], close: 150, high: 151 }
    series.updateData(revised)
    fresh.applyNewData(raw.map((item, i) => i === 38 ? { ...revised } : { ...item }))
    expect(series.getDataList()).toEqual(fresh.getDataList())
    expect([series.snapshot().ma20, series.snapshot().ema21]).toEqual([fresh.snapshot().ma20, fresh.snapshot().ema21])
    expect(changes.map(change => change.from)).toEqual([38])
    series.updateData({ ...revised }) // the same again: nothing to tell
    series.updateData(bar(36, 999)) // too old
    expect(changes.length).toBe(1)
    expect(series.getDataList()).toEqual(fresh.getDataList())
  })
})

describe('derived styles', () => {
  it('derive again from a corrected bar, also when a new bar comes in the same batch', () => {
    const series = new RealtimeSeries({ referenceIndicators: false }), port = createDerivedSeriesPort(series)
    const raw = walk(80)
    port.applyNewData(raw.map(item => ({ ...item })), true)
    port.setStyle('renko', { size: 3 })
    const expectSame = (from: MarketBar[]): void => {
      const want = deriveBars('renko', from, { size: 3 }), got = series.getDataList()
      expect(got.map(item => [item.timestamp, item.open, item.close])).toEqual(want.map(item => [item.timestamp, item.open, item.close]))
    }
    raw[78] = bar(78, 160)
    port.updateData({ ...raw[78] })
    expectSame(raw)
    raw[78] = bar(78, 60)
    raw.push(bar(80, 130))
    port.updateDataBatch?.([{ ...raw[78] }, { ...raw[80] }])
    expectSame(raw)
  })
})
