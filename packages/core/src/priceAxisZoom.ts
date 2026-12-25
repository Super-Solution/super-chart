/**
 * Price-axis scaling shared by every renderer: no DOM, no timers. A wheel notch, a trackpad stroke, a pinch or a drag on
 * the price axis all change the visible price range by a factor `exp(gain * distance)`, about an anchor price that stays
 * where it is on screen. The range is scaled in the axis's own space (log prices on a log axis), so a zoom in and a zoom
 * out of the same distance return to the same range on any scale, and the price under the pointer never drifts.
 */
import { approachShare, coastOffset } from './motion'
import type { PriceScaleMode } from './model/priceScale'

/** Tuning of price-axis scaling. Every field has a default; see `DEFAULT_PRICE_AXIS`. */
export interface PriceAxisOptions {
  /** Zoom per pixel of mouse-wheel or trackpad scroll: a 100 px notch scales the range by `exp(100 * wheelGain)`. Default 0.0015 (about 16% a notch). */
  wheelGain?: number
  /** Zoom per pixel of a trackpad pinch (ctrl+wheel, whose deltas are a few pixels each). Default 0.01. */
  pinchGain?: number
  /** Zoom per plot height of an axis drag: dragging the whole height scales by `exp(dragGain)`. Default 2. */
  dragGain?: number
  /** One wheel event counts as at most this many pixels, so a fast spin or a huge delta cannot leap. Default 240. */
  maxWheelDelta?: number
  /** Pixels per line when a wheel reports lines (`deltaMode` 1, Firefox and some mice). Default 16. */
  lineHeight?: number
  /** Time constant (ms) of the glide toward the range a mouse-wheel notch asked for; it settles in about 4x this. Default 40. */
  wheelTau?: number
  /** Time constant (ms) for a trackpad's stream of small deltas, which is already smooth: just enough to hide event jitter. Default 18. */
  trackpadTau?: number
  /** Time constant (ms) over which a flicked touch or pen drag on the axis keeps scaling after release. 0 turns it off. Default 160. */
  coastTau?: number
  /** Where an axis drag scales about: the price where the drag started (`pointer`, default) or the middle of the axis (`center`). */
  dragAnchor?: 'pointer' | 'center'
  /** How far in a hand-set range may zoom, as a share of the automatic range's height. Default 1/200. */
  minSpanRatio?: number
  /** How far out a hand-set range may zoom, as a multiple of the automatic range's height. Default 10. */
  maxSpanRatio?: number
}

export const DEFAULT_PRICE_AXIS: Readonly<Required<PriceAxisOptions>> = Object.freeze({
  wheelGain: 0.0015,
  pinchGain: 0.01,
  dragGain: 2,
  maxWheelDelta: 240,
  lineHeight: 16,
  wheelTau: 40,
  trackpadTau: 18,
  coastTau: 160,
  dragAnchor: 'pointer',
  minSpanRatio: 1 / 200,
  maxSpanRatio: 10
})

export function resolvePriceAxis (options: PriceAxisOptions | undefined): Readonly<Required<PriceAxisOptions>> {
  const out: Required<PriceAxisOptions> = { ...DEFAULT_PRICE_AXIS }
  if (options === undefined) return DEFAULT_PRICE_AXIS
  const positive = (key: 'wheelGain' | 'pinchGain' | 'dragGain' | 'maxWheelDelta' | 'lineHeight' | 'minSpanRatio' | 'maxSpanRatio'): void => {
    const value = options[key]
    if (value === undefined) return
    if (!Number.isFinite(value) || value <= 0) throw new RangeError(`priceAxis.${key} must be a positive number`)
    out[key] = value
  }
  const time = (key: 'wheelTau' | 'trackpadTau' | 'coastTau'): void => {
    const value = options[key]
    if (value === undefined) return
    if (!Number.isFinite(value) || value < 0 || value > 5000) throw new RangeError(`priceAxis.${key} must be from 0 to 5000 milliseconds`)
    out[key] = value
  }
  for (const key of ['wheelGain', 'pinchGain', 'dragGain', 'maxWheelDelta', 'lineHeight', 'minSpanRatio', 'maxSpanRatio'] as const) positive(key)
  for (const key of ['wheelTau', 'trackpadTau', 'coastTau'] as const) time(key)
  if (options.dragAnchor !== undefined) {
    if (options.dragAnchor !== 'pointer' && options.dragAnchor !== 'center') throw new RangeError('priceAxis.dragAnchor must be "pointer" or "center"')
    out.dragAnchor = options.dragAnchor
  }
  if (out.minSpanRatio >= 1 || out.maxSpanRatio <= 1) throw new RangeError('priceAxis.minSpanRatio must be under 1 and maxSpanRatio over 1')
  return Object.freeze(out)
}

/** What produced a wheel event: a mouse wheel's notches, a trackpad's stream of small deltas, or a trackpad pinch. */
export type WheelKind = 'notch' | 'trackpad' | 'pinch'

/** Tell a mouse notch from a trackpad: a line or page delta, or a whole pixel delta of 50 or more, is a notch. */
export function wheelKind (event: { deltaY: number, deltaMode: number, ctrlKey?: boolean }): WheelKind {
  if (event.ctrlKey === true) return 'pinch'
  if (event.deltaMode !== 0) return 'notch'
  const delta = Math.abs(event.deltaY)
  return delta >= 50 && Number.isInteger(delta) ? 'notch' : 'trackpad'
}

/** A wheel delta in pixels: lines and pages converted, and one event clamped to `maxWheelDelta`. Not finite is 0. */
export function normalizeWheelDelta (delta: number, deltaMode: number, pageHeight: number, options: Pick<Required<PriceAxisOptions>, 'lineHeight' | 'maxWheelDelta'> = DEFAULT_PRICE_AXIS): number {
  if (!Number.isFinite(delta)) return 0
  const unit = deltaMode === 1 ? options.lineHeight : deltaMode === 2 ? Math.max(1, pageHeight) : 1
  return Math.max(-options.maxWheelDelta, Math.min(options.maxWheelDelta, delta * unit))
}

/** A price in the axis's own space (log price on a log axis; percentage is linear in price, so it stays as is). */
export function toAxisSpace (price: number, mode: PriceScaleMode | undefined): number {
  return mode === 'log' ? Math.log(price) : price
}

export function fromAxisSpace (value: number, mode: PriceScaleMode | undefined): number {
  return mode === 'log' ? Math.exp(value) : value
}

/**
 * A range in axis space, as `[low, high]`, and the anchor: `anchor` is the axis-space value to keep fixed and `fraction`
 * its place from the low edge (0) to the high edge (1). Scaling keeps `anchor` at `fraction`.
 */
export interface AxisRange { low: number, high: number }

/** Scale an axis-space range by `factor` about `anchor`; the anchor keeps its place. */
export function scaleAxisRange (range: AxisRange, anchor: number, factor: number): AxisRange {
  return { low: anchor + (range.low - anchor) * factor, high: anchor + (range.high - anchor) * factor }
}

/** Clamp a span to `[reference * minSpanRatio, reference * maxSpanRatio]`; without a reference it is left alone. */
export function clampSpan (span: number, reference: number | undefined, options: Pick<Required<PriceAxisOptions>, 'minSpanRatio' | 'maxSpanRatio'> = DEFAULT_PRICE_AXIS): number {
  if (reference === undefined || !(reference > 0) || !Number.isFinite(reference)) return span
  return Math.max(reference * options.minSpanRatio, Math.min(reference * options.maxSpanRatio, span))
}

/** The range of `span` that keeps `anchor` at `fraction` of the way up. */
export function rangeAbout (anchor: number, fraction: number, span: number): AxisRange {
  const low = anchor - fraction * span
  return { low, high: low + span }
}

/** Convert an axis-space range to raw prices, or null when it is not a usable range. */
export function rawRange (range: AxisRange, mode: PriceScaleMode | undefined): [number, number] | null {
  const a = fromAxisSpace(range.low, mode), b = fromAxisSpace(range.high, mode)
  if (!Number.isFinite(a) || !Number.isFinite(b) || !(b > a) || (mode === 'log' && a <= 0)) return null
  return [a, b]
}

/**
 * A wheel zoom in flight. Each input multiplies the target height; every frame the drawn height closes the gap on a log
 * scale (frame-rate independent), with the anchor of the latest input held in place, so the price under the pointer stays
 * under it on every frame, not only at the end. A time constant of 0 applies the target at once (reduced motion).
 */
export class AxisZoomGlide {
  private span: number
  private target: number
  private anchor: number
  private fraction: number
  tau: number
  constructor (range: AxisRange, private readonly reference: number | undefined, private readonly options: Pick<Required<PriceAxisOptions>, 'minSpanRatio' | 'maxSpanRatio'> = DEFAULT_PRICE_AXIS) {
    this.span = this.target = range.high - range.low
    this.anchor = range.low; this.fraction = 0; this.tau = 0
  }

  /** Add an input: scale the target by `factor` about the place `fraction` (0 low, 1 high) of the range drawn now. */
  push (factor: number, fraction: number, tau: number): void {
    const now = this.current()
    const f = Math.max(0, Math.min(1, fraction))
    this.anchor = now.low + f * (now.high - now.low); this.fraction = f
    this.target = clampSpan(this.target * factor, this.reference, this.options)
    this.tau = tau
  }

  /** The range drawn now. */
  current (): AxisRange { return rangeAbout(this.anchor, this.fraction, this.span) }

  /** Advance by `dt` milliseconds; returns the range to draw and whether the glide has landed. */
  step (dt: number): { range: AxisRange, done: boolean } {
    const gap = Math.log(this.target / this.span)
    if (this.tau <= 0 || Math.abs(gap) < 5e-4) this.span = this.target
    else this.span = this.span * Math.exp(gap * approachShare(dt, this.tau))
    return { range: this.current(), done: this.span === this.target }
  }
}

/** An axis drag: the range at the press, scaled by `exp(dragGain * distance / plotHeight)` about the anchor. Positive distance (down) zooms out. */
export function dragAxisRange (start: AxisRange, anchor: number, distance: number, plotHeight: number, reference: number | undefined, options: Pick<Required<PriceAxisOptions>, 'dragGain' | 'minSpanRatio' | 'maxSpanRatio'> = DEFAULT_PRICE_AXIS): AxisRange {
  const span = start.high - start.low
  const factor = Math.exp(Math.max(-8, Math.min(8, options.dragGain * distance / Math.max(1, plotHeight))))
  const next = clampSpan(span * factor, reference, options)
  return scaleAxisRange(start, anchor, next / span)
}

/** After a flicked drag: the extra log-zoom `elapsed` ms after release at `velocity` (log-zoom per ms), and whether it has faded. */
export function axisCoast (velocity: number, elapsed: number, tau: number): { logZoom: number, done: boolean } {
  if (!(tau > 0) || velocity === 0) return { logZoom: 0, done: true }
  const { distance, speed } = coastOffset(velocity, elapsed, tau)
  return { logZoom: distance, done: Math.abs(speed) < 2e-5 }
}

/** Share of the automatic range's data span added above and below it (see `createPriceScale`). */
export const AUTO_SCALE_PADDING = 0.08

/**
 * The values an automatic scale would have to fit to draw exactly `range` (the range less its padding), so an automatic
 * range that eases from a hand-set one starts where the hand left it instead of 16% further out.
 */
export function unpaddedRange (range: readonly [number, number], mode: PriceScaleMode | undefined): readonly [number, number] {
  const low = toAxisSpace(range[0], mode), high = toAxisSpace(range[1], mode)
  const inset = (high - low) * AUTO_SCALE_PADDING / (1 + 2 * AUTO_SCALE_PADDING)
  const a = fromAxisSpace(low + inset, mode), b = fromAxisSpace(high - inset, mode)
  return Number.isFinite(a) && Number.isFinite(b) && b > a ? [a, b] : range
}
