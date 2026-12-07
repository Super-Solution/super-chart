/**
 * Frame-time motion shared by every renderer: no DOM, no timers, only pure functions of the time since the last frame.
 * All easing here is exponential approach, so it does not depend on the frame rate: two frames of 8 ms move a value as
 * far as one frame of 16 ms. A renderer owns the clock and passes `dt` in milliseconds.
 */

/** The time constants (milliseconds) and friction of every animated movement. A smaller constant is snappier. */
export interface MotionOptions {
  /** Wheel and pinch zoom: how fast the view closes on the zoom the person asked for. Default 60. */
  zoomTau?: number
  /** A flicked drag that keeps gliding after release: the time over which its speed fades. Default 220. */
  coastTau?: number
  /** Jump to the latest bar, a range button, go to a date, a new bar sliding in. Default 160. */
  navTau?: number
  /** The automatic price range sliding to the range its bars need. Default 120. */
  priceTau?: number
}

export const DEFAULT_MOTION: Readonly<Required<MotionOptions>> = Object.freeze({ zoomTau: 60, coastTau: 220, navTau: 160, priceTau: 90 })

export function resolveMotion (options: MotionOptions | undefined): Readonly<Required<MotionOptions>> {
  const out = { ...DEFAULT_MOTION }
  for (const key of Object.keys(DEFAULT_MOTION) as Array<keyof MotionOptions>) {
    const value = options?.[key]
    if (value === undefined) continue
    if (!Number.isFinite(value) || value < 1 || value > 5000) throw new RangeError(`motion.${key} must be from 1 to 5000 milliseconds`)
    out[key] = value
  }
  return Object.freeze(out)
}

/** The share of the remaining distance covered in `dt` milliseconds with time constant `tau`. */
export function approachShare (dt: number, tau: number): number {
  if (!(dt > 0)) return 0
  return 1 - Math.exp(-dt / Math.max(1e-6, tau))
}

/** Move `current` toward `target`: the same share of the gap per unit time at any frame rate. */
export function approach (current: number, target: number, dt: number, tau: number): number {
  return current + (target - current) * approachShare(dt, tau)
}

/**
 * Move a [low, high] range toward another. The two edges close the gap at the same rate, so the middle and the height
 * both ease. Returns the target itself once the remaining gap is under `epsilon` of the target's height, so a
 * renderer can stop drawing.
 */
export function approachRange (current: readonly [number, number], target: readonly [number, number], dt: number, tau: number, epsilon = 0.0015): readonly [number, number] {
  const height = Math.max(Math.abs(target[1] - target[0]), Number.EPSILON)
  if (Math.abs(target[0] - current[0]) <= epsilon * height && Math.abs(target[1] - current[1]) <= epsilon * height) return target
  const share = approachShare(dt, tau)
  return [current[0] + (target[0] - current[0]) * share, current[1] + (target[1] - current[1]) * share]
}

/** Where a drag released at `velocity` (units per millisecond) has coasted to `elapsed` milliseconds later, and the speed left. */
export function coastOffset (velocity: number, elapsed: number, tau: number): { distance: number, speed: number } {
  const decay = Math.exp(-Math.max(0, elapsed) / tau)
  return { distance: velocity * tau * (1 - decay), speed: velocity * decay }
}

/**
 * Wheel zoom: the share of the zoom still wanted (`log(target span / current span)`) that this frame applies. The
 * span moves along a log scale so a zoom out and a zoom in of the same factor feel the same.
 */
export function zoomSpanStep (span: number, targetSpan: number, dt: number, tau: number): number {
  return span * Math.exp(Math.log(targetSpan / span) * approachShare(dt, tau))
}

/** Whether the user asked their system for less movement. Pass `matchMedia` of the host window; absent means no preference. */
export function prefersReducedMotion (win: { matchMedia?: (query: string) => { matches: boolean } } | undefined): boolean {
  try { return win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true } catch { return false }
}
