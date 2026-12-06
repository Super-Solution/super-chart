import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildEngineFrame, derivePrecision, normalizeBars, timeAxisTicks, viewportSpan, type MarketBar, type Viewport
} from '@supersolutions/super-chart-core'
import { createChartGestures, type InteractionMode, type ChartTouchEvent } from './gestures'
import { createStudyComputer, periodTimespan, resolveWindow, snapshotForWindow, windowAnchor } from './model'

const DAY = 86400000
const candles: MarketBar[] = Array.from({ length: 240 }, (_, i) => ({
  timestamp: Date.UTC(2025, 0, 1) + i * DAY, open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, volume: 1e5 + 50 * i
}))
const viewport = { i0: 90.25, i1: 149.75 }
const snapshot = snapshotForWindow(candles, viewport, 'candles')
const frame = buildEngineFrame(snapshot, candles, [], 360, 580)
type Finger = readonly [number, number]
function event (points: readonly Finger[], change?: Finger): ChartTouchEvent {
  const native = ([locationX, locationY]: Finger) => ({ locationX, locationY })
  const changed = native(change ?? points[0])
  return { nativeEvent: { ...changed, touches: points.map(native), changedTouches: [changed] } }
}
function harness (mode: InteractionMode = 'chart', drawing = false, capture = false) {
  const inspect = vi.fn(), changeViewport = vi.fn<(v: Viewport) => void>(), reset = vi.fn(), onPress = vi.fn()
  const layers = { begin: vi.fn(() => capture), cancel: vi.fn(), end: vi.fn(), finishPath: vi.fn(), move: vi.fn(), tap: vi.fn(() => false) }
  const { handlers, cancel } = createChartGestures(() => ({ frame, mode, drawing, layers, inspect, changeViewport, reset, onPress }))
  function tap (p: Finger) { handlers.onTouchStart(event([p])); handlers.onTouchEnd(event([], p)) }
  return { handlers, cancel, tap, inspect, changeViewport, reset, onPress, layers }
}
afterEach(() => vi.useRealTimers())

describe('native chart touch interaction', () => {
  it('pans horizontally in chart coordinates and excludes tap and hold', () => {
    vi.useFakeTimers()
    const h = harness()
    h.handlers.onTouchStart(event([[60, 100]]))
    h.handlers.onTouchMove(event([[120, 100]]))
    vi.advanceTimersByTime(600)
    h.handlers.onTouchEnd(event([], [120, 100]))
    expect(h.changeViewport.mock.calls[0][0].i0).toBeCloseTo(viewport.i0 - 60 * (viewportSpan(viewport) - 1) / frame.model.geometry.plotWidth)
    expect(h.layers.tap).not.toHaveBeenCalled()
    expect(h.inspect.mock.calls).toEqual([[null]])
  })
  it('inspects on stationary hold and tracks fingers without panning', () => {
    vi.useFakeTimers()
    const h = harness()
    h.handlers.onTouchStart(event([[135, 120]]))
    vi.advanceTimersByTime(365)
    h.handlers.onTouchMove(event([[110, 140]]))
    h.handlers.onTouchEnd(event([], [110, 140]))
    expect(h.inspect.mock.calls).toEqual([[{ x: 135, y: 120 }], [{ x: 110, y: 140 }]])
    expect(h.changeViewport).not.toHaveBeenCalled()
    expect(h.onPress).not.toHaveBeenCalled()
  })
  it('keeps the bar under a moving pinch midpoint and suppresses a release tap', () => {
    const h = harness()
    h.handlers.onTouchStart(event([[80, 170]]))
    h.handlers.onTouchStart(event([[80, 170], [160, 170]]))
    h.handlers.onTouchMove(event([[55, 170], [215, 170]]))
    const next = h.changeViewport.mock.calls[0][0]
    const { left, plotWidth } = frame.model.geometry
    expect(viewportSpan(next)).toBeCloseTo(viewportSpan(viewport) / 2)
    const logical = (v: Viewport, x: number) => v.i0 + (x - left) / plotWidth * (v.i1 - v.i0)
    expect(logical(next, 135)).toBeCloseTo(logical(viewport, 120))
    h.handlers.onTouchEnd(event([[55, 170]], [215, 170]))
    h.handlers.onTouchEnd(event([], [55, 170]))
    expect(h.layers.tap).not.toHaveBeenCalled()
  })
  it('lets vertical pans scroll the parent and assigns horizontal gestures to the chart', () => {
    const h = harness('scroll')
    const down = event([[70, 100]])
    expect(h.handlers.onStartShouldSetResponder(down)).toBe(false)
    h.handlers.onTouchStart(down)
    const vertical = event([[73, 138]])
    expect(h.handlers.onMoveShouldSetResponder(vertical)).toBe(false)
    h.handlers.onTouchMove(vertical)
    expect(h.handlers.onResponderTerminationRequest()).toBe(true)
    h.handlers.onResponderTerminate()
    h.handlers.onTouchStart(down)
    const horizontal = event([[115, 102]])
    expect(h.handlers.onMoveShouldSetResponder(horizontal)).toBe(true)
    h.handlers.onTouchMove(horizontal)
    expect(h.handlers.onResponderTerminationRequest()).toBe(false)
    expect(h.changeViewport).toHaveBeenCalledTimes(1)
    h.cancel()
  })
  it('delivers hits to a bubble or annotation before generic taps and double-tap reset', () => {
    const h = harness()
    h.layers.tap.mockReturnValueOnce(true)
    h.tap([120, 80])
    expect(h.onPress).not.toHaveBeenCalled()
    h.tap([180, 65])
    h.tap([181, 64])
    expect(h.onPress).toHaveBeenCalledTimes(1)
    expect(h.reset).toHaveBeenCalledOnce()
  })
  it('preserves close anchor placements and cancels a captured freehand stroke on pinch', () => {
    const h = harness('chart', true)
    h.layers.tap.mockReturnValue(true)
    h.tap([120, 80])
    h.tap([128, 89])
    expect(h.layers.tap).toHaveBeenCalledTimes(2)
    h.layers.begin.mockReturnValue(true)
    h.handlers.onTouchStart(event([[66, 55]]))
    h.handlers.onTouchMove(event([[67, 58]]))
    expect(h.layers.move).toHaveBeenCalledOnce()
    h.handlers.onTouchStart(event([[67, 58], [135, 60]]))
    expect(h.layers.cancel).toHaveBeenCalledOnce()
    h.handlers.onTouchEnd(event([], [135, 60]))
    expect(h.layers.end).not.toHaveBeenCalled()
    expect(h.reset).not.toHaveBeenCalled()
  })
  it('releases hold timers on termination and leaves noninteractive previews passive', () => {
    vi.useFakeTimers()
    const h = harness()
    h.handlers.onTouchStart(event([[88, 22]]))
    h.cancel()
    vi.advanceTimersByTime(500)
    expect(h.inspect).not.toHaveBeenCalled()
    const passive = harness('none')
    const move = event([[88, 22]])
    expect(passive.handlers.onStartShouldSetResponder(move)).toBe(false)
    expect(passive.handlers.onMoveShouldSetResponder(move)).toBe(false)
    passive.handlers.onTouchStart(move)
    passive.handlers.onTouchMove(move)
    passive.handlers.onTouchEnd(event([], [88, 22]))
    expect(passive.layers.tap).not.toHaveBeenCalled()
  })
})

describe('mobile viewport and scale', () => {
  it('retains a historical fractional anchor after prepending pages, appending ticks or rotating', () => {
    const anchor = windowAnchor(candles, viewport)
    const prefix = { ...candles[0], timestamp: candles[0].timestamp - DAY }
    const more = [...candles, { ...candles[239], timestamp: candles[239].timestamp + DAY }]
    expect(resolveWindow([prefix, ...candles], anchor, 310)).toEqual({ i0: viewport.i0 + 1, i1: viewport.i1 + 1 })
    expect(resolveWindow(more, anchor, 620)).toEqual(viewport)
    const tail = resolveWindow(candles, null, 300)
    const next = resolveWindow(more, windowAnchor(candles, tail), 300)
    expect(next.i1).toBe(tail.i1 + 1)
    expect(viewportSpan(next)).toBe(viewportSpan(tail))
  })
  it('uses distinct daily, intraday and monthly axes and spaces localized ticks on a narrow phone', () => {
    expect(['1m', '15m', '4H', '1D', '1W', '1M'].map(periodTimespan)).toEqual(['minute', 'minute', 'hour', 'day', 'week', 'month'])
    const studies = createStudyComputer([{ name: 'RSI' }, { name: 'MACD' }], true)(candles)
    const compact = buildEngineFrame(snapshot, candles, studies, 320, 390)
    expect(compact.panes.map(p => p.id)).toHaveLength(3)
    expect(compact.panes[0].frame.model.plottedSeries.some(s => s.source.overlay)).toBe(true)
    const ticks = timeAxisTicks(snapshot.bars.map(b => b.timestamp), compact.model.xPositions, {
      minSpacing: 55, left: compact.model.geometry.left, right: compact.model.geometry.right, locale: 'zh-TW', timespan: 'day'
    })
    expect(ticks.length).toBeGreaterThan(1)
    ticks.slice(1).forEach((tick, i) => expect(compact.model.xPositions[tick.index] - compact.model.xPositions[ticks[i].index]).toBeGreaterThanOrEqual(55))
    expect(compact.panes.every(p => p.frame.model.geometry.bottom <= p.height && p.frame.model.geometry.plotHeight > 0)).toBe(true)
  })
  it('keeps sub-cent quotes legible at derived precision and accepts singleton and empty histories', () => {
    const micro = [{ timestamp: 1000, open: 0.000001, low: 0.00000081, high: 0.00000114, close: 0.0000011 }]
    const price = derivePrecision(micro)
    const tinyFrame = buildEngineFrame(snapshotForWindow(micro, resolveWindow(micro, null, 260), 'candles'), micro, [], 320, 200)
    expect(Number(tinyFrame.panes[0].scale.label(micro[0].close, price))).toBeCloseTo(micro[0].close, 9)
    expect(normalizeBars([], 1).bars).toEqual([])
    expect(windowAnchor([], { i0: 0, i1: 0 })).toBeNull()
  })
})
