import { DEFAULT_PRICE_AXIS, buildEngineFrame, type EngineFrame, type EngineLayout, type FrameIndicator, type MarketBar, type PriceScaleOptions } from '@supersolutions/super-chart-core'


/** Each side keeps one plot width, at exactly the visible bar pitch and price scale. */
export function bufferedFrame (visible: EngineFrame, width: number, height: number, raw: readonly MarketBar[], display: readonly MarketBar[], studies: FrameIndicator[], layout: EngineLayout) {
  const { viewport } = visible.snapshot
  const span = viewport.i1 - viewport.i0
  const extra = span > 0 ? visible.model.geometry.plotWidth : 0
  if (!extra) return { frame: visible, extra, width }
  const buffer = { i0: viewport.i0 - span, i1: viewport.i1 + span }
  const start = Math.max(0, Math.floor(buffer.i0))
  const snapshot = { ...visible.snapshot, viewport: buffer, dataStart: start, bars: display.slice(start, Math.ceil(buffer.i1) + 1) }
  const paneScales = Object.fromEntries(visible.panes.slice(1).map(pane => [pane.id, { range: [pane.scale.min, pane.scale.max] as const }]))
  const primary = visible.panes[0].scale
  const frame = buildEngineFrame(snapshot, raw, studies, width + 2 * extra, height, {
    ...layout, axisGutter: width - visible.model.geometry.right,
    paneScales, priceScale: { ...layout.priceScale, range: [primary.min, primary.max] }
  }, undefined, raw)
  return { frame, extra, width: width + 2 * extra }
}

/** Keep the price at the original finger height fixed. Log ranges must be scaled in log space. */
export function dragPriceRange (range: readonly [number, number], fractionFromLow: number, delta: number, height: number, mode: PriceScaleOptions['mode']): readonly [number, number] {
  const log = mode === 'log'
  const lo = log ? Math.log(range[0]) : range[0], hi = log ? Math.log(range[1]) : range[1]
  const fraction = Math.max(0, Math.min(1, fractionFromLow))
  const center = lo + fraction * (hi - lo)
  // The same gain as a web axis drag (core `PriceAxisOptions.dragGain`), always from the range at the touch.
  const factor = Math.exp(Math.max(-4, Math.min(4, DEFAULT_PRICE_AXIS.dragGain * delta / Math.max(1, height))))
  const a = center + (lo - center) * factor, b = center + (hi - center) * factor
  const next = [log ? Math.exp(a) : a, log ? Math.exp(b) : b] as const
  return Number.isFinite(next[0]) && Number.isFinite(next[1]) && next[0] < next[1] && (!log || next[0] > 0) ? next : range
}

/** Limit painting to pixels actually present while a replacement buffer is in flight on JS. */
export function bufferTranslation (renderedStart: number, camera: number, scale: number, extra: number) {
  'worklet'
  return Math.max(-extra, Math.min(extra, (renderedStart - camera) * scale))
}

export function panStartAt (start: number, delta: number, pixelsPerBar: number, maximum: number) {
  'worklet'
  return Math.max(0, Math.min(maximum, start - delta / pixelsPerBar))
}
