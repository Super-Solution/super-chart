import type { RealtimeSeries, CandleMode, RealtimeSeriesChange } from './realtimeSeries'
import type { MarketBar } from './types'
import { resolveViewportLimits, clampViewport, defaultViewport, panViewport, viewportSpan, zoomViewport, type Viewport, type ViewportLimits } from './viewport'
import { nearestBarIndex } from './series'
import { clampContinuousViewport, zoomContinuousViewport } from './continuousViewport'
import { approachShare, DEFAULT_MOTION } from './motion'

interface NavigationState { viewport: Viewport, count: number, following: boolean }

export interface RealtimeViewSnapshot {
  readonly version: number
  readonly viewport: Readonly<Viewport>
  /** First sampled candle index for an opt-in fractional viewport. */
  readonly dataStart?: number
  readonly length: number
  readonly hasMore: boolean
  readonly following: boolean
  readonly mode: CandleMode
  readonly bars: ReadonlyArray<Readonly<MarketBar>>
  /** The newest bar, in the snapshot's mode, when the viewport has scrolled away from it (it is then not the last of `bars`). */
  readonly latestBar?: Readonly<MarketBar>
  /** The times of the newest few bars (oldest first), present while the viewport reaches past the newest bar, so the empty future can be named. */
  readonly tailTimes?: ReadonlyArray<number>
  /** Indicators always use raw prices, including in Heikin Ashi display mode. */
  readonly ma20: ReadonlyArray<number | null>
  readonly ema21: ReadonlyArray<number | null>
}

/**
 * A cached external-store snapshot for renderer-owned views, with no React or DOM.
 * Create with the host chart lifetime, and dispose alongside the loader on unmount.
 * Gestures call pan/zoom; the host still owns event handling and pixel conversion.
 */
export class RealtimeView {
  private _viewport: Viewport
  private _length: number
  private _following = true
  private _count: number
  private _mode: CandleMode
  private _snapshot: RealtimeViewSnapshot
  private _disposed = false
  private readonly _unsubscribe: () => void
  private readonly _listeners = new Set<() => void>()
  private readonly _continuous: boolean
  private _limits: Readonly<Required<ViewportLimits>>
  private _openingCount: number
  private readonly _historyLimit: number
  private readonly _prefetchBars: number | undefined
  private readonly _past: NavigationState[] = []
  private readonly _future: NavigationState[] = []
  private _navigationStart: NavigationState | null = null
  /** Where an animated navigation is heading; `_viewport` is where it is now. */
  private _glide: Viewport | null = null
  private _glideIsNavigation = false
  private _navigations = 0
  /** Let programmatic navigation (latest bar, a range, a date, a new bar) glide there instead of jumping. Needs `continuous`. Default off. */
  animation = false
  /** Time constant of that glide, milliseconds. */
  glideTau: number = DEFAULT_MOTION.navTau

  constructor (private readonly _series: RealtimeSeries, options: {
    count?: number, mode?: CandleMode, continuous?: boolean, limits?: ViewportLimits, navigationHistory?: number
    /**
     * Ask for older bars while this many bars are still left of the viewport, so the next page arrives before the
     * person reaches the oldest loaded bar. `0` asks only at the very edge. Default: one and a half screens plus 50.
     */
    prefetchBars?: number
  } = {}) {
    const prefetch = options.prefetchBars
    if (prefetch !== undefined && (!Number.isFinite(prefetch) || prefetch < 0)) throw new RangeError('prefetchBars must be zero or a positive number')
    this._prefetchBars = prefetch
    const historyLimit = options.navigationHistory ?? 32
    if (!Number.isSafeInteger(historyLimit) || historyLimit < 0 || historyLimit > 100) throw new RangeError('Navigation history must be an integer from 0 to 100')
    this._historyLimit = historyLimit
    this._continuous = options.continuous === true
    this._limits = Object.freeze(resolveViewportLimits(options.limits))
    this._count = this._validCount(options.count ?? 160)
    this._openingCount = this._count
    this._mode = options.mode ?? 'raw'
    this._length = _series.getDataList().length
    this._viewport = this._default(this._count)
    this._snapshot = this._read()
    this._unsubscribe = _series.subscribe(change => { this._changed(change) })
  }

  /** Stable function and object identity until the visible state changes. */
  readonly getSnapshot = (): RealtimeViewSnapshot => this._snapshot

  readonly subscribe = (listener: () => void): (() => void) => {
    if (this._disposed) return () => {}
    this._listeners.add(listener)
    return () => { this._listeners.delete(listener) }
  }

  getLimits (): Readonly<Required<ViewportLimits>> { return this._limits }

  /**
   * Counts the moves somebody asked for (a pan, a zoom, a jump, each step of the glide that follows one), not the ones
   * that come from data arriving or the plot changing size. A listener compares it to tell the two apart, which is what
   * keeps linked charts from chasing each other.
   */
  get navigations (): number { return this._navigations }

  /** Apply host zoom bounds without discarding a pinned viewport or its follow state. */
  setLimits (limits: ViewportLimits): void {
    if (this._disposed) return
    const next = resolveViewportLimits(limits)
    if (next.minBars === this._limits.minBars && next.maxBars === this._limits.maxBars && next.rightPaddingBars === this._limits.rightPaddingBars && next.overscrollBars === this._limits.overscrollBars) return
    this._limits = Object.freeze(next)
    this._count = this._validCount(this._count)
    this._viewport = this._following ? this._default(this._count) : this._clamp(this._viewport)
    if (this._navigationStart !== null) this._navigationStart = this._navigationState()
    this._publish()
  }

  setViewport (viewport: Viewport): void {
    this._glide = null
    if (this._disposed || this._length === 0 || !Number.isFinite(viewport.i0) || !Number.isFinite(viewport.i1)) return
    const next = this._clamp(viewport)
    if (!this._following && next.i0 === this._viewport.i0 && next.i1 === this._viewport.i1) return
    const before = this._navigationStart === null ? this._navigationState() : null
    this._following = false
    this._viewport = next
    this._count = viewportSpan(next)
    if (before !== null) this._recordNavigation(before)
    this._navigations++
    this._publish()
    this.prefetchHistory()
  }

  pan (bars: number): void {
    if (!Number.isFinite(bars) || bars === 0) return
    this.setViewport(this._continuous ? { i0: this._viewport.i0 + bars, i1: this._viewport.i1 + bars } : panViewport(this._viewport, this._length, bars, this._limits))
  }

  zoom (factor: number, anchor = 0.5): void {
    if (!Number.isFinite(factor) || factor <= 0 || !Number.isFinite(anchor)) return
    this.setViewport((this._continuous ? zoomContinuousViewport : zoomViewport)(this._viewport, this._length, factor, anchor, this._limits))
  }

  /**
   * The plot became `ratio` times as wide: keep the candle width and the right edge, so a wider plot shows more bars and a
   * narrower one fewer (the way a terminal behaves when a side panel opens). It is a layout change, not a navigation step: it
   * leaves the undo history alone. A view that follows the latest bar keeps following.
   */
  resize (ratio: number): void {
    this._glide = null
    if (this._disposed || this._length === 0 || !Number.isFinite(ratio) || ratio <= 0 || ratio === 1) return
    const count = this._validCount((viewportSpan(this._viewport) - 1) * ratio + 1)
    if (this._following) {
      this._count = count
      this._viewport = this._default(count)
    } else {
      const i1 = this._viewport.i1
      this._viewport = this._clamp({ i0: i1 - (count - 1), i1 })
      this._count = viewportSpan(this._viewport)
    }
    this._publish()
    this.prefetchHistory()
  }

  followLatest (count = this._count): void {
    if (this._disposed) return
    const size = this._validCount(count)
    const next = this._default(size)
    if (this._following && this._glide === null && size === this._count && next.i0 === this._viewport.i0 && next.i1 === this._viewport.i1) return
    const before = this._navigationStart === null ? this._navigationState() : null
    const from = this._viewport
    this._glide = null
    this._count = size
    this._following = true
    this._viewport = next
    if (before !== null) this._recordNavigation(before)
    this._startGlide(from, true)
    this._navigations++
    this._publish()
  }

  /** True while an animated navigation is still moving. Call `stepGlide` each frame until it is false. */
  get gliding (): boolean { return this._glide !== null }

  /**
   * Advance an animated navigation by `dt` milliseconds. Position and zoom close the gap together, the span along a log
   * scale, so a jump from a close view to a far one reads as one movement. Returns whether the view changed.
   */
  stepGlide (dt: number): boolean {
    const goal = this._glide
    if (this._disposed || goal === null) return false
    const share = approachShare(dt, this.glideTau)
    const span = viewportSpan(this._viewport), goalSpan = viewportSpan(goal)
    const nextSpan = span * Math.exp(Math.log(goalSpan / span) * share)
    const i1 = this._viewport.i1 + (goal.i1 - this._viewport.i1) * share
    const next = { i0: i1 - (nextSpan - 1), i1 }
    const done = Math.abs(goal.i1 - i1) < 0.02 && Math.abs(Math.log(goalSpan / nextSpan)) < 0.002
    if (done) { this._glide = null; this._viewport = goal } else this._viewport = this._clamp(next)
    if (this._glideIsNavigation) this._navigations++
    this._publish()
    return true
  }

  /** Stop an animated navigation where it is. */
  cancelGlide (): void { this._glide = null }

  /** Finish an animated navigation at once. */
  finishGlide (): void {
    const goal = this._glide
    if (this._disposed || goal === null) return
    this._glide = null
    this._viewport = goal
    if (this._glideIsNavigation) this._navigations++
    this._publish()
  }

  /**
   * Turn the move that was just made (the viewport is already at its goal) into a glide from `from`. The goal state,
   * follow flag and count are already final, so a host reading them mid-glide sees where the view is going.
   */
  private _startGlide (from: Viewport, navigation: boolean): void {
    this._glideIsNavigation = navigation
    if (!this.animation || !this._continuous || this._length === 0) return
    const goal = this._viewport
    if (Math.abs(goal.i0 - from.i0) < 1e-6 && Math.abs(goal.i1 - from.i1) < 1e-6) return
    this._glide = { ...goal }
    this._viewport = this._clamp(from)
  }

  /**
   * Choose the opening density once the width is known (a host that gave no `count`). A view still following the newest
   * candle takes it at once, with no glide and no history entry; a view the reader has already moved only has its reset target changed.
   */
  setOpeningCount (count: number): void {
    if (this._disposed) return
    const size = this._validCount(count)
    this._openingCount = size
    if (!this._following || this._glide !== null) return
    this._count = size
    this._viewport = this._default(size)
    this._publish()
  }

  /** Return to the host's opening density and follow the newest real candle. */
  resetViewport (): void { this.followLatest(this._openingCount) }

  /** Coalesce one drag/wheel/axis gesture into a single bounded history entry. */
  beginNavigation (): void {
    if (!this._disposed && this._navigationStart === null) this._navigationStart = this._navigationState()
  }

  endNavigation (): void {
    const before = this._navigationStart
    this._navigationStart = null
    if (!this._disposed && before !== null && this._recordNavigation(before)) this._publish(false, true)
  }

  getNavigationHistory (): Readonly<{ canUndo: boolean, canRedo: boolean, limit: number }> {
    return { canUndo: this._past.length > 0, canRedo: this._future.length > 0, limit: this._historyLimit }
  }

  clearNavigationHistory (): void {
    if (this._disposed) return
    const changed = this._past.length > 0 || this._future.length > 0
    this._past.length = 0; this._future.length = 0; this._navigationStart = null
    if (changed) this._publish(false, true)
  }

  undoNavigation (): boolean {
    if (this._disposed) return false
    this.endNavigation()
    const state = this._past.pop()
    if (state === undefined) return false
    this._future.push(this._navigationState())
    this._restoreNavigation(state)
    return true
  }

  redoNavigation (): boolean {
    if (this._disposed) return false
    this.endNavigation()
    const state = this._future.pop()
    if (state === undefined) return false
    this._past.push(this._navigationState())
    this._restoreNavigation(state)
    return true
  }

  setMode (mode: CandleMode): void {
    if (this._disposed || mode === this._mode) return
    this._mode = mode
    this._publish()
  }

  /** Jump to the nearest loaded candle. Does not fetch history outside the loaded range. */
  seek (timestamp: number, anchor = 0.5): boolean {
    if (this._disposed || !Number.isFinite(anchor)) return false
    const index = nearestBarIndex(this._series.getDataList(), timestamp)
    if (index === null) return false
    const span = viewportSpan(this._viewport)
    const offset = Math.max(0, Math.min(1, anchor)) * (span - 1)
    const start = index - (this._continuous ? offset : Math.round(offset))
    const from = this._viewport
    this.setViewport({ i0: start, i1: start + span - 1 })
    this._startGlide(from, true)
    if (this._glide !== null) this._publish()
    return true
  }

  requestMore (): void { if (!this._disposed) this._series.requestMore() }

  /** Ask for the next older page when the viewport is within the prefetch distance of the oldest loaded bar. */
  prefetchHistory (): void {
    if (this._disposed || !this._series.hasMore) return
    const ahead = this._prefetchBars ?? Math.ceil(viewportSpan(this._viewport) * 1.5) + 50
    if (this._viewport.i0 <= ahead) this._series.requestMore()
  }

  dispose (): void {
    if (this._disposed) return
    this._disposed = true
    this._unsubscribe()
    this._listeners.clear()
    this._past.length = 0; this._future.length = 0; this._navigationStart = null
  }

  private _navigationState (): NavigationState {
    return { viewport: { ...this._viewport }, count: this._count, following: this._following }
  }

  private _recordNavigation (before: NavigationState): boolean {
    if (this._historyLimit === 0 || (before.following === this._following && (this._following
      ? before.count === this._count
      : before.viewport.i0 === this._viewport.i0 && before.viewport.i1 === this._viewport.i1))) return false
    this._past.push(before)
    if (this._past.length > this._historyLimit) this._past.shift()
    this._future.length = 0
    return true
  }

  private _restoreNavigation (state: NavigationState): void {
    this._glide = null
    this._following = state.following
    this._count = this._validCount(state.count)
    this._viewport = this._following ? this._default(this._count) : this._clamp(state.viewport)
    if (!this._following) this._count = viewportSpan(this._viewport)
    this._navigations++
    this._publish()
  }

  private _validCount (count: number): number {
    if (!Number.isFinite(count) || count < 1) throw new RangeError('View count must be a positive finite number')
    return Math.max(this._limits.minBars, Math.min(this._limits.maxBars, this._continuous ? count : Math.floor(count)))
  }

  private _clamp (viewport: Viewport): Viewport {
    return (this._continuous ? clampContinuousViewport : clampViewport)(viewport, this._length, this._limits)
  }

  private _default (count: number): Viewport {
    const extent = Math.min(Number.MAX_SAFE_INTEGER, this._length + this._limits.rightPaddingBars)
    return this._continuous ? this._clamp({ i0: Math.max(0, extent - count), i1: Math.max(0, extent - 1) }) : defaultViewport(this._length, count, this._limits)
  }

  private _changed (change: RealtimeSeriesChange): void {
    const oldLength = this._length
    this._length = change.length
    if (change.kind === 'reset' || change.kind === 'truncate') {
      this._past.length = 0; this._future.length = 0; this._navigationStart = null
      if (change.kind === 'reset') this._following = true
    } else if (change.kind === 'prepend') {
      const added = this._length - oldLength
      for (const state of [...this._past, ...this._future, ...(this._navigationStart === null ? [] : [this._navigationStart])]) {
        state.viewport = { i0: state.viewport.i0 + added, i1: state.viewport.i1 + added }
      }
    }
    const shown = this._viewport, gliding = this._glide
    this._glide = null
    if (this._following) {
      this._viewport = this._default(this._count)
    } else if (change.kind === 'prepend') {
      const added = this._length - oldLength
      this._viewport = this._clamp({ i0: this._viewport.i0 + added, i1: this._viewport.i1 + added })
      // A page can leave the person still near the new edge (a fast fling, or a short page): keep filling ahead. Later,
      // so the loader has finished handling this answer.
      void Promise.resolve().then(() => { this.prefetchHistory() })
    } else if (this._continuous && change.kind === 'tail' && this._length > oldLength && this._viewport.i1 >= oldLength - 1) {
      // The latest candle is on screen: stay with it as it advances, the way a terminal does (it keeps its offset from the
      // right edge instead of letting a new bar push the view one candle further from the latest).
      const added = this._length - oldLength
      this._viewport = this._clamp({ i0: this._viewport.i0 + added, i1: this._viewport.i1 + added })
    } else {
      this._viewport = this._clamp(this._viewport)
    }
    // A new bar slides in: the view eases to where it now belongs instead of jumping a bar.
    if (gliding !== null && this._length === oldLength && change.kind !== 'reset' && change.kind !== 'truncate' && change.kind !== 'prepend') {
      // A live tick or a page of availability news must not cut a glide short.
      this._glide = gliding; this._viewport = shown
    } else if (change.kind === 'tail' && this._length > oldLength && oldLength > 0) this._startGlide(shown, false)
    // An offscreen replacement cannot affect earlier candles or indicator values.
    // Appends still notify because the range rail and total length changed.
    const lastSample = this._continuous ? Math.ceil(this._viewport.i1) : this._viewport.i1
    if (change.kind === 'tail' && oldLength === this._length && change.from > lastSample &&
        this._snapshot.hasMore === this._series.hasMore) return
    const visibleUnchanged = (change.kind === 'availability' ||
      (change.kind === 'tail' && change.from > lastSample)) &&
      this._snapshot.viewport.i0 === this._viewport.i0 && this._snapshot.viewport.i1 === this._viewport.i1
    this._publish(visibleUnchanged, change.kind === 'availability' || (change.kind === 'tail' && oldLength === this._length && change.from === oldLength - 1))
  }

  private _read (previousViewport?: Readonly<Viewport>): RealtimeViewSnapshot {
    const from = this._continuous ? Math.floor(this._viewport.i0) : this._viewport.i0
    const to = Math.min(this._length - 1, this._continuous ? Math.ceil(this._viewport.i1) : this._viewport.i1)
    const previous = this._snapshot
    // Subpixel movement within the same sampled candles changes projection only.
    // Keep immutable data arrays until the series, mode or integral range changes.
    const reuse = this._continuous && previous !== undefined && previous.version === this._series.version &&
      previous.mode === this._mode && previous.dataStart === from && Math.min(previous.length - 1, Math.ceil(previous.viewport.i1)) === to
    const data = reuse ? previous : this._series.snapshot(from, to + 1, this._mode)
    const latestBar = reuse ? previous.latestBar : to >= this._length - 1 || this._length === 0 ? undefined : this._series.snapshot(this._length - 1, this._length, this._mode).bars[0]
    const futureShown = this._continuous && this._length >= 2 && this._viewport.i1 > this._length - 1
    const tailTimes = !futureShown ? undefined
      : reuse && previous.tailTimes !== undefined ? previous.tailTimes
        : Object.freeze(this._series.snapshot(Math.max(0, this._length - 9), this._length, this._mode).bars.map(bar => bar.timestamp))
    return Object.freeze({
      ...data,
      ...(latestBar === undefined ? {} : { latestBar: Object.freeze({ ...latestBar }) }),
      ...(tailTimes === undefined ? {} : { tailTimes }),
      ...(this._continuous ? { dataStart: from } : {}),
      bars: reuse ? previous.bars : Object.freeze(data.bars.map(bar => Object.freeze(bar))),
      ma20: Object.freeze(data.ma20),
      ema21: Object.freeze(data.ema21),
      viewport: previousViewport !== undefined && previousViewport.i0 === this._viewport.i0 && previousViewport.i1 === this._viewport.i1
        ? previousViewport : Object.freeze({ ...this._viewport }),
      length: this._length,
      hasMore: this._series.hasMore,
      following: this._following,
      mode: this._mode
    })
  }

  private _publish (visibleUnchanged = false, stableViewport = false): void {
    this._snapshot = visibleUnchanged
      ? Object.freeze({ ...this._snapshot, version: this._series.version, length: this._length, hasMore: this._series.hasMore })
      : this._read(stableViewport && this._continuous ? this._snapshot.viewport : undefined)
    for (const listener of [...this._listeners]) listener()
  }
}
