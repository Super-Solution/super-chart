// SPDX-License-Identifier: GPL-3.0-or-later
import { alignCompare, rebaseCompare, resolvePricePrecision, spreadCompare, symbolKey, type CompareBar, type Datafeed, type HistoryResult, type IndicatorDefinition, type MarketBar, type Period, type SymbolInfo } from '@supersolutions/super-chart-core'
import type { EngineChart } from './chart'

/** Lines of the other markets: distinct from the up and down colours and from each other, each at least 3:1 on both the light and the dark surface. */
export const COMPARE_COLORS: readonly string[] = Object.freeze(['#e040fb', '#e57200', '#0097a7', '#b8860b', '#8d6e63', '#8e6bd8'])
/** The most markets laid over one chart. */
export const MAX_COMPARES = 6
/** How often the other markets' latest bars are fetched again while the chart is open. */
const TAIL_REFRESH_MS = 30_000
/** Most requests one fetch may make to cover the range shown. */
const MAX_PAGES = 12

/**
 * How another market is shown.
 * - `rebased` (default): moved to start at the chart's own price, so different markets compare by how far each moved.
 * - `price`: at its own price on the chart's scale, so the gap between two venues of one market is the gap you see.
 * - `spread`: a pane below with how far it is from the chart's close, in percent (positive: the other is dearer).
 */
export type CompareMode = 'rebased' | 'price' | 'spread'
export interface CompareOptions { readonly mode?: CompareMode }
export interface CompareInfo { readonly id: string, readonly symbol: SymbolInfo, readonly mode: CompareMode }

const MODES: readonly CompareMode[] = ['rebased', 'price', 'spread']
/** Newest pushed bars kept to lay over a later fetch that is behind them. */
const LIVE_KEPT = 3

export interface CompareHost {
  readonly datafeed: Datafeed
  readonly chart: EngineChart
  readonly market: () => { readonly symbol: SymbolInfo, readonly period: Period }
  /** Report a failure the person can read (the host shows it as the notice). */
  readonly report: (error: unknown) => void
  readonly now: () => number
  /** True while replay shows only part of the history: the other market is not fetched again then (it is cut at the replayed bar by the chart's own times). */
  readonly replaying?: () => boolean
}

interface Compare { readonly id: string, readonly symbol: SymbolInfo, readonly mode: CompareMode, readonly name: string, readonly color: string, readonly calculate: IndicatorDefinition['calculate'], bars: CompareBar[], indicatorId: string, fetchedAt: number, request: number, live: CompareBar[], livePeriod: string }

/** Put a bar at its time in an ascending list, replacing the one already there. */
function upsert (list: CompareBar[], bar: CompareBar): void {
  let i = list.length - 1
  while (i >= 0 && list[i].timestamp > bar.timestamp) i--
  if (i >= 0 && list[i].timestamp === bar.timestamp) list[i] = bar
  else list.splice(i + 1, 0, bar)
}

const signedPercent = (value: number): string => `${value > 0 ? '+' : ''}${value.toFixed(3)}%`

/**
 * Other markets shown with the chart's own (see `CompareMode`). Each is a custom line indicator, so it lives in the Indicators list, the legend and the Objects tree like any
 * other (hide, remove) and needs nothing special from the engine. The bars come from the host's datafeed for the range
 * the chart has loaded; they are fetched again when the market changes or older bars load, and every 30 seconds for the
 * latest bars (the feed's one live subscription belongs to the chart's own market, so the chart does not stream them;
 * a host that has a live price of its own passes it to `update`).
 */
export class CompareOverlays {
  private readonly compares = new Map<string, Compare>()
  private disposed = false

  constructor (private readonly host: CompareHost) {}

  list (): CompareInfo[] { return [...this.compares.values()].map(item => ({ id: item.id, symbol: { ...item.symbol }, mode: item.mode })) }

  async add (symbol: SymbolInfo, options: CompareOptions = {}): Promise<string> {
    if (this.disposed) throw new Error('Chart workspace is disposed')
    const mode = options.mode ?? 'rebased'
    if (!MODES.includes(mode)) throw new RangeError(`Unknown compare mode ${JSON.stringify(mode)}`)
    const key = symbolKey(symbol)
    if (key === symbolKey(this.host.market().symbol)) throw new Error(`${symbol.ticker} is the market already shown`)
    for (const item of this.compares.values()) if (symbolKey(item.symbol) === key && item.mode === mode) return item.id
    if (this.compares.size >= MAX_COMPARES) throw new Error(`At most ${MAX_COMPARES} markets can be compared`)
    const bars = await this.fetch(symbol)
    if (this.disposed) throw new Error('Chart workspace is disposed')
    const venue = symbol.exchange === undefined || symbol.exchange === '' ? '' : ` · ${symbol.exchange}`
    const name = `${mode === 'spread' ? 'Spread' : 'Compare'} ${symbol.ticker}${venue}${mode === 'price' ? ' (price)' : ''}`
    const inUse = new Set([...this.compares.values()].map(item => item.color)), color = COMPARE_COLORS.find(item => !inUse.has(item)) ?? COMPARE_COLORS[this.compares.size % COMPARE_COLORS.length]
    const read = mode === 'spread' ? spreadCompare : mode === 'price' ? alignCompare : rebaseCompare
    const compare: Compare = {
      id: mode === 'rebased' ? `compare-${key}` : `compare-${mode}-${key}`,
      symbol: { ...symbol },
      mode,
      name,
      color,
      bars,
      indicatorId: '',
      fetchedAt: this.host.now(),
      request: 0,
      live: [],
      livePeriod: '',
      calculate: (main) => read(main, compare.bars).map(value => ({ c: value }))
    }
    const line = { key: 'c', title: symbol.ticker, type: 'line', color, lineWidth: 1.5 } as const
    this.host.chart.registerIndicator(mode === 'spread'
      ? { name, pane: 'separate', figures: [{ ...line, format: signedPercent }], levels: [0], calculate: compare.calculate }
      : { name, pane: 'price', figures: [mode === 'rebased' ? { ...line, rebase: true } : { ...line, precision: resolvePricePrecision(symbol.pricePrecision, bars.map(({ close }) => ({ open: close, high: close, low: close, close }))) }], calculate: compare.calculate })
    try { compare.indicatorId = this.host.chart.addIndicator({ name }) } catch (error) { this.host.chart.unregisterIndicator(name, compare.calculate); throw error }
    this.compares.set(compare.id, compare)
    return compare.id
  }

  /**
   * The newest bar of a compared market, from the host's own live feed (or a correction of a recent one). Every comparison
   * of that market takes it, and it is not polled while bars keep arriving. False when `id` names no comparison.
   */
  update (id: string, bar: CompareBar): boolean {
    const target = this.compares.get(id)
    if (target === undefined) return false
    if (!Number.isFinite(bar?.timestamp) || !Number.isFinite(bar?.close)) throw new TypeError('A compare bar needs a finite timestamp (milliseconds) and close')
    const key = symbolKey(target.symbol), period = this.host.market().period.text, copy = { timestamp: bar.timestamp, close: bar.close }
    for (const compare of this.compares.values()) {
      if (symbolKey(compare.symbol) !== key) continue
      if (compare.livePeriod !== period) { compare.live = []; compare.livePeriod = period }
      upsert(compare.live, copy); compare.live.splice(0, compare.live.length - LIVE_KEPT)
      upsert(compare.bars, copy)
      compare.fetchedAt = this.host.now()
      this.host.chart.invalidateIndicator(compare.indicatorId)
    }
    return true
  }

  remove (id: string): boolean {
    const compare = this.compares.get(id)
    if (compare === undefined) return false
    this.compares.delete(id)
    try { this.host.chart.removeIndicator(compare.indicatorId) } catch { /* already gone */ }
    this.host.chart.unregisterIndicator(compare.name, compare.calculate)
    return true
  }

  /** Drop compares whose indicator the person removed in the Indicators list or the legend. */
  reconcile (): void {
    if (this.compares.size === 0) return
    const live = new Set(this.host.chart.listIndicators().map(indicator => indicator.id))
    for (const compare of [...this.compares.values()]) if (!live.has(compare.indicatorId)) this.remove(compare.id)
  }

  /** Fetch every compare's bars again for the range now loaded. `tail` refreshes only when 30 seconds have passed. */
  async refresh (reason: 'range' | 'tail'): Promise<void> {
    if (this.disposed || this.compares.size === 0 || this.host.replaying?.() === true) return
    const now = this.host.now()
    const due = [...this.compares.values()].filter(item => reason === 'range' || now - item.fetchedAt >= TAIL_REFRESH_MS)
    // The market the chart shows may have become one of the compares: it is the chart's own line now.
    const own = symbolKey(this.host.market().symbol)
    for (const compare of due) if (symbolKey(compare.symbol) === own) this.remove(compare.id)
    await Promise.all(due.filter(item => this.compares.has(item.id)).map(async compare => {
      // Counted per comparison: a tick that fetches nothing must not discard a range fetch still in flight.
      const request = ++compare.request
      try {
        const bars = await this.fetch(compare.symbol)
        if (this.disposed || request !== compare.request || !this.compares.has(compare.id)) return
        const newest = bars[bars.length - 1].timestamp
        if (compare.livePeriod === this.host.market().period.text) for (const bar of compare.live) if (bar.timestamp >= newest) upsert(bars, bar)
        compare.bars = bars; compare.fetchedAt = this.host.now()
        this.host.chart.invalidateIndicator(compare.indicatorId)
      } catch (error) {
        compare.fetchedAt = this.host.now()
        this.host.report(error)
      }
    }))
  }

  dispose (): void { this.disposed = true; this.compares.clear() }

  private async fetch (symbol: SymbolInfo): Promise<CompareBar[]> {
    const { period } = this.host.market(), main = this.host.chart.getBars()
    const first = main[0], last = main[main.length - 1]
    if (first === undefined || last === undefined) throw new Error('Load the chart before comparing')
    const controller = new AbortController(), wanted = Math.min(main.length, 5000)
    const byTime = new Map<number, CompareBar>()
    // A feed may serve fewer bars per request than the chart shows: ask further back until the first bar shown is covered.
    let to = last.timestamp + 1, oldest = Infinity
    for (let page = 0; page < MAX_PAGES; page++) {
      const answer: MarketBar[] | HistoryResult = await this.host.datafeed.getHistoryKLineData(symbol, period, first.timestamp, to, { signal: controller.signal, firstDataRequest: page === 0, countBack: wanted })
      const raw = Array.isArray(answer) ? answer : answer.bars
      let earliest = Infinity
      for (const bar of raw) {
        if (!Number.isFinite(bar.timestamp) || !Number.isFinite(bar.close)) continue
        byTime.set(bar.timestamp, { timestamp: bar.timestamp, close: bar.close })
        if (bar.timestamp < earliest) earliest = bar.timestamp
      }
      const done = !Array.isArray(answer) && answer.noData === true
      if (!(earliest < oldest) || done || earliest <= first.timestamp) break
      oldest = earliest; to = earliest
    }
    const bars = [...byTime.values()].sort((a, b) => a.timestamp - b.timestamp)
    if (bars.length === 0) throw new Error(`No ${period.text} bars for ${symbol.ticker} in the range shown`)
    return bars
  }
}
