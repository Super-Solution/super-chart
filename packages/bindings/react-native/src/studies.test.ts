import { describe, expect, it } from 'vitest'
import { type EngineIndicatorSpec, type IndicatorDefinition, type MarketBar } from '@supersolutions/super-chart-core'
import { createStudyComputer } from './studies'

function candle (i: number): MarketBar {
  const close = 100 + i / 9 + Math.sin(i / 8) * 3
  return { timestamp: i * 60000, open: close - 1, high: close + 2, low: close - 2, close, volume: i * 40 }
}
const studies: EngineIndicatorSpec[] = ['MA', 'EMA', 'MACD', 'RSI', 'BOLL', 'KDJ'].map(name => ({ name }))

describe('indicator updates from native chart props', () => {
  it('skips price history altogether when all studies are hidden', () => {
    const compute = createStudyComputer([{ name: 'MA', visible: false }], false)
    const unreadable = new Proxy([] as MarketBar[], { get () { throw new Error('history should be unused') } })
    expect(compute(unreadable)).toBe(compute([]))
  })

  it('retains historical calculations for all seven built-ins over 25,000 bars', () => {
    const compute = createStudyComputer(studies, true)
    const bars = Array.from({ length: 25000 }, (_, i) => candle(i))
    const baseline = compute(bars)
    const last = bars.length - 1
    const lastRows = baseline.map(item => item.rows[last])
    // Data providers can reuse and mutate OHLC objects, or return entirely new objects for an identical prefix.
    bars[last].close -= 2
    const changed = compute(bars.map(bar => ({ ...bar })))
    const appended = compute([...bars, candle(last + 1), candle(last + 2)])
    const fresh = createStudyComputer(studies, true)([...bars, candle(last + 1), candle(last + 2)])
    for (const [i, study] of appended.entries()) {
      expect(baseline[i].rows.length).toBe(25000)
      expect(baseline[i].rows[last]).toBe(lastRows[i])
      expect(changed[i].rows[last]).not.toBe(lastRows[i])
      expect(study.rows[last - 1]).toBe(baseline[i].rows[last - 1])
      expect(study.rows[last]).toBe(changed[i].rows[last])
      expect(study.rows.slice(last)).toEqual(fresh[i].rows.slice(last))
    }
    expect(compute([...bars, candle(last + 1), candle(last + 2)])).toBe(appended)
  })

  it('rebuilds a corrected, prepended, truncated or replaced history', () => {
    const compute = createStudyComputer(studies, true)
    const bars = Array.from({ length: 100 }, (_, i) => candle(i))
    compute(bars)
    const corrected = [...bars]
    corrected[16].close = 42
    for (const history of [corrected, [candle(-1), ...corrected], corrected.slice(30, 80), [], bars]) {
      expect(compute(history)).toEqual(createStudyComputer(studies, true)(history))
    }
  })

  it('preserves non-causal custom definitions and extension-only corrections alongside fast built-in rows', () => {
    const definition: IndicatorDefinition = {
      name: 'CUSTOM', pane: 'separate', figures: [{ key: 'value', type: 'line', title: 'Value' }],
      calculate: bars => bars.map(() => ({ value: bars[0].metadata.score + bars[bars.length - 1].close }))
    }
    const compute = createStudyComputer([{ name: 'EMA' }, { name: 'CUSTOM' }], false, [definition])
    const bars = Array.from({ length: 100 }, (_, i) => ({ ...candle(i), metadata: { score: i } }))
    const original = compute(bars)
    bars[0].metadata.score = 80
    const revised = compute([...bars])
    expect(revised[1].rows[0].value).toBe(bars[99].close + 80)
    expect(original[1].rows[0].value).toBe(bars[99].close)
    expect(revised[0].rows[42]).toBe(original[0].rows[42])
  })
})
