/**
 * Axis labels that come and go when the tick density changes fade instead of popping. A tick is identified by its value
 * across frames. When the step between ticks changes (a zoom crossed a density threshold), the ticks that are no longer
 * wanted fade out and the new in-between ones fade in; ticks that stay are fully opaque and simply move with the scale.
 * With an unchanged step (a pan, a live tick) a tick that scrolls in or out appears or leaves at once, as it should.
 *
 * Opacity eases exponentially toward 0 or 1 (an ease-out in both directions), so a reversal mid-fade continues from the
 * opacity it has instead of jumping: a step that flips back and forth at a threshold cannot flicker. No DOM, no timers;
 * the renderer passes `dt`. The hot path allocates nothing once its small pool is warm.
 */
import { approachShare } from './motion'

export interface TickFadeOptions {
  /** Time constant (ms) of a new tick's fade-in; it is visually complete in about 3.5x this. Default 40 (about 140 ms). */
  fadeInTau?: number
  /** Time constant (ms) of a dropped tick's fade-out, a little faster. Default 30 (about 105 ms). */
  fadeOutTau?: number
  /** At most this many ticks are tracked; the faintest fading ones go first. Default 48. */
  cap?: number
}

export const DEFAULT_TICK_FADE: Readonly<Required<TickFadeOptions>> = Object.freeze({ fadeInTau: 40, fadeOutTau: 30, cap: 48 })

interface Entry { value: number, alpha: number, target: 0 | 1, seen: number }

/** Below this distance from its target an opacity lands on it. */
const SNAP = 0.02

/** A stable identity for a tick value: ticks are computed afresh each frame and carry floating-point noise. */
export function tickKey (value: number): number {
  return Number(value.toPrecision(10))
}

export class TickFader {
  private readonly entries = new Map<number, Entry>()
  private readonly pool: Entry[] = []
  private readonly options: Readonly<Required<TickFadeOptions>>
  private step = Number.NaN
  private generation = 0

  constructor (options: TickFadeOptions = {}) {
    this.options = { ...DEFAULT_TICK_FADE, ...options }
  }

  /**
   * Take this frame's ticks and the step between them (in the axis's own space), advance the fades by `dt` ms, and return
   * whether any tick is still fading (the renderer should draw another frame). `animate` false: everything lands at once.
   */
  update (ticks: readonly number[], step: number, dt: number, animate: boolean): boolean {
    const generation = ++this.generation
    const changed = Number.isFinite(this.step) && !(Math.abs(step / this.step - 1) < 1e-6)
    const first = this.entries.size === 0
    this.step = step
    for (let i = 0; i < ticks.length; i++) {
      const value = ticks[i], key = tickKey(value)
      if (!Number.isFinite(key)) continue
      let entry = this.entries.get(key)
      if (entry === undefined) {
        entry = this.pool.pop() ?? { value, alpha: 1, target: 1, seen: 0 }
        entry.alpha = animate && changed && !first ? 0 : 1
        this.entries.set(key, entry)
      }
      entry.value = value; entry.target = 1; entry.seen = generation
    }
    let fading = false
    const shareIn = approachShare(dt, this.options.fadeInTau), shareOut = approachShare(dt, this.options.fadeOutTau)
    for (const [key, entry] of this.entries) {
      if (entry.seen !== generation) {
        // Gone with the same step (scrolled off) and fully shown: it leaves at once. Otherwise it fades out.
        if (!animate || (!changed && entry.target === 1 && entry.alpha >= 1)) { this.release(key, entry); continue }
        entry.target = 0
      }
      if (!animate) { entry.alpha = entry.target; continue }
      entry.alpha += (entry.target - entry.alpha) * (entry.target === 1 ? shareIn : shareOut)
      if (Math.abs(entry.target - entry.alpha) < SNAP) entry.alpha = entry.target
      if (entry.alpha === 0 && entry.target === 0) { this.release(key, entry); continue }
      if (entry.alpha !== entry.target) fading = true
    }
    while (this.entries.size > this.options.cap) {
      let faintest: [number, Entry] | null = null
      for (const pair of this.entries) if (pair[1].target === 0 && (faintest === null || pair[1].alpha < faintest[1].alpha)) faintest = pair
      if (faintest === null) break
      this.release(faintest[0], faintest[1])
    }
    return fading
  }

  /** Visit every tick to draw with its opacity (0..1] and whether it is arriving (fading in) rather than leaving; fully faded ticks are not visited. */
  each (visit: (value: number, opacity: number, entering: boolean) => void): void {
    for (const entry of this.entries.values()) if (entry.alpha > 0) visit(entry.value, entry.alpha, entry.target === 1)
  }

  /** Forget every tick (the next update shows its ticks at once). */
  reset (): void {
    for (const [key, entry] of this.entries) this.release(key, entry)
    this.step = Number.NaN
  }

  get size (): number { return this.entries.size }

  private release (key: number, entry: Entry): void {
    this.entries.delete(key)
    if (this.pool.length < this.options.cap) this.pool.push(entry)
  }
}
