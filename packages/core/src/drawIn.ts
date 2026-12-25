/**
 * How a mark draws in, the way a hand would draw it: a box is dragged out from one corner to the opposite one, a line runs
 * from its first point to its second, a path grows along its length, a marker lands with a small overshoot, and words
 * arrive as the shape lands. Pure geometry and timing: no DOM and no clock. A renderer passes the time and paints what
 * these return; `EngineAnnotations` in the web package is one, and an app's own overlay can be another.
 */

export interface DrawInPoint { readonly x: number, readonly y: number }
export interface DrawInRect { readonly x: number, readonly y: number, readonly width: number, readonly height: number }
export interface DrawInBounds { readonly left: number, readonly right: number, readonly top: number, readonly bottom: number }
export interface DrawInTiming {
  /** Milliseconds one mark takes. */
  readonly duration: number
  /** Milliseconds between the starts of consecutive marks. */
  readonly stagger: number
}

export const DEFAULT_DRAW_IN: Readonly<DrawInTiming> = Object.freeze({ duration: 560, stagger: 160 })

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value))
/** Quick out of the start, gentle into place: a line being drawn. */
export const drawInEaseOut = (t: number): number => 1 - (1 - clamp01(t)) ** 3
/** Slow start, quick middle, slow landing: a box being dragged. */
export const drawInEaseInOut = (t: number): number => { const v = clamp01(t); return v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2 }
/** A small overshoot past 1 before it settles, for a marker that lands. */
export const drawInEaseBack = (t: number): number => { const v = clamp01(t), c = 1.9; return 1 + (c + 1) * (v - 1) ** 3 + c * (v - 1) ** 2 }

/** Checks a timing; throws when a value is not 0 to 10 000 ms. Missing values come from `fallback`. */
export function resolveDrawIn (value: Partial<DrawInTiming> | undefined, fallback: DrawInTiming = DEFAULT_DRAW_IN): DrawInTiming {
  const duration = value?.duration ?? fallback.duration, stagger = value?.stagger ?? fallback.stagger
  if (!Number.isFinite(duration) || duration < 0 || duration > 10000 || !Number.isFinite(stagger) || stagger < 0 || stagger > 10000) throw new RangeError('drawIn duration and stagger must be from 0 to 10000 ms')
  return Object.freeze({ duration, stagger })
}

/** How far the mark at `index` (0 first) is through its draw-in, `elapsed` ms after the first began: 0 to 1. */
export function drawInProgress (elapsed: number, index: number, timing: DrawInTiming = DEFAULT_DRAW_IN): number {
  if (timing.duration <= 0) return elapsed >= index * timing.stagger ? 1 : 0
  return clamp01((elapsed - index * timing.stagger) / timing.duration)
}

/** Milliseconds until the last of `count` marks has drawn in. */
export function drawInTotal (count: number, timing: DrawInTiming = DEFAULT_DRAW_IN): number {
  return count <= 0 ? 0 : (count - 1) * timing.stagger + timing.duration
}

/** How opaque a mark's words are at this progress: they arrive in the last 45% of the shape. */
export function drawInWords (progress: number): number { return clamp01((progress - 0.55) / 0.45) }

/** A marker's scale at this progress, with its overshoot. */
export function drawInMarkerScale (progress: number): number { return progress >= 1 ? 1 : Math.max(0, drawInEaseBack(progress)) }

/**
 * The part of the box between `from` and `to` drawn so far, dragged out from `from` (a corner) toward `to` (the opposite
 * corner), and the tip of the drag. `pad` widens a flat box (a horizontal or vertical line) so it can serve as a clip.
 */
export function drawInBox (from: DrawInPoint, to: DrawInPoint, progress: number, pad = 0): { readonly rect: DrawInRect, readonly tip: DrawInPoint } {
  const e = drawInEaseInOut(progress)
  const tip = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e }
  return Object.freeze({
    rect: Object.freeze({ x: Math.min(from.x, tip.x) - pad, y: Math.min(from.y, tip.y) - pad, width: Math.abs(tip.x - from.x) + pad * 2, height: Math.abs(tip.y - from.y) + pad * 2 }),
    tip: Object.freeze(tip)
  })
}

/** The corner of `rect` nearest `point`, and the one opposite it: where a box drag starts and ends. */
export function drawInCorners (rect: DrawInRect, point: DrawInPoint | null): { readonly from: DrawInPoint, readonly to: DrawInPoint } {
  const right = rect.x + rect.width, bottom = rect.y + rect.height
  const fromRight = point !== null && Number.isFinite(point.x) && Math.abs(point.x - right) < Math.abs(point.x - rect.x)
  const fromBottom = point !== null && Number.isFinite(point.y) && Math.abs(point.y - bottom) < Math.abs(point.y - rect.y)
  return Object.freeze({
    from: Object.freeze({ x: fromRight ? right : rect.x, y: fromBottom ? bottom : rect.y }),
    to: Object.freeze({ x: fromRight ? rect.x : right, y: fromBottom ? rect.y : bottom })
  })
}

/** The part of the segment a→b inside the bounds, as parameters along it, or null when it misses (Liang–Barsky). */
export function clipSegmentToBounds (a: DrawInPoint, b: DrawInPoint, bounds: DrawInBounds): { readonly t0: number, readonly t1: number } | null {
  let t0 = 0, t1 = 1
  const dx = b.x - a.x, dy = b.y - a.y
  for (const [p, q] of [[-dx, a.x - bounds.left], [dx, bounds.right - a.x], [-dy, a.y - bounds.top], [dy, bounds.bottom - a.y]] as const) {
    if (p === 0) { if (q < 0) return null; continue }
    const r = q / p
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r } else { if (r < t0) return null; if (r < t1) t1 = r }
  }
  return { t0, t1 }
}

/**
 * The part of the line from `from` to `to` drawn so far, inside `bounds` when given (a line that runs far past the plot
 * still takes the whole duration to cross what is visible). Null when nothing of it is visible.
 */
export function drawInLine (from: DrawInPoint, to: DrawInPoint, progress: number, bounds?: DrawInBounds): { readonly from: DrawInPoint, readonly to: DrawInPoint } | null {
  const visible = bounds === undefined ? { t0: 0, t1: 1 } : clipSegmentToBounds(from, to, bounds)
  if (visible === null) return null
  const e = drawInEaseOut(progress), t = visible.t0 + (visible.t1 - visible.t0) * e
  const at = (k: number): DrawInPoint => Object.freeze({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k })
  return Object.freeze({ from: at(visible.t0), to: at(t) })
}

/** The first part of a path drawn so far, by length. */
export function drawInPolyline (points: readonly DrawInPoint[], progress: number): DrawInPoint[] {
  if (points.length === 0) return []
  const lengths = points.slice(1).map((point, i) => Math.hypot(point.x - points[i].x, point.y - points[i].y))
  let left = lengths.reduce((sum, length) => sum + length, 0) * drawInEaseOut(progress)
  const out: DrawInPoint[] = [points[0]]
  for (let i = 0; i < lengths.length; i++) {
    if (left >= lengths[i]) { out.push(points[i + 1]); left -= lengths[i]; continue }
    const t = lengths[i] === 0 ? 0 : left / lengths[i]
    out.push({ x: points[i].x + (points[i + 1].x - points[i].x) * t, y: points[i].y + (points[i + 1].y - points[i].y) * t })
    break
  }
  return out
}
