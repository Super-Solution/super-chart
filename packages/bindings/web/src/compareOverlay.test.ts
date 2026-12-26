import { describe, expect, it } from 'vitest'
import type { IndicatorDefinition, MarketBar, SymbolInfo } from '@supersolutions/super-chart-core'
import { CompareOverlays, MAX_COMPARES, type CompareHost } from './compareOverlay'

const symbol = (ticker: string): SymbolInfo => ({ ticker, pricePrecision: 2 }) as SymbolInfo
const bar = (i: number, close: number): MarketBar => ({ timestamp: i * 60_000, open: close, high: close, low: close, close, volume: 1 })

function setup (options: { feed?: CompareHost['datafeed']['getHistoryKLineData'], replaying?: () => boolean } = {}): { overlays: CompareOverlays, calls: string[], definitions: Map<string, IndicatorDefinition>, instances: Map<string, { id: string, name: string, visible: boolean }>, clock: { now: number }, fetches: { count: number } } {
  const definitions = new Map<string, IndicatorDefinition>(), instances = new Map<string, { id: string, name: string, visible: boolean }>(), calls: string[] = [], clock = { now: 0 }, fetches = { count: 0 }
  let next = 0
  const chart = {
    getBars: () => [bar(0, 100), bar(1, 101), bar(2, 102)],
    registerIndicator: (definition: IndicatorDefinition) => { definitions.set(definition.name, definition); calls.push(`register ${definition.name}`) },
    unregisterIndicator: (name: string) => { calls.push(`unregister ${name}`); return definitions.delete(name) },
    addIndicator: (spec: { name: string }) => { const id = `i${++next}`; instances.set(id, { id, name: spec.name, visible: true }); return id },
    removeIndicator: (id: string) => instances.delete(id),
    invalidateIndicator: (id: string) => { calls.push(`invalidate ${id}`); return instances.has(id) },
    listIndicators: () => [...instances.values()],
    updateIndicator: (id: string, changes: { visible?: boolean }) => { const item = instances.get(id); if (item === undefined) return false; if (changes.visible !== undefined) item.visible = changes.visible; return true }
  }
  const host = {
    datafeed: { getHistoryKLineData: options.feed ?? (async () => { fetches.count++; return [bar(0, 10), bar(1, 11), bar(2, 12)] }) },
    chart, market: () => ({ symbol: symbol('MAIN'), period: { multiplier: 1, timespan: 'minute', text: '1m' } }), report: () => {}, now: () => clock.now, replaying: options.replaying
  } as unknown as CompareHost
  return { overlays: new CompareOverlays(host), calls, definitions, instances, clock, fetches }
}

describe('CompareOverlays', () => {
  it('adds a rebased line indicator, once per symbol, and refuses the chart\'s own market', async () => {
    const { overlays, definitions, instances } = setup()
    const id = await overlays.add(symbol('ETH'))
    expect(await overlays.add(symbol('ETH'))).toBe(id)
    expect(instances.size).toBe(1)
    const rows = [...definitions.values()][0].calculate([bar(0, 100), bar(1, 100), bar(2, 100)], [])
    expect(rows.map(row => Math.round(row.c ?? 0))).toEqual([100, 110, 120])
    await expect(overlays.add(symbol('MAIN'))).rejects.toThrow(/already shown/)
  })
  it('limits how many markets are compared', async () => {
    const { overlays } = setup()
    for (let i = 0; i < MAX_COMPARES; i++) await overlays.add(symbol(`S${i}`))
    await expect(overlays.add(symbol('ONE_MORE'))).rejects.toThrow(/At most/)
  })
  it('forgets a comparison whose indicator was removed elsewhere, and unregisters its definition', async () => {
    const { overlays, instances, definitions } = setup()
    await overlays.add(symbol('ETH'))
    instances.clear(); overlays.reconcile()
    expect(overlays.list()).toEqual([])
    expect(definitions.size).toBe(0)
  })
  it('fetches the latest bars again only every 30 seconds, and the range at once', async () => {
    const { overlays, clock, fetches } = setup()
    await overlays.add(symbol('ETH'))
    expect(fetches.count).toBe(1)
    clock.now = 10_000; await overlays.refresh('tail'); expect(fetches.count).toBe(1)
    clock.now = 31_000; await overlays.refresh('tail'); expect(fetches.count).toBe(2)
    await overlays.refresh('range'); expect(fetches.count).toBe(3)
  })
  it('asks further back when the feed serves fewer bars than the chart shows, and stops when a page adds nothing', async () => {
    const asked: Array<{ to: number, first: boolean | undefined }> = []
    // One bar per page, newest first: bars 2, then 1, then 0 (the chart's first), then a feed that repeats itself.
    const feed: CompareHost['datafeed']['getHistoryKLineData'] = async (_symbol, _period, _from, to, request) => { asked.push({ to, first: request?.firstDataRequest }); return [bar(Math.max(0, Math.min(2, to / 60_000 - 1)), 10)] }
    const { overlays, definitions } = setup({ feed })
    await overlays.add(symbol('ETH'))
    expect(asked.map(item => item.first)).toEqual([true, false, false])
    const rows = [...definitions.values()][0].calculate([bar(0, 100), bar(1, 100), bar(2, 100)], [])
    expect(rows.every(row => row.c !== null)).toBe(true)
    const stuck = setup({ feed: async () => [bar(2, 10)] })
    await expect(stuck.overlays.add(symbol('ETH'))).resolves.toBeTypeOf('string')
  })
  it('does not fetch again while replay shows only part of the history', async () => {
    const replay = { on: false }
    const { overlays, fetches } = setup({ replaying: () => replay.on })
    await overlays.add(symbol('ETH'))
    replay.on = true; await overlays.refresh('range'); expect(fetches.count).toBe(1)
    replay.on = false; await overlays.refresh('range'); expect(fetches.count).toBe(2)
  })
  it('shows one market at its own price and as a spread, each once, and refuses an unknown mode', async () => {
    const { overlays, definitions } = setup({ feed: async () => [bar(0, 110), bar(1, 100), bar(2, 102)] })
    const price = await overlays.add(symbol('ETH'), { mode: 'price' }), spread = await overlays.add(symbol('ETH'), { mode: 'spread' })
    expect(price).not.toBe(spread)
    expect(await overlays.add(symbol('ETH'), { mode: 'spread' })).toBe(spread)
    expect(overlays.list().map(item => item.mode)).toEqual(['price', 'spread'])
    const main = [bar(0, 100), bar(1, 101), bar(2, 102)]
    const [own, gap] = [...definitions.values()]
    expect([own.pane, gap.pane]).toEqual(['price', 'separate'])
    expect(own.calculate(main, []).map(row => row.c)).toEqual([110, 100, 102])
    expect(gap.calculate(main, []).map(row => row.c?.toFixed(2))).toEqual(['10.00', '-0.99', '0.00'])
    expect(gap.figures[0].format?.(10)).toBe('+10.000%')
    await expect(overlays.add(symbol('BTC'), { mode: 'ratio' as never })).rejects.toThrow(RangeError)
  })
  it('takes live bars for every comparison of the market, and does not poll while they keep coming', async () => {
    const { overlays, definitions, clock, fetches, calls } = setup()
    const id = await overlays.add(symbol('ETH'), { mode: 'price' })
    await overlays.add(symbol('ETH'), { mode: 'spread' })
    const fetched = fetches.count
    clock.now = 40_000
    expect(overlays.update(id, bar(2, 50))).toBe(true)
    expect(calls.filter(call => call.startsWith('invalidate'))).toHaveLength(2)
    const main = [bar(0, 100), bar(1, 100), bar(2, 100)]
    expect([...definitions.values()].map(definition => definition.calculate(main, [])[2].c)).toEqual([50, -50])
    await overlays.refresh('tail')
    expect(fetches.count).toBe(fetched)
    // A later fetch that is behind the live bar does not take it back.
    await overlays.refresh('range')
    expect([...definitions.values()][0].calculate(main, [])[2].c).toBe(50)
    expect(overlays.update('nope', bar(2, 1))).toBe(false)
    expect(() => overlays.update(id, { timestamp: NaN, close: 1 })).toThrow(TypeError)
  })
  it('keeps the answer of a range fetch when a tick asks for nothing while it runs', async () => {
    let release: ((bars: MarketBar[]) => void) | null = null, slow = false
    const feed: CompareHost['datafeed']['getHistoryKLineData'] = async () => slow ? await new Promise<MarketBar[]>(resolve => { release = resolve }) : [bar(0, 10), bar(1, 11), bar(2, 12)]
    const { overlays, definitions } = setup({ feed })
    await overlays.add(symbol('ETH'), { mode: 'price' })
    slow = true
    const running = overlays.refresh('range')
    await overlays.refresh('tail') // not due yet
    release!([bar(0, 20), bar(1, 21), bar(2, 22)])
    await running
    expect([...definitions.values()][0].calculate([bar(0, 1), bar(1, 1), bar(2, 1)], []).map(row => row.c)).toEqual([20, 21, 22])
  })
})
