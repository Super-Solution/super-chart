import {
  EngineIndicators, type EngineIndicatorSpec, type FrameIndicator, type IndicatorDefinition, type MarketBar
} from '@supersolutions/super-chart-core'

/** Keep the fields consumed by the owned kernels separate from mutable feed objects. */
function priceSnapshot ({ timestamp, open, high, low, close, volume, turnover }: MarketBar): MarketBar {
  return { timestamp, open, high, low, close, volume, turnover }
}

function samePriceBar (a: MarketBar, b: MarketBar): boolean {
  return a.timestamp === b.timestamp && a.open === b.open && a.high === b.high && a.low === b.low &&
    a.close === b.close && a.volume === b.volume && a.turnover === b.turnover
}

/** Adapt snapshot-style React props to the shared indicator engine's change notifications. */
export function createStudyComputer (
  specs: readonly EngineIndicatorSpec[], showVolume: boolean, definitions?: readonly IndicatorDefinition[]
): (bars: readonly MarketBar[]) => FrameIndicator[] {
  const engine = new EngineIndicators()
  for (const definition of definitions ?? []) engine.register(definition)
  for (const spec of specs) engine.add(spec)
  if (showVolume && !specs.some(spec => spec.name.toUpperCase() === 'VOL')) engine.add({ name: 'VOL', pane: 'overlay' })
  const active = engine.list().filter(item => item.visible)
  if (!active.length) {
    const empty: FrameIndicator[] = []
    return () => empty
  }
  const labels = new Map(active.map(item => [item.id, [item.name, ...item.params].join(' ')]))
  const hasCustom = engine.hasCustom()
  const history: MarketBar[] = []
  const previous: MarketBar[] = []
  let current: FrameIndicator[] | undefined
  let version = 0

  return bars => {
    const sharedLength = Math.min(bars.length, previous.length)
    let from = 0
    while (from < sharedLength && samePriceBar(previous[from], bars[from])) from++
    if (!hasCustom && current && from === previous.length && from === bars.length) return current

    // In a custom formula any extension field can matter, even on a candle whose OHLCV is identical.
    // Keep its original row objects. The core recomputes opaque formulas and checkpoints only known kernels.
    history.length = bars.length
    for (let i = hasCustom ? 0 : from; i < bars.length; i++) history[i] = hasCustom ? bars[i] : priceSnapshot(bars[i])
    const tail = bars.length >= previous.length && from >= previous.length - 1
    engine.invalidate({ kind: tail ? 'tail' : 'reset', from, length: bars.length, version: ++version })
    const results = engine.compute(history)
    current = results.map(item => ({
      ...item,
      // The core owns mutable row arrays. A pending React render can still read the preceding frame.
      rows: item.rows.slice(),
      pane: item.pane === 'separate' ? item.paneId ?? item.id : 'price',
      overlay: item.pane === 'overlay',
      label: labels.get(item.id)!
    }))
    previous.length = bars.length
    for (let i = from; i < bars.length; i++) previous[i] = hasCustom ? priceSnapshot(bars[i]) : history[i]
    return current
  }
}
