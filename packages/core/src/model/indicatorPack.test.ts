// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { TECHNICAL_INDICATOR_DEFINITIONS, TECHNICAL_INDICATOR_NAMES } from './indicatorPack'
import * as ta from '../ta'
import type { MarketBar } from '../types'

const HOUR = 3_600_000, T0 = Date.UTC(2026, 0, 5)
const definition = (name: string): (typeof TECHNICAL_INDICATOR_DEFINITIONS)[number] => TECHNICAL_INDICATOR_DEFINITIONS.find(item => item.name === name)!
const bars: MarketBar[] = Array.from({ length: 150 }, (_, i) => {
  const close = 100 + 10 * Math.sin(i / 6) + (i % 5)
  return { timestamp: T0 + i * 4 * HOUR, open: close - 0.5, high: close + 1 + (i % 3), low: close - 1 - (i % 2), close, volume: 100 + (i % 9) * 40 }
})
const column = (name: string, key: string, params: number[] = []): Array<number | null> => definition(name).calculate(bars, params).map(row => row[key])
const high = bars.map(b => b.high), low = bars.map(b => b.low), close = bars.map(b => b.close), volume = bars.map(b => b.volume as number)

describe('the 0.13 indicator definitions', () => {
  it('every registered name has exactly one definition, and the new ten are present', () => {
    expect(TECHNICAL_INDICATOR_DEFINITIONS.map(d => d.name).sort()).toEqual([...TECHNICAL_INDICATOR_NAMES].sort())
    for (const name of ['SC_AROON', 'SC_CMF', 'SC_ADL', 'SC_FORCE', 'SC_VORTEX', 'SC_TSI', 'SC_ULTIMATE', 'SC_ZIGZAG', 'SC_PIVOTS', 'SC_CHANDELIER', 'SC_SR', 'SC_PPO', 'SC_CHAIKIN_OSC', 'SC_DPO', 'SC_LINREG', 'SC_FISHER', 'SC_STDEV']) expect(definition(name), name).toBeDefined()
  })
  it('SC_SR draws flat levels on the right side of the last close and rejects a bad strength', () => {
    const last = bars[bars.length - 1].close
    const above = column('SC_SR', 'r1'), below = column('SC_SR', 's1')
    expect(new Set(above).size).toBe(1)
    expect(new Set(below).size).toBe(1)
    if (above[0] !== null) expect(above[0]).toBeGreaterThan(last)
    if (below[0] !== null) expect(below[0]).toBeLessThanOrEqual(last)
    expect(() => column('SC_SR', 'r1', [0])).toThrow(RangeError)
  })
  it('their rows are the kernels, row key by row key, with the documented defaults', () => {
    expect(column('SC_AROON', 'up')).toEqual(ta.aroon(high, low, 14).up)
    expect(column('SC_AROON', 'down', [5])).toEqual(ta.aroon(high, low, 5).down)
    expect(column('SC_CMF', 'cmf')).toEqual(ta.cmf(high, low, close, volume, 20))
    expect(column('SC_ADL', 'adl')).toEqual(ta.adl(high, low, close, volume))
    expect(column('SC_FORCE', 'force')).toEqual(ta.forceIndex(close, volume, 13))
    expect(column('SC_VORTEX', 'minus')).toEqual(ta.vortex(high, low, close, 14).minus)
    expect(column('SC_TSI', 'signal')).toEqual(ta.tsi(close, 25, 13, 13).signal)
    expect(column('SC_ULTIMATE', 'uo')).toEqual(ta.ultimate(high, low, close, 7, 14, 28))
    expect(column('SC_ZIGZAG', 'zigzag')).toEqual(ta.zigzag(high, low, 5).line)
    expect(column('SC_CHANDELIER', 'short', [10, 2])).toEqual(ta.chandelier(high, low, close, 10, 2).short)
  })
  it('SC_PIVOTS uses the previous UTC day by default and honours the anchor, offset and kind', () => {
    const day = (anchor: number, offset: number): Array<number | null> => bars.map(b => ta.periodBucket(b.timestamp, anchor, offset))
    expect(column('SC_PIVOTS', 'pp')).toEqual(ta.pivotPoints(high, low, close, day(0, 0), 0).pp)
    expect(column('SC_PIVOTS', 'r2', [0, 0, 1])).toEqual(ta.pivotPoints(high, low, close, day(0, 0), 1).r2)
    expect(column('SC_PIVOTS', 's1', [1, -120, 0])).toEqual(ta.pivotPoints(high, low, close, day(1, -120), 0).s1)
    expect(column('SC_PIVOTS', 'pp').slice(0, 6)).toEqual([null, null, null, null, null, null])
    expect(column('SC_PIVOTS', 'pp')[6]).not.toBeNull()
  })
  it('rejects a parameter it cannot honour instead of calculating something else', () => {
    expect(() => column('SC_AROON', 'up', [0])).toThrow(RangeError)
    expect(() => column('SC_ZIGZAG', 'zigzag', [0])).toThrow(RangeError)
    expect(() => column('SC_CHANDELIER', 'long', [22, -1])).toThrow(RangeError)
    expect(() => column('SC_PIVOTS', 'pp', [5])).toThrow(/anchor must be/)
    expect(() => column('SC_PIVOTS', 'pp', [0, 0, 2])).toThrow(/kind must be 0 \(classic\) or 1 \(Fibonacci\)/)
    expect(() => column('SC_PIVOTS', 'pp', [0, 0, 0, 1])).toThrow(RangeError)
    expect(() => column('SC_VWAP', 'vwap', [9])).toThrow(/SC_VWAP anchor must be/)
  })
  it('puts price-scale indicators on the price pane and oscillators in their own', () => {
    for (const name of ['SC_ZIGZAG', 'SC_PIVOTS', 'SC_CHANDELIER', 'SC_SR', 'SC_LINREG']) expect(definition(name).pane, name).toBe('price')
    for (const name of ['SC_AROON', 'SC_CMF', 'SC_ADL', 'SC_FORCE', 'SC_VORTEX', 'SC_TSI', 'SC_ULTIMATE', 'SC_PPO', 'SC_CHAIKIN_OSC', 'SC_DPO', 'SC_FISHER', 'SC_STDEV', 'SC_CHOP', 'SC_COPPOCK', 'SC_BOP', 'SC_MASS', 'SC_CMO', 'SC_VOLOSC', 'SC_ELDER', 'SC_AC', 'SC_PVO', 'SC_KST', 'SC_ULCER', 'SC_RVI', 'SC_CRSI', 'SC_SQUEEZE']) expect(definition(name).pane, name).toBe('separate')
  })
})

describe('odd bars', () => {
  const make = (n: number, shape: (i: number) => Partial<MarketBar>): MarketBar[] => Array.from({ length: n }, (_, i) => ({ timestamp: T0 + i * HOUR, open: 10, high: 11, low: 9, close: 10, volume: 100, ...shape(i) }))
  const cases: Array<[string, MarketBar[]]> = [
    ['no bars', []],
    ['one bar', make(1, () => ({}))],
    ['a flat market with no range', make(120, () => ({ open: 5, high: 5, low: 5, close: 5 }))],
    ['zero and missing volume', make(120, i => ({ close: 10 + (i % 7), high: 20, low: 1, volume: i % 3 === 0 ? undefined : 0 }))],
    ['a NaN close now and then', make(120, i => ({ close: i % 17 === 0 ? Number.NaN : 10 + (i % 5) }))],
    ['huge and tiny prices', make(120, i => ({ open: i % 2 === 0 ? 1e-9 : 1e9, high: 2e9, low: 1e-10, close: i % 2 === 0 ? 1e9 : 1e-9 }))]
  ]
  for (const [label, data] of cases) {
    it(`every pack indicator keeps one row per bar and only null or finite numbers on ${label}`, () => {
      for (const definition of TECHNICAL_INDICATOR_DEFINITIONS) {
        let rows: ReturnType<typeof definition.calculate>
        try { rows = definition.calculate(data, []) } catch (error) { expect(error, `${definition.name} on ${label}`).toBeInstanceOf(RangeError); continue }
        expect(rows.length, `${definition.name} on ${label}`).toBe(data.length)
        for (const row of rows) for (const [key, value] of Object.entries(row)) {
          if (value !== null) expect(Number.isFinite(value), `${definition.name}.${key} on ${label} gave ${String(value)}`).toBe(true)
        }
      }
    })
  }
})

describe('settings are checked when they are given', () => {
  it('every definition accepts its own defaults and refuses a zero period or extra values up front', () => {
    for (const item of TECHNICAL_INDICATOR_DEFINITIONS) {
      expect(item.validateParams, item.name).toBeTypeOf('function')
      expect(() => item.validateParams?.([...(item.params ?? [])]), item.name).not.toThrow()
      expect(() => item.validateParams?.([...(item.params ?? []), 5]), item.name).toThrow(RangeError)
    }
    expect(() => definition('SC_KST').validateParams?.([0])).toThrow(/positive safe integers/)
    expect(() => definition('SC_CHOP').validateParams?.([-3])).toThrow(RangeError)
    expect(() => definition('SC_KST').validateParams?.([5])).not.toThrow()
  })
})

describe('oscillator reference levels', () => {
  it('RSI, stochastics and money flow carry their conventional bands; momentum oscillators a zero line', () => {
    expect(definition('SC_RSI').levels).toEqual([30, 70])
    expect(definition('SC_STOCH').levels).toEqual([20, 80])
    expect(definition('SC_CHOP').levels).toEqual([38.2, 61.8])
    expect(definition('SC_MACD').levels).toEqual([0])
  })

  it('every declared level is a short list of finite numbers and an overlay carries none', () => {
    for (const item of TECHNICAL_INDICATOR_DEFINITIONS) {
      if (item.levels === undefined) continue
      expect(item.levels.length, item.name).toBeLessThanOrEqual(8)
      for (const level of item.levels) expect(Number.isFinite(level), item.name).toBe(true)
      expect(item.pane, item.name).not.toBe('price')
    }
  })
})
