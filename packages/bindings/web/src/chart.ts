import { attachChartSpeech, barReadoutText, chartSummaryText, defaultBar, defaultSummary, priceDigits, type ChartDescriptions } from './a11y'
import { RealtimeSeries, RealtimeView, derivePrecision, axisStrip, indicatorShortName, normalizeBars, normalizeBar, ENGINE_CHART_TYPES, buildEngineFrame, validateEngineLayout, type ScaleEnvelopes, type MotionOptions, resolveMotion, type EngineRenderFrame, type PriceAxisOptions, resolvePriceAxis, TickFader, prefersReducedMotion, validatePriceScale, EngineIndicators, DrawingStore, DRAWING_TYPES, projectDrawing, viewportLimitsForWidth, openingBarsForWidth, financialGeometry, type CandleMode, type MarketBar, type ChartDataPort, type EngineRenderOptions, type EngineFrame, type EngineLayout, type EngineInspection, type EngineIndicatorSpec, type IndicatorDefinition, type Drawing, type DrawingType, type DrawingGeometry, type DrawingBounds, type PriceScale } from '@supersolutions/super-chart-core'
import { paintEngineFrame, paintEngineCursor, paintEngineLegend, paintEngineLastCaption, engineLegendRowBoxes } from './canvasRenderer'
import { attachEngineGestures } from './gestures'
import { measureBetween, measureLines, paintMeasure, nearestBarTime, type MeasurePoint } from './measure'
import { attachDrawingInteraction, type ToolEnd } from './drawingInteraction'
import { resolveHoldDraw, type DrawByHoldingOptions, type HoldDrawEvent, type ResolvedHoldDraw } from './holdDraw'
import { paintDrawings } from './drawingRenderer'
import type { EngineLayer } from './layer'
import { attachPaneInteraction } from './paneInteraction'
import { attachZoomBox, type ZoomBox } from './zoomBox'
import { DrawingImageRenderer } from './drawingMedia'
import { snapToBar } from './magnet'
import { attachPoweredBy, type PoweredByBadge } from './badge'
import { indexAtTime, timeAtIndex } from './timeIndex'
import { paneFigure } from './legend'

export type CursorMode = 'cross' | 'dot' | 'arrow'
/** A click or tap on the price plot: the time and price under it, and where it landed. */
export interface PlotClickEvent {
  readonly timestamp: number
  readonly price: number
  /** CSS pixels from the chart host's top-left, as `EngineAnnotations.hitTest` takes them. */
  readonly x: number
  readonly y: number
  readonly clientX: number
  readonly clientY: number
  readonly pointerType: 'mouse' | 'touch' | 'pen'
}
const CURSOR_MODES: readonly CursorMode[] = ['cross', 'dot', 'arrow']
// The cursor rules live in a style element inside the chart root so they apply wherever the chart is mounted. Inline cursors
// set by the pane and drawing handlers (resize arrows, grab) are more specific and still win; `!important` ones are the modes
// that override them: panning and the zoom box.
const CURSOR_CSS = '[data-sc-cursor=cross]{cursor:crosshair}[data-sc-cursor=dot]{cursor:url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'17\' height=\'17\'%3E%3Ccircle cx=\'8.5\' cy=\'8.5\' r=\'2.5\' fill=\'white\' stroke=\'black\' stroke-width=\'1\'/%3E%3C/svg%3E") 8 8,crosshair}[data-sc-panning],[data-sc-panning] *{cursor:grabbing!important}[data-sc-zoom],[data-sc-zoom] *{cursor:zoom-in!important}'

export interface EngineChartOptions {
  count?: number
  /** Ask for older history while this many bars are left of the view (default about 1.5 screens); 0 asks only at the edge. */
  prefetchBars?: number
  /** Visible candle bounds for wheel, pinch, keyboard and programmatic navigation. */
  viewport?: { minBars?: number, maxBars?: number, rightPaddingBars?: number, overscrollBars?: number, minCandleSpacing?: number, maxCandleSpacing?: number }
  /** Optional quality budget per Canvas layer; default uses the device pixel ratio. */
  resolution?: { maxPixelRatio?: number, maxCanvasPixels?: number }
  mode?: CandleMode
  layout?: EngineLayout
  render?: EngineRenderOptions
  indicators?: readonly EngineIndicatorSpec[]
  /** Let a flicked drag keep gliding. On for touch and pen; a mouse drag stops where it is released unless `mouseInertia` is set. */
  inertia?: boolean
  /** Also glide after a mouse drag (default false: desk charts stop where the pointer lets go). */
  mouseInertia?: boolean
  /**
   * Animate what moves: the automatic price range sliding to fit, a jump to the latest bar, a range, a date, and a new bar
   * sliding in. Default true; always off when the system asks for reduced motion. Wheel zoom and touch glide have their own switch (`inertia`).
   */
  animation?: boolean
  /** Time constants of those animations (see `MotionOptions`). */
  motion?: MotionOptions
  /**
   * Wheel, trackpad, pinch and drag on a price axis (see `PriceAxisOptions`): zoom gains, the glide toward the range a notch
   * asked for, the coast after a flicked touch drag (off with `inertia: false`) and how far in or out a hand-set range may go.
   */
  priceAxis?: PriceAxisOptions
  /** The pointer over the plot: `cross` (default; the crosshair cursor), `dot` (a small dot) or `arrow`. The crosshair lines follow either way. */
  cursor?: CursorMode
  onInspect?: (inspection: EngineInspection | null) => void
  /** A tool ended: `completed` when a drawing was placed, `cancelled` on Escape. The tool is already disarmed; call `setDrawingTool` to arm it again. */
  onToolComplete?: (reason: ToolEnd) => void
  /** Accessible description of the chart region. Default is the English text; the workspace passes its locale's. */
  ariaLabel?: string
  /**
   * The words the chart uses for its spoken summary (`describe()`, read when the chart gets focus) and for the bar a
   * keyboard user steps onto with Shift+Left/Right. Each hook receives ready-made strings and returns one sentence;
   * leave one out to keep the English default.
   */
  descriptions?: ChartDescriptions
  /**
   * Hold a pointer still for about a third of a second, then draw: the stroke becomes the line, rectangle, ellipse,
   * circle or triangle it resembles (Tab tries the next best, Escape takes it back) and a scribble erases the person's
   * own drawings. A pointer that moves first still pans. Off by default; enable it on editable charts only.
   */
  drawByHolding?: boolean | DrawByHoldingOptions
  /** Progress of a hold-to-draw stroke, for a status line or guide. */
  onHoldDraw?: (event: HoldDrawEvent) => void
}

export interface EngineConfiguration {
  render: EngineRenderOptions
  layout: EngineLayout
  indicators: readonly EngineIndicatorSpec[]
  drawingsJson: string
  mode: CandleMode
}

/** Axis labels of an indicator pane: the figure's own `format` (a unit, a sign), else plain numbers; `precision` rounds values, not ticks. */
function indicatorTickLabel (frame: EngineRenderFrame): (value: number) => string {
  const format = paneFigure(frame)?.format
  return value => format === undefined ? String(Number(value.toPrecision(6))) : String(format(value))
}

function copyLayout (layout: EngineLayout): EngineLayout {
  return {
    ...layout,
    ...(layout.priceScale === undefined ? {} : {
      priceScale: {
        ...layout.priceScale,
        ...(layout.priceScale.range === undefined ? {} : { range: [...layout.priceScale.range] as [number, number] })
      }
    }),
    ...(layout.paneWeights === undefined ? {} : { paneWeights: { ...layout.paneWeights } }),
    ...(layout.paneScales === undefined ? {} : { paneScales: Object.fromEntries(Object.entries(layout.paneScales).map(([id, scale]) => [id, scale.range === undefined ? {} : { range: [scale.range[0], scale.range[1]] as [number, number] }])) })
  }
}

/** Owned Canvas renderer. The migration guide lists intentionally retired Pro APIs. */
export class EngineChart {
  private readonly series = new RealtimeSeries({ referenceIndicators: false })
  /** Loader boundary. Data reads return copies and are not used by the render hot path. */
  readonly dataPort: ChartDataPort = Object.freeze({
    applyNewData: (bars: MarketBar[], more?: boolean) => { this.setData(bars, more) },
    applyNormalizedData: (bars: MarketBar[], more?: boolean) => { this.assertLive(); this.validateBars(bars, this.layout, bars[0]?.close, true); this.series.applyNewData(bars, more) },
    truncateData: (length: number, expectedLength: number, expectedLastTimestamp: number) => { this.assertLive(); return this.series.truncateData(length, expectedLength, expectedLastTimestamp) },
    applyMoreData: (bars: MarketBar[], more?: boolean) => { this.prependData(bars, more) },
    updateData: (bar: MarketBar) => { this.update(bar) },
    updateDataBatch: (bars: MarketBar[], more?: boolean) => { this.updateBatch(bars, more) },
    getDataList: () => this.getBars(),
    getLastTimestamp: () => { this.assertLive(); return this.series.getLastTimestamp() },
    loadMore: (callback: (timestamp: number | null) => void) => { this.assertLive(); this.series.loadMore(callback) }
  })

  readonly view: RealtimeView
  readonly drawings = new DrawingStore()
  private readonly indicators = new EngineIndicators()
  private readonly doc: Document
  private readonly win: Window & typeof globalThis
  private readonly root: HTMLDivElement
  private readonly canvas: HTMLCanvasElement
  private readonly cursorCanvas: HTMLCanvasElement
  private readonly drawingCanvas: HTMLCanvasElement
  private readonly drawingContext: CanvasRenderingContext2D
  private readonly drawingImages: DrawingImageRenderer
  private readonly context: CanvasRenderingContext2D
  private readonly cursorContext: CanvasRenderingContext2D
  private readonly resizeObserver: ResizeObserver
  private readonly abort: AbortController
  private readonly unsubscribers: Array<() => void> = []
  private readonly stopGestures: ReturnType<typeof attachEngineGestures>
  private readonly drawingInput: ReturnType<typeof attachDrawingInteraction>
  private readonly badge: PoweredByBadge
  private drawingMagnet = false
  /** Control (Command on a Mac) is down: it flips the magnet for as long as it is held. */
  private modifierHeld = false
  private activeTool: DrawingType | null = null
  private cursorMode: CursorMode = 'cross'
  private zoomBox: ZoomBox | null = null
  private readonly zoomBoxListeners = new Set<(armed: boolean) => void>()
  private holdDraw: ResolvedHoldDraw | null
  private holdListener: ((event: HoldDrawEvent) => void) | undefined
  private readonly onInspect?: EngineChartOptions['onInspect']
  private readonly inputs = new Map<number, (time: number) => void>()
  private readonly layers = new Set<EngineLayer>()
  private readonly indicatorListeners = new Set<() => void>()
  private readonly layoutListeners = new Set<() => void>()
  private readonly frameListeners = new Set<() => void>()
  private readonly clickListeners = new Set<(event: PlotClickEvent) => void>()
  /** The layer prices the current frame was built with, to tell when `requestPaint` has to rebuild it. */
  private extentKey = ''
  private readonly crosshairListeners = new Set<(timestamp: number | null) => void>()
  private lastTold: number | null = null
  private readonly rangeListeners = new Set<(range: { from: number, to: number }) => void>()
  private navigationsSeen = 0
  /** True while `setVisibleTimeRange` moves the view, which is not told to `onVisibleTimeRange`. */
  private mirroringRange = false
  /** A crosshair put there by the host (`setSyncedCrosshair`), shown only while the pointer is not on this chart. */
  private syncedTime: number | null = null
  private indicatorNoticeQueued = false
  private layoutNoticeQueued = false
  private inputId = 0
  private draining = false
  private preview: Drawing | null = null
  private frame: EngineFrame | null = null
  private frameId = 0
  /** What each automatic price scale settled on, kept between frames so the axis holds still (see core `holdEnvelope`). */
  private scaleHeld: ScaleEnvelopes = new Map()
  /** The host gave no `count`: the opening bar count follows the plot width. */
  private readonly openingCountFromWidth: boolean
  /** What the automatic price scales drew last frame, so the next one can ease from it. */
  private scaleShown: ScaleEnvelopes = new Map()
  private readonly motion: Readonly<Required<MotionOptions>>
  private readonly animationWanted: boolean
  private lastTick = 0
  private animating = false
  private frameDt = 1000 / 60
  private priceMoving = false
  /** Per pane: price labels and grid lines that fade when a zoom changes the tick density. */
  private readonly tickFaders = new Map<string, TickFader>()
  private ticksFading = false
  private readonly speech: ReturnType<typeof attachChartSpeech>
  private readonly descriptions: ChartDescriptions
  private descriptionTimer: ReturnType<typeof setTimeout> | null = null
  /** The bar a keyboard user stepped onto (Shift+Left/Right); the crosshair follows it until the pointer takes over. */
  private keyboardBar: number | null = null
  private keyboardMoving = false
  private cursorX: number | null = null
  /** The quick measure (Shift and drag): both ends as bar time and price, so it stays on the same bars when the view moves. */
  private measure: { from: MeasurePoint, to: MeasurePoint } | null = null
  private measuringNow = false
  private cursorY: number | null = null
  private width = 0
  private height = 0
  private ratio = 0
  private geometryDirty = true
  private paintDirty = true
  private drawingDirty = true
  private cursorDirty = true
  private lastCaption = ''
  private lockedSpan: number | null = null
  private resizing = false
  /** The price range a drag on the plot set (not one the host or the price axis set), and the view it was last checked against; see `releaseStrayRange`. */
  private panRange: readonly [number, number] | null = null
  private panViewKey = ''
  private pricePan: { scale: { value: (y: number) => number }, top: number, bottom: number } | null = null
  private disposed = false
  private readonly invalidateDrawings = (): void => { if (!this.disposed) { this.drawingDirty = true; this.schedule() } }
  private readonly viewportOptions: NonNullable<EngineChartOptions['viewport']>
  private readonly resolution: NonNullable<EngineChartOptions['resolution']>
  private densityWidth = -1
  private layout: EngineLayout
  private renderOptions: EngineRenderOptions
  private dprQuery: MediaQueryList | null = null
  private readonly counters = { frames: 0, geometryBuilds: 0, plotPaints: 0, drawingPaints: 0, cursorPaints: 0, lastFrameMs: 0, firstDataFrameMs: 0, maxFrameMs: 0 }

  constructor (host: HTMLElement, options: EngineChartOptions = {}) {
    this.doc = host.ownerDocument
    if (this.doc.defaultView === null) throw new Error('Chart host needs an active document')
    this.win = this.doc.defaultView as Window & typeof globalThis
    this.drawingImages = new DrawingImageRenderer(async blob => await this.win.createImageBitmap(blob))
    this.abort = new this.win.AbortController()
    this.motion = resolveMotion(options.motion)
    this.animationWanted = options.animation !== false
    this.layout = copyLayout(options.layout ?? {})
    validateEngineLayout(this.layout)
    validatePriceScale(this.layout.priceScale ?? {})
    // Zoom reaches about five bars across the plot (150px a candle) and several thousand bars out; the plot may be scrolled until only
    // the latest candle is left on screen.
    this.viewportOptions = { minBars: 5, maxBars: 5000, rightPaddingBars: 12, overscrollBars: 10000, minCandleSpacing: 0.25, maxCandleSpacing: 150, ...options.viewport }
    viewportLimitsForWidth(0, this.viewportOptions)
    this.resolution = { ...options.resolution }
    if (this.resolution.maxPixelRatio !== undefined && (!Number.isFinite(this.resolution.maxPixelRatio) || this.resolution.maxPixelRatio <= 0)) throw new RangeError('Pixel ratio cap must be positive and finite')
    if (this.resolution.maxCanvasPixels !== undefined && (!Number.isSafeInteger(this.resolution.maxCanvasPixels) || this.resolution.maxCanvasPixels < 1)) throw new RangeError('Canvas pixel budget must be a positive safe integer')
    this.renderOptions = { ...options.render }
    this.validateRender(this.renderOptions)
    for (const spec of options.indicators ?? [{ name: 'MA', params: [20] }, { name: 'EMA', params: [21] }]) this.indicators.add(spec)
    this.openingCountFromWidth = options.count === undefined
    this.view = new RealtimeView(this.series, { count: options.count, mode: options.mode, continuous: true, limits: this.viewportOptions, prefetchBars: options.prefetchBars })
    this.view.animation = this.animates(); this.view.glideTau = this.motion.navTau
    this.onInspect = options.onInspect
    this.root = this.doc.createElement('div')
    this.root.style.cssText = 'position:relative;width:100%;height:100%;min-height:0;overflow:hidden;touch-action:none;'
    this.root.tabIndex = 0
    const cursorStyle = this.doc.createElement('style'); cursorStyle.textContent = CURSOR_CSS; this.root.append(cursorStyle)
    if (options.cursor !== undefined && !CURSOR_MODES.includes(options.cursor)) throw new RangeError(`Unknown cursor mode ${JSON.stringify(options.cursor)}`)
    this.cursorMode = options.cursor ?? 'cross'; this.root.dataset.scCursor = this.cursorMode
    this.root.setAttribute('role', 'group')
    this.root.setAttribute('aria-label', options.ariaLabel ?? 'Chart. Drag to pan, pinch or wheel to zoom; Home follows the latest candle; Control with up or down arrow zooms. Shift with left or right arrow reads one bar at a time.')
    this.canvas = this.doc.createElement('canvas')
    this.drawingCanvas = this.doc.createElement('canvas')
    this.drawingCanvas.width = this.drawingCanvas.height = 1
    this.cursorCanvas = this.doc.createElement('canvas')
    for (const canvas of [this.canvas, this.drawingCanvas, this.cursorCanvas]) {
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;'
      canvas.setAttribute('aria-hidden', 'true')
      this.root.append(canvas)
    }
    const context = this.canvas.getContext('2d'), drawingContext = this.drawingCanvas.getContext('2d'), cursorContext = this.cursorCanvas.getContext('2d')
    if (context === null || drawingContext === null || cursorContext === null) { this.view.dispose(); throw new Error('Canvas 2D is unavailable') }
    this.context = context; this.drawingContext = drawingContext; this.cursorContext = cursorContext
    this.badge = attachPoweredBy(this.root, this.renderOptions.theme)
    this.descriptions = options.descriptions ?? {}
    this.speech = attachChartSpeech(this.root)
    this.root.addEventListener('keydown', event => { this.keyboardInspect(event) }, { signal: this.abort.signal })
    host.append(this.root)
    this.unsubscribers.push(this.series.subscribe(change => {
      this.indicators.invalidate(change)
      if (change.kind !== 'availability') {
        if (this.indicators.hasCustom() || this.layers.size > 0) this.geometryDirty = true
        if (this.drawings.getSnapshot().drawings.length > 0) this.drawingDirty = true
        if (this.geometryDirty || this.drawingDirty) this.schedule()
      }
    }))
    this.unsubscribers.push(this.view.subscribe(() => {
      const snapshot = this.view.getSnapshot(), previous = this.frame?.snapshot
      this.keepBarRatio(snapshot.viewport.i1 - snapshot.viewport.i0)
      this.tellVisibleRange()
      // Offscreen appends can change total length without changing visible pixels.
      if (previous === undefined || snapshot.viewport !== previous.viewport || snapshot.bars !== previous.bars || snapshot.ma20 !== previous.ma20 || snapshot.ema21 !== previous.ema21) {
        this.geometryDirty = true
      }
      this.cursorDirty = true
      this.schedule()
    }))
    this.unsubscribers.push(this.drawings.subscribe(() => { this.retainDrawingImages(); this.drawingDirty = true; this.schedule() }))
    this.holdDraw = resolveHoldDraw(options.drawByHolding); this.holdListener = options.onHoldDraw
    const frameScheduler = {
      request: (callback: (time: number) => void): number => { const id = ++this.inputId; this.inputs.set(id, callback); this.schedule(); return id },
      cancel: (id: number): void => { this.inputs.delete(id) }
    }
    const priceAxis = resolvePriceAxis(options.inertia === false ? { ...options.priceAxis, coastTau: 0 } : options.priceAxis)
    this.unsubscribers.push(attachPaneInteraction(this.root, () => this.frame, () => this.layout, options => this.setLayout(options), () => this.stopGestures.cancelInput(), this.view, frameScheduler,
      { priceAxis, animate: () => !prefersReducedMotion(this.win) }))
    this.zoomBox = attachZoomBox(this.root, () => this.frame, () => this.layout, options => this.setLayout(options), () => this.stopGestures.cancelInput(), this.view, armed => {
      if (armed) { this.root.dataset.scZoom = '' } else delete this.root.dataset.scZoom
      for (const listener of [...this.zoomBoxListeners]) { try { listener(armed) } catch (error) { this.win.console.warn('Zoom box listener failed', error) } }
    })
    const zoomBox = this.zoomBox
    this.unsubscribers.push(() => { zoomBox.dispose() })
    // Registered before the drawing input so it sees every press and move first; it never stops them.
    const syncModifier = (held: boolean): void => {
      if (this.modifierHeld === held) return
      this.modifierHeld = held
      if (this.activeTool !== null && this.cursorX !== null) { this.cursorDirty = true; this.schedule() }
    }
    for (const type of ['pointermove', 'pointerdown']) {
      this.root.addEventListener(type, event => { const e = event as PointerEvent; syncModifier(e.ctrlKey || e.metaKey) }, { capture: true, passive: true, signal: this.abort.signal })
    }
    for (const type of ['keydown', 'keyup']) {
      this.doc.addEventListener(type, event => { const e = event as KeyboardEvent; syncModifier(e.ctrlKey || e.metaKey) }, { capture: true, passive: true, signal: this.abort.signal })
    }
    this.win.addEventListener('blur', () => { syncModifier(false) }, { signal: this.abort.signal })
    this.drawingInput = attachDrawingInteraction(this.root, this.drawings, () => this.frame, preview => {
      this.preview = preview; this.drawingDirty = true; this.schedule()
    }, options.onToolComplete, () => this.stopGestures.cancelInput(), this.drawingImages, {
      options: () => this.holdDraw,
      onEvent: event => { try { this.holdListener?.(event) } catch (error) { this.win.console.warn('Hold-to-draw listener failed', error) } }
    }, {
      magnet: () => this.magnetActive(),
      // A drawing in progress takes the pointer from the gestures, but the crosshair keeps following it.
      pointer: (x, y) => { this.moveCursor(x, y) }
    })
    this.stopGestures = attachEngineGestures(this.root, this.view, () => this.frame?.model.geometry ?? null, (x, y) => { this.moveCursor(x, y ?? null) }, {
      inertia: options.inertia !== false,
      mouseInertia: options.mouseInertia === true,
      motion: this.motion,
      verticalPan: {
        begin: (x, y) => this.beginPricePan(x, y),
        move: dy => { this.movePricePan(dy) },
        end: () => { this.pricePan = null }
      },
      measure: {
        begin: (x, y) => this.beginMeasure(x, y),
        move: (x, y) => { this.moveMeasure(x, y) },
        end: () => { this.measuringNow = false },
        dismiss: () => { this.dismissMeasure() }
      },
      tap: (x, y, pointerType) => { this.tellPlotClick(x, y, pointerType) },
      frameScheduler
    })
    this.resizeObserver = new this.win.ResizeObserver(() => this.schedule())
    this.resizeObserver.observe(this.root)
    this.doc.addEventListener('visibilitychange', () => {
      if (this.doc.hidden && this.frameId !== 0) { this.win.cancelAnimationFrame(this.frameId); this.frameId = 0 }
      else this.schedule()
    }, { signal: this.abort.signal })
    this.watchPixelRatio()
    this.schedule()
  }

  /** Animation is on unless the host turned it off or the system asks for less movement; read when each frame is built, so a change in the setting applies at once. */
  private animates (): boolean { return this.animationWanted && !prefersReducedMotion(this.win) }

  /** Millisecond OHLC input is normalized once at the data boundary. */
  setData (bars: unknown, more = false): void {
    this.assertLive()
    const normalized = normalizeBars(bars, 1).bars
    this.validateBars(normalized, this.layout, normalized[0]?.close); this.scaleHeld = new Map(); if (!more) this.scaleShown = new Map(); this.series.applyNewData(normalized, more)
  }

  update (bar: unknown): void {
    this.assertLive()
    const normalized = normalizeBar(bar, 1)
    if (normalized === null) throw new TypeError('Invalid OHLC candle')
    this.validateBars([normalized], this.layout, this.updateReference([normalized])); this.series.updateData(normalized)
  }

  prependData (bars: unknown, more = false): void {
    this.assertLive()
    const normalized = normalizeBars(bars, 1).bars, first = this.series.getDataList()[0]
    const base = first === undefined || (normalized[0] !== undefined && normalized[0].timestamp < first.timestamp) ? normalized[0]?.close : first.close
    this.validateBars(normalized, this.layout, base); this.series.applyMoreData(normalized, more)
    // The loader releases a failed older page as "nothing new, more still exists" after its backoff (a successful
    // page that ends history says more=false). Edge-triggered scrolling would leave the chart parked at the left
    // edge until the next gesture, so ask again while the viewport is still there. The loader's own backoff paces it.
    if (more && normalized.length === 0) this.win.queueMicrotask(() => this.retryOlderAtEdge())
  }

  private retryOlderAtEdge (): void {
    if (this.disposed) return
    this.view.prefetchHistory()
  }

  updateBatch (bars: unknown, more?: boolean): void {
    this.assertLive()
    const normalized = normalizeBars(bars, 1).bars
    this.validateBars(normalized, this.layout, this.updateReference(normalized)); this.series.updateDataBatch(normalized, more)
  }

  registerIndicator (definition: IndicatorDefinition): void { this.assertLive(); this.indicators.register(definition); this.notifyIndicators() }
  unregisterIndicator (name: string, expectedCalculate?: IndicatorDefinition['calculate']): boolean {
    this.assertLive()
    const removed = this.indicators.unregister(name, expectedCalculate)
    if (removed) this.notifyIndicators()
    return removed
  }

  addIndicator (spec: EngineIndicatorSpec): string {
    this.assertLive()
    const id = this.indicators.add(spec)
    this.scaleHeld = new Map(); this.geometryDirty = true; this.schedule(); this.notifyIndicators(); return id
  }

  removeIndicator (id: string): boolean {
    this.assertLive()
    const removed = this.indicators.remove(id)
    if (removed) { this.scaleHeld = new Map(); this.geometryDirty = true; this.schedule(); this.notifyIndicators() }
    return removed
  }

  updateIndicator (id: string, changes: Pick<EngineIndicatorSpec, 'params' | 'pane' | 'paneId' | 'visible'>): boolean {
    this.assertLive()
    const updated = this.indicators.update(id, changes)
    if (updated) { this.scaleHeld = new Map(); this.geometryDirty = true; this.schedule(); this.notifyIndicators() }
    return updated
  }

  /**
   * Runs one indicator's calculation again on the next frame. For a custom calculation that reads something besides the
   * bars (another market, a server's signal): call this when that changes. False when there is no such instance.
   */
  invalidateIndicator (id: string): boolean {
    this.assertLive()
    const found = this.indicators.invalidateInstance(id)
    if (found) { this.geometryDirty = true; this.schedule() }
    return found
  }

  listIndicators (): ReturnType<EngineIndicators['list']> { return this.indicators.list() }
  /** The visible indicators' values for the loaded bars, one row per bar (what the chart draws; used by the CSV export). */
  getIndicatorResults (): ReturnType<EngineIndicators['compute']> { this.assertLive(); return this.indicators.compute(this.series.getDataList()) }
  getRegisteredIndicatorNames (): readonly string[] { return this.indicators.registeredNames() }
  validateIndicatorReplacement (specs: readonly EngineIndicatorSpec[]): void { this.indicators.validateReplacement(specs) }
  replaceIndicators (specs: readonly EngineIndicatorSpec[]): void {
    this.assertLive(); this.indicators.replace(specs)
    this.scaleHeld = new Map(); this.geometryDirty = true; this.schedule(); this.notifyIndicators()
  }

  onIndicatorsChanged (listener: () => void): () => void {
    this.assertLive(); this.indicatorListeners.add(listener)
    return () => { this.indicatorListeners.delete(listener) }
  }

  private notifyIndicators (): void {
    if (this.indicatorNoticeQueued || this.disposed) return
    this.indicatorNoticeQueued = true
    this.win.queueMicrotask(() => {
      this.indicatorNoticeQueued = false
      if (this.disposed) return
      for (const listener of [...this.indicatorListeners]) {
        if (!this.indicatorListeners.has(listener)) continue
        try { listener() } catch (error) { this.win.console.warn('Indicator change listener failed', error) }
      }
    })
  }

  /** Turn hold-to-draw on, off or retime it. Takes effect for the next press. */
  setDrawByHolding (value: boolean | DrawByHoldingOptions): void {
    this.assertLive()
    this.holdDraw = resolveHoldDraw(value)
  }

  getDrawByHolding (): ResolvedHoldDraw | null { return this.holdDraw }

  /**
   * Magnet: while on, a point you place or drag (not a whole-drawing move) snaps to the open, high, low or close of a
   * bar within 24 px, so levels and trend lines land on real prices. Off by default. Holding Control (Command on a Mac)
   * flips it for as long as it is held: it snaps with the magnet off, and places freely with the magnet on. While a
   * drawing tool is armed the crosshair shows the point it would snap to; otherwise the crosshair follows the pointer.
   */
  setDrawingMagnet (enabled: boolean): void {
    this.assertLive()
    if (typeof enabled !== 'boolean') throw new TypeError('The drawing magnet must be true or false')
    this.drawingMagnet = enabled
  }

  /** The toggle you set, not the effective state: Control flips the effective one while held. */
  getDrawingMagnet (): boolean { return this.drawingMagnet }

  /** Replace the hold-to-draw progress listener; pass undefined to remove it. */
  setHoldDrawListener (listener: ((event: HoldDrawEvent) => void) | undefined): void {
    this.assertLive()
    this.holdListener = listener
  }

  /** Set the pointer over the plot (see `EngineChartOptions.cursor`). */
  setCursorMode (mode: CursorMode): void {
    this.assertLive()
    if (!CURSOR_MODES.includes(mode)) throw new RangeError(`Unknown cursor mode ${JSON.stringify(mode)}`)
    this.cursorMode = mode; this.root.dataset.scCursor = mode
  }

  getCursorMode (): CursorMode { return this.cursorMode }

  /**
   * Zoom to a rectangle: the next drag on the plot draws a box, and its bars and prices fill the chart (one use; Escape or a
   * click cancels). Arming drops any armed drawing tool. Back (`view.undoNavigation`) returns the time range; the price range
   * returns with `setLayout({ priceScale: { range: undefined } })` or a double-click on the price axis.
   */
  armZoomBox (): void {
    this.assertLive()
    this.setDrawingTool(null); this.dismissMeasure()
    this.zoomBox?.arm()
  }

  disarmZoomBox (): void { this.assertLive(); this.zoomBox?.disarm() }

  isZoomBoxArmed (): boolean { return !this.disposed && this.zoomBox !== null && this.zoomBox.armed }

  /** Called when the zoom box is armed or disarmed (by use, Escape, or `disarmZoomBox`). Returns the unsubscribe function. */
  onZoomBoxChanged (listener: (armed: boolean) => void): () => void {
    this.assertLive(); this.zoomBoxListeners.add(listener)
    return () => { this.zoomBoxListeners.delete(listener) }
  }

  setDrawingTool (tool: DrawingType | null): void {
    this.assertLive()
    this.zoomBox?.disarm()
    // An unknown name would arm a tool that swallows every pointer gesture and draws nothing.
    if (tool !== null && !(DRAWING_TYPES as readonly string[]).includes(tool)) throw new RangeError(`Unknown drawing tool ${JSON.stringify(tool)}`)
    // Arming a tool shows hidden drawings again: drawing into an invisible layer would look broken.
    if (tool !== null) this.drawings.setViewHidden(false)
    this.drawingInput.setTool(tool)
    this.activeTool = tool === 'brush' || tool === 'highlighter' ? null : tool
    this.cursorDirty = true; this.schedule()
  }

  /** Own this layer until removal or chart disposal. It receives only revealed replay data. */
  addLayer (layer: EngineLayer): () => void {
    this.assertLive()
    if (this.layers.has(layer)) throw new Error('Layer is already attached')
    this.layers.add(layer); this.geometryDirty = true; this.schedule()
    return () => {
      if (!this.layers.delete(layer)) return
      this.paintDirty = true; this.drawingDirty = true; this.schedule(); layer.dispose?.()
    }
  }

  setRenderOptions (options: EngineRenderOptions): void {
    this.assertLive()
    const next = { ...this.renderOptions, ...options }
    this.validateRender(next); this.renderOptions = next
    this.badge.setTheme(next.theme)
    this.paintDirty = true; this.drawingDirty = true; this.cursorDirty = true; this.schedule()
  }

  /** Dragging the plot up or down: remember how the price pane maps pixels to prices when the drag started. */
  private beginPricePan (x: number, y: number): boolean {
    const frame = this.frame
    if (frame === null || frame.panes.length === 0) return false
    const pane = frame.panes[0], g = pane.frame.model.geometry, local = y - pane.top
    if (x < g.left || x > g.right || local < g.top || local > g.bottom) return false
    this.pricePan = { scale: pane.scale, top: g.top, bottom: g.bottom }
    return true
  }

  /** Shift and drag on the plot: start a measure at the pointer. */
  private beginMeasure (x: number, y: number): boolean {
    const frame = this.frame
    if (frame === null || frame.panes.length === 0 || this.activeTool !== null) return false
    const pane = frame.panes[0], g = pane.frame.model.geometry, local = y - pane.top
    if (x < g.left || x > g.right || local < g.top || local > g.bottom) return false
    const point = frame.unproject(x, y)
    if (point === null) return false
    const start = { timestamp: nearestBarTime(this.series.getDataList(), point.timestamp), price: point.price }
    this.measure = { from: start, to: start }; this.measuringNow = true
    this.cursorDirty = true; this.schedule()
    return true
  }

  private moveMeasure (x: number, y: number): void {
    const frame = this.frame
    if (this.measure === null || frame === null) return
    const g = frame.panes[0].frame.model.geometry
    const point = frame.unproject(Math.max(g.left, Math.min(g.right, x)), Math.max(g.top, Math.min(g.bottom, y)))
    if (point === null) return
    this.measure = { from: this.measure.from, to: { timestamp: nearestBarTime(this.series.getDataList(), point.timestamp), price: point.price } }
    this.cursorDirty = true; this.schedule()
  }

  private dismissMeasure (): void {
    if (this.measure === null) return
    this.measure = null; this.measuringNow = false; this.cursorDirty = true; this.schedule()
  }

  /** Paint the measure, if there is one, on the price pane (the context is already moved to the pane's top). */
  private paintMeasure (ctx: CanvasRenderingContext2D, frame: EngineFrame): void {
    const measure = this.measure
    if (measure === null) return
    const pane = frame.panes[0], a = frame.project(measure.from.timestamp, measure.from.price), b = frame.project(measure.to.timestamp, measure.to.price)
    if (a === null || b === null) return
    const g = pane.frame.model.geometry
    const info = measureBetween(measure.from, measure.to, this.series.getDataList())
    const bars = (count: number): string => `${count} ${count === 1 ? 'bar' : 'bars'}`
    const digits = this.renderOptions.pricePrecision ?? pane.frame.pricePrecision ?? derivePrecision(pane.frame.snapshot.bars)
    const lines = measureLines(info, value => (this.renderOptions.formatPrice?.(value, digits) ?? value.toFixed(digits)), { bars })
    paintMeasure(ctx, a, b, lines, info.change === 0 ? null : info.change > 0, { left: g.left, right: g.right, top: g.top, bottom: g.bottom }, this.renderOptions.theme)
  }

  /** `priceScale.lockBarRatio`: a change of the visible bar count scales the price range by the same factor around its centre. */
  private keepBarRatio (span: number): void {
    const before = this.lockedSpan
    this.lockedSpan = span
    const scale = this.layout.priceScale
    if (this.resizing || scale?.lockBarRatio !== true || before === null || !(before > 0) || !(span > 0) || Math.abs(span - before) < 1e-9 || this.frame === null) return
    const model = this.frame.model
    const [lo, hi] = scale.range ?? [model.min, model.max]
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return
    const factor = span / before
    let next: [number, number]
    if (scale.mode === 'log') {
      if (lo <= 0) return
      const centre = (Math.log(lo) + Math.log(hi)) / 2, half = (Math.log(hi) - Math.log(lo)) / 2 * factor
      next = [Math.exp(centre - half), Math.exp(centre + half)]
    } else {
      const centre = (lo + hi) / 2, half = (hi - lo) / 2 * factor
      next = [centre - half, centre + half]
    }
    if (!Number.isFinite(next[0]) || !Number.isFinite(next[1]) || next[0] >= next[1]) return
    this.layout = copyLayout({ ...this.layout, priceScale: { ...scale, range: next } })
    this.geometryDirty = true; this.notifyLayout()
  }

  private movePricePan (dy: number): void {
    const base = this.pricePan
    if (base === null || this.disposed) return
    const a = base.scale.value(base.top - dy), b = base.scale.value(base.bottom - dy)
    if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return
    if (this.layout.priceScale?.mode === 'log' && Math.min(a, b) <= 0) return
    const range: [number, number] = [Math.min(a, b), Math.max(a, b)]
    this.setLayout({ priceScale: { ...this.layout.priceScale, range } })
    this.panRange = range; this.panViewKey = this.viewKey()
  }

  private viewKey (): string {
    const view = this.frame?.snapshot.viewport
    return view === undefined ? '' : `${view.i0}:${view.i1}`
  }

  /**
   * A drag on the plot that wandered up or down fixes the price range, and a later zoom or pan in time would leave the candles
   * lost in it. So once the bars in view fill under a quarter of that range, or mostly lie outside it, the range is let go and the
   * axis fits the bars again (easing from where it was). Only a range this drag set is let go: one from the host, the price axis
   * or the zoom box is deliberate and stays, and nothing changes while the drag is still going.
   */
  private releaseStrayRange (): void {
    const hand = this.panRange, frame = this.frame
    if (hand === null || frame === null) return
    const range = this.layout.priceScale?.range
    if (range === undefined || range[0] !== hand[0] || range[1] !== hand[1]) { this.panRange = null; return }
    const key = this.viewKey()
    if (this.pricePan !== null || key === this.panViewKey) { this.panViewKey = key; return }
    this.panViewKey = key
    let lo = Infinity, hi = -Infinity
    for (const bar of frame.snapshot.bars) { if (bar.low < lo) lo = bar.low; if (bar.high > hi) hi = bar.high }
    if (!(hi > lo) || !(range[1] > range[0])) return
    const inside = Math.max(0, Math.min(hi, range[1]) - Math.max(lo, range[0]))
    if ((hi - lo) / (range[1] - range[0]) >= 0.25 && inside >= 0.5 * (hi - lo)) return
    this.panRange = null
    this.setLayout({ priceScale: { ...this.layout.priceScale, range: undefined } })
  }

  /** Text for a small tag under the last-price tag (the workspace puts the bar-close countdown there); an empty string removes it. */
  setLastPriceCaption (text: string): void {
    this.assertLive()
    if (typeof text !== 'string') throw new TypeError('The last-price caption must be text')
    if (text === this.lastCaption) return
    this.lastCaption = text; this.cursorDirty = true; this.schedule()
  }

  setLayout (options: EngineLayout): void {
    this.assertLive()
    const next = copyLayout({ ...this.layout, ...options })
    validateEngineLayout(next)
    validatePriceScale(next.priceScale ?? {})
    // Stored bars were validated at ingestion. Only a scale-mode transition
    // introduces new raw-price requirements; resizing panes need not rescan history.
    if ((next.priceScale?.mode ?? 'linear') !== (this.layout.priceScale?.mode ?? 'linear')) this.validateBars(this.series.getDataList(), next)
    this.layout = next
    if ('priceScale' in options || 'paneScales' in options) this.scaleHeld = new Map()
    this.geometryDirty = true; this.schedule(); this.notifyLayout()
  }

  /**
   * Notified (once per microtask) after the layout changed, whether by `setLayout`, by dragging the price axis or a
   * pane divider, or by double-clicking the axis to fit it. Read `getLayoutOptions()` for the new state.
   */
  /**
   * How the view stands against the latest bar, and how much room the axes take (pixels from the chart's right and bottom
   * edges to the plot), as of the last frame; null before there is data. For host chrome that floats over the plot.
   */
  getNavigationState (): { following: boolean, latestVisible: boolean, priceRangeManual: boolean, axisSide: 'left' | 'right', axisWidth: number, timeStripHeight: number, panes: ReadonlyArray<{ id: string, top: number, height: number }> } | null {
    const frame = this.frame
    const last = frame === null ? undefined : frame.panes[frame.panes.length - 1]
    if (this.disposed || frame === null || last === undefined || frame.snapshot.length === 0) return null
    const g = frame.model.geometry, snapshot = frame.snapshot
    return {
      following: snapshot.following,
      latestVisible: snapshot.viewport.i1 >= snapshot.length - 1,
      priceRangeManual: this.layout.priceScale?.range !== undefined || Object.values(this.layout.paneScales ?? {}).some(scale => scale.range !== undefined),
      axisSide: g.axisSide === 'left' ? 'left' : 'right',
      axisWidth: g.axisSide === 'left' ? g.left : g.width - g.right,
      timeStripHeight: last.top + last.height - (last.top + last.frame.model.geometry.bottom),
      panes: frame.panes.map(pane => ({ id: pane.id, top: pane.top, height: pane.height }))
    }
  }

  /** Notified after each frame in which the plot or the drawings were repainted (a pan, a zoom, a data or drawing change). */
  onFrame (listener: () => void): () => void {
    this.assertLive(); this.frameListeners.add(listener)
    return () => { this.frameListeners.delete(listener) }
  }

  /**
   * Told when the person clicks or taps the price plot, with the time and price there. Not told for a pan, a pinch, a long
   * press, a click that placed or selected a drawing, or one on a `draggable` annotation's handle (the drag takes it; see
   * `AnnotationIntentOptions.onClick`). `annotations.hitTest(x, y)` says whether a mark is under it.
   */
  onPlotClick (listener: (event: PlotClickEvent) => void): () => void {
    this.assertLive(); this.clickListeners.add(listener)
    return () => { this.clickListeners.delete(listener) }
  }

  private tellPlotClick (x: number, y: number, pointerType: string): void {
    if (this.clickListeners.size === 0 || this.activeTool !== null) return
    const rect = this.root.getBoundingClientRect(), clientX = rect.left + x, clientY = rect.top + y
    const point = this.pointAt(clientX, clientY)
    if (point === null) return
    const event: PlotClickEvent = Object.freeze({ timestamp: point.timestamp, price: point.price, x, y, clientX, clientY, pointerType: pointerType === 'touch' || pointerType === 'pen' ? pointerType : 'mouse' })
    for (const listener of [...this.clickListeners]) { try { listener(event) } catch (error) { this.win.console.warn('Plot click listener failed', error) } }
  }

  /**
   * Told when the pointer's crosshair lands on another bar (the bar's timestamp) and `null` when it leaves the plot. Only the
   * pointer (and the keyboard cursor) tells: a crosshair set with `setSyncedCrosshair` does not, so two charts can mirror each
   * other without an echo.
   */
  onCrosshair (listener: (timestamp: number | null) => void): () => void {
    this.assertLive(); this.crosshairListeners.add(listener)
    return () => { this.crosshairListeners.delete(listener) }
  }

  /**
   * Shows a vertical crosshair at `timestamp` (the nearest bar) while the pointer is not over this chart, e.g. to mirror another
   * chart's `onCrosshair`. `null` removes it. The pointer takes over as soon as it enters the plot. Nothing is told back to
   * `onCrosshair`.
   */
  setSyncedCrosshair (timestamp: number | null): void {
    this.assertLive()
    if (timestamp !== null && !Number.isFinite(timestamp)) throw new RangeError('Synced crosshair time must be a finite timestamp or null')
    if (this.syncedTime === timestamp) return
    this.syncedTime = timestamp; this.cursorDirty = true; this.schedule()
  }

  /** The time the plot shows, from its left edge to its right edge (milliseconds), as of the last drawn frame (a range just set shows after the next one); null before the first frame or without bars. */
  getVisibleTimeRange (): { from: number, to: number } | null {
    this.assertLive()
    const frame = this.frame
    if (frame === null || frame.snapshot.bars.length === 0) return null
    return this.timeRangeOf(frame.snapshot.viewport)
  }

  private timeRangeOf (view: { readonly i0: number, readonly i1: number }): { from: number, to: number } | null {
    const bars = this.series.getDataList(), from = timeAtIndex(bars, view.i0), to = timeAtIndex(bars, view.i1)
    return from === null || to === null ? null : { from, to }
  }

  /**
   * Told the time the plot shows when the view is moved: by the person (drag, wheel, keys, a range button) or by this
   * chart's own navigation. Not told for bars arriving, a resize, or a range set with `setVisibleTimeRange`, so two charts
   * can follow each other without an echo (the counterpart of `onCrosshair`). See `linkCharts`.
   */
  onVisibleTimeRange (listener: (range: { from: number, to: number }) => void): () => void {
    this.assertLive(); this.rangeListeners.add(listener)
    return () => { this.rangeListeners.delete(listener) }
  }

  private tellVisibleRange (): void {
    if (this.view.navigations === this.navigationsSeen) return
    this.navigationsSeen = this.view.navigations
    if (this.mirroringRange || this.rangeListeners.size === 0) return
    const range = this.timeRangeOf(this.view.getSnapshot().viewport)
    if (range === null) return
    for (const listener of [...this.rangeListeners]) {
      try { listener({ ...range }) } catch (error) { this.win.console.warn('Visible range listener failed', error) }
    }
  }

  /**
   * Shows the bars between two times (milliseconds), keeping the chart's width: the way to make one chart follow another's
   * `getVisibleTimeRange` on the same period. Past either end of the loaded bars the last bar's length is repeated. Returns
   * false when there is nothing to show or the range is empty.
   */
  setVisibleTimeRange (from: number, to: number): boolean {
    this.assertLive()
    if (!Number.isFinite(from) || !Number.isFinite(to) || !(to > from)) return false
    const bars = this.series.getDataList(), i0 = indexAtTime(bars, from), i1 = indexAtTime(bars, to)
    if (i0 === null || i1 === null || !(i1 > i0)) return false
    this.mirroringRange = true
    try { this.view.setViewport({ i0, i1 }) } finally { this.mirroringRange = false }
    return true
  }

  /** One drawing as last painted (clipped to the plot) and the plot area, in the chart's pixels; null if it is not shown. */
  getDrawingGeometry (id: string): { geometry: DrawingGeometry, plot: DrawingBounds } | null {
    this.assertLive()
    const frame = this.frame, value = this.drawings.getSnapshot().drawings.find(item => item.id === id)
    if (frame === null || value === undefined) return null
    const g = frame.model.geometry, plot = { left: g.left, top: g.top, right: g.right, bottom: g.bottom }
    const geometry = projectDrawing(value, frame.project, plot, frame.drawingContext)
    return geometry === null ? null : { geometry, plot }
  }

  onLayoutChanged (listener: () => void): () => void {
    this.assertLive(); this.layoutListeners.add(listener)
    return () => { this.layoutListeners.delete(listener) }
  }

  private notifyLayout (): void {
    if (this.layoutNoticeQueued || this.disposed) return
    this.layoutNoticeQueued = true
    this.win.queueMicrotask(() => {
      this.layoutNoticeQueued = false
      if (this.disposed) return
      for (const listener of [...this.layoutListeners]) {
        if (!this.layoutListeners.has(listener)) continue
        try { listener() } catch (error) { this.win.console.warn('Layout change listener failed', error) }
      }
    })
  }

  /** Replace the accessible description of the chart region (the workspace does this when its locale changes). */
  setAriaLabel (label: string): void {
    this.assertLive()
    if (typeof label !== 'string' || label.trim() === '') throw new TypeError('The chart label must be a nonempty string')
    this.root.setAttribute('aria-label', label)
  }

  /** Time and price under a client position, or null outside the plot area or without data. */
  pointAt (clientX: number, clientY: number): { timestamp: number, price: number } | null {
    this.assertLive()
    const frame = this.frame
    if (frame === null || frame.snapshot.length === 0) return null
    const rect = this.root.getBoundingClientRect(), x = clientX - rect.left, y = clientY - rect.top, g = frame.model.geometry
    if (x < g.left || x > g.right || y < g.top || y > g.bottom) return null
    const point = frame.unproject(x, y)
    return point !== null && Number.isFinite(point.timestamp) && Number.isFinite(point.price) ? { timestamp: point.timestamp, price: point.price } : null
  }

  /**
   * The anchors moved by a few pixels (right and down by default), as time and price: a copy of a drawing put there can be told from
   * the original. Anchors that cannot be projected (no data, outside the scale) come back unchanged.
   */
  offsetAnchors (anchors: ReadonlyArray<{ readonly timestamp: number, readonly price: number }>, dx = 14, dy = 14): Array<{ timestamp: number, price: number }> {
    this.assertLive()
    const frame = this.frame
    return anchors.map(anchor => {
      const at = frame === null ? null : frame.project(anchor.timestamp, anchor.price)
      const moved = at !== null && Number.isFinite(at.x) && Number.isFinite(at.y) ? frame!.unproject(at.x + dx, at.y + dy) : null
      return moved !== null && Number.isFinite(moved.timestamp) && Number.isFinite(moved.price) ? { timestamp: moved.timestamp, price: moved.price } : { timestamp: anchor.timestamp, price: anchor.price }
    })
  }

  /** Which part of the chart a client position is over: the plot, the price axis strip, the time axis, or none. */
  zoneAt (clientX: number, clientY: number): 'plot' | 'price-axis' | 'time-axis' | null {
    this.assertLive()
    const frame = this.frame
    if (frame === null) return null
    const rect = this.root.getBoundingClientRect(), x = clientX - rect.left, y = clientY - rect.top, g = frame.model.geometry
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) return null
    const strip = axisStrip(g)
    if (x >= strip.from && x <= strip.from + strip.width && y >= g.top && y <= g.bottom) return 'price-axis'
    if (x >= g.left && x <= g.right && y > g.bottom) return 'time-axis'
    return x >= g.left && x <= g.right && y >= g.top && y <= g.bottom ? 'plot' : null
  }

  /**
   * The indicator whose legend row is under a client position, with the row's box in client pixels; null elsewhere. Reads the
   * legend as it rests (the latest bar), which is where it sits when the pointer is on it.
   */
  legendRowAt (clientX: number, clientY: number): { id: string, left: number, right: number, top: number, bottom: number } | null {
    this.assertLive()
    const frame = this.frame
    if (frame === null || frame.panes.length === 0) return null
    const rect = this.root.getBoundingClientRect(), x = clientX - rect.left, y = clientY - rect.top
    const pane = frame.panes[0]
    for (const box of engineLegendRowBoxes(this.cursorContext, pane.frame, this.renderOptions)) {
      const top = box.top + pane.top, bottom = box.bottom + pane.top
      if (x >= box.left && x <= box.right && y >= top && y <= bottom) return { id: box.id, left: rect.left + box.left, right: rect.left + box.right, top: rect.top + top, bottom: rect.top + bottom }
    }
    return null
  }

  /** The retained drawing under a client position (the same tolerance as selection), or null. */
  drawingAt (clientX: number, clientY: number, tolerance = 6): { id: string, anchorIndex: number | null } | null {
    this.assertLive()
    const frame = this.frame
    if (frame === null) return null
    const rect = this.root.getBoundingClientRect(), g = frame.model.geometry
    const point = { x: clientX - rect.left, y: clientY - rect.top }
    if (point.x < g.left || point.x > g.right || point.y < g.top || point.y > g.bottom) return null
    const hit = this.drawings.hitTest(point, frame.project, g, tolerance, frame.drawingContext)
    return hit === null ? null : { id: hit.id, anchorIndex: hit.anchorIndex }
  }

  /** Whether a client position is over a pane's plot (not an axis, the time strip or a divider), and no drawing tool is armed. */
  plotAt (clientX: number, clientY: number): boolean {
    this.assertLive()
    const frame = this.frame
    if (frame === null || this.activeTool !== null) return false
    const rect = this.root.getBoundingClientRect(), x = clientX - rect.left, y = clientY - rect.top
    for (const pane of frame.panes) {
      const g = pane.frame.model.geometry, local = y - pane.top
      if (x >= g.left && x <= g.right && local >= g.top + 5 && local <= g.bottom) return true
    }
    return false
  }

  getMetrics (): Readonly<typeof this.counters> { return { ...this.counters } }
  /** Copy only the requested tail; the feed/render hot path keeps its owned array. */
  getBars (options: { limit?: number } = {}): MarketBar[] {
    this.assertLive()
    if (Object.keys(options).some(key => key !== 'limit')) throw new TypeError('Only the bars limit option is supported')
    const limit = options.limit
    if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0)) throw new RangeError('Bars limit must be a nonnegative safe integer')
    const bars = this.series.getDataList(), start = limit === undefined ? 0 : Math.max(0, bars.length - limit)
    const result: MarketBar[] = []
    for (let index = start; index < bars.length; index++) result.push({ ...bars[index] })
    return result
  }

  getLastBar (): MarketBar | null {
    this.assertLive()
    const bars = this.series.getDataList(), bar = bars[bars.length - 1]
    return bar === undefined ? null : { ...bar }
  }

  getLayoutOptions (): EngineLayout {
    this.assertLive()
    return copyLayout(this.layout)
  }

  getRenderOptions (): EngineRenderOptions { this.assertLive(); return { ...this.renderOptions } }

  /** Validate all supplied state before replacing any live configuration. */
  restoreConfiguration (configuration: EngineConfiguration, data?: { bars: readonly MarketBar[], more?: boolean }): void {
    this.assertLive()
    if (configuration.mode !== 'raw' && configuration.mode !== 'heikin-ashi') throw new TypeError('Invalid candle mode')
    const render = { ...configuration.render }, layout = copyLayout(configuration.layout)
    this.validateRender(render); validateEngineLayout(layout); validatePriceScale(layout.priceScale ?? {})
    const bars = data === undefined ? this.series.getDataList() : normalizeBars(data.bars, 1).bars
    this.validateBars(bars, layout, bars[0]?.close)
    const drawings = new DrawingStore({ historyLimit: 0 })
    drawings.importJson(configuration.drawingsJson)
    const normalizedDrawings = drawings.exportJson()
    // Registered custom parameter validators may reject; this is still before
    // render, scale, drawing or viewport mutation.
    this.indicators.replace(configuration.indicators)
    this.renderOptions = render; this.badge.setTheme(render.theme); this.layout = layout; this.scaleHeld = new Map(); this.notifyLayout()
    this.drawings.importJson(normalizedDrawings, { recordHistory: false })
    try {
      this.view.setMode(configuration.mode)
      if (data !== undefined) this.series.applyNewData(bars, data.more)
    } finally {
      this.geometryDirty = true; this.drawingDirty = true; this.cursorDirty = true
      this.schedule(); this.notifyIndicators()
    }
  }

  /** Repaint owned layers after their model changes without rebuilding candle geometry. */
  requestPaint (): void {
    this.assertLive(); this.paintDirty = true; this.drawingDirty = true
    // A layer whose marks ask to be kept in view may have changed what the price scale has to cover.
    if (this.frame !== null && this.layerPrices(this.view.getSnapshot().viewport).join() !== this.extentKey) this.geometryDirty = true
    this.schedule()
  }

  private layerPrices (view: { readonly i0: number, readonly i1: number }): number[] {
    const prices: number[] = []
    let range: { from: number, to: number } | null | undefined
    for (const layer of this.layers) {
      if (layer.priceExtent === undefined) continue
      if (range === undefined) range = this.timeRangeOf(view)
      if (range === null) break
      for (const price of layer.priceExtent(range.from, range.to)) if (Number.isFinite(price)) prices.push(price)
    }
    // Only the ends of what is asked for matter to a scale.
    return prices.length === 0 ? prices : [prices.reduce((a, b) => Math.min(a, b)), prices.reduce((a, b) => Math.max(a, b))]
  }

  private hasLayerLabels (): boolean {
    for (const layer of this.layers) if (layer.paintLabels !== undefined) return true
    return false
  }

  private paintLayerLabels (context: CanvasRenderingContext2D): void {
    for (const layer of this.layers) {
      if (layer.paintLabels === undefined) continue
      context.save()
      try { layer.paintLabels(context) } finally { context.restore() }
      if (this.disposed) return
    }
  }

  /** Decode local raster resources before an import commits retained drawings. */
  async prepareDrawingImages (drawings: readonly Drawing[]): Promise<void> {
    this.assertLive()
    const release = this.holdDrawingImages(drawings)
    const sources = new Set(drawings.flatMap(drawing => drawing.image === undefined ? [] : [drawing.image]))
    try {
      const results = await Promise.allSettled([...sources].map(async source => await this.drawingImages.prepare(source)))
      const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
      if (failed !== undefined) throw failed.reason
      this.assertLive()
    } finally { release() }
  }

  /** Hold decoded resources across asynchronous market loading; release in finally. */
  holdDrawingImages (drawings: readonly Drawing[]): () => void {
    this.assertLive()
    const release = this.drawingImages.hold(new Set(drawings.flatMap(drawing => drawing.image === undefined ? [] : [drawing.image])))
    return () => { release(); this.retainDrawingImages(); this.invalidateDrawings() }
  }

  private retainDrawingImages (): void {
    const sources = new Set(this.drawings.getSnapshot().drawings.flatMap(drawing => drawing.image === undefined ? [] : [drawing.image]))
    if (this.preview?.image !== undefined) sources.add(this.preview.image)
    this.drawingImages.retain(sources)
  }

  async snapshot (): Promise<Blob> {
    this.assertLive()
    const drawings = this.drawings.getSnapshot().drawings
    const release = this.holdDrawingImages(drawings)
    try {
      await this.prepareDrawingImages(drawings)
      if (this.drawings.getSnapshot().drawings !== drawings) throw new Error('Drawings changed while preparing the image; capture again')
      if (this.frameId !== 0) { this.win.cancelAnimationFrame(this.frameId); this.frameId = 0 }
      this.renderTick(this.win.performance.now())
      this.assertLive()
      if (this.width <= 0 || this.height <= 0) throw new Error('Cannot capture a zero-sized chart')
      if (this.frame === null || this.drawings.getSnapshot().drawings !== drawings) throw new Error('Chart changed while preparing the image; capture again')
      // Paint committed drawings separately: edits in progress and selection
      // handles are transient and must not leak into a saved chart image.
      const copy = this.doc.createElement('canvas')
      copy.width = this.canvas.width; copy.height = this.canvas.height
      const ctx = copy.getContext('2d')
      if (ctx === null) throw new Error('Canvas 2D is unavailable')
      ctx.drawImage(this.canvas, 0, 0)
      ctx.setTransform(this.canvas.width / this.width, 0, 0, this.canvas.height / this.height, 0, 0)
      const bounds = this.frame.model.geometry
      paintDrawings(ctx, this.drawings.geometry(this.frame.project, bounds, this.frame.drawingContext), null, { theme: this.renderOptions.theme, bounds, imageRenderer: this.drawingImages })
      this.paintLayerLabels(ctx)
      return await new Promise((resolve, reject) => copy.toBlob(blob => {
        if (blob === null) reject(new Error('PNG encoding failed')); else resolve(blob)
      }, 'image/png'))
    } finally { release() }
  }

  /**
   * What the chart shows now, in words: how many bars are in view, the span, the last bar's open/high/low/close and its
   * change, and the visible indicators. The same sentence is the chart region's accessible description. Empty while the
   * chart has no data.
   */
  describe (): string {
    this.assertLive()
    const frame = this.frame
    if (frame === null) return ''
    const names = this.indicators.list().filter(item => item.visible).map(item => { const name = indicatorShortName(item.name); return item.params.length === 0 ? name : `${name}(${item.params.join(',')})` })
    const text = chartSummaryText(frame, this.renderOptions, this.series.getDataList().length, names)
    return text === null ? '' : (this.descriptions.summary ?? defaultSummary)(text)
  }

  private scheduleDescription (): void {
    if (this.descriptionTimer !== null || this.disposed) return
    // A live feed repaints often; the description only needs to be current when someone asks for it.
    this.descriptionTimer = setTimeout(() => {
      this.descriptionTimer = null
      if (!this.disposed) this.speech.setDescription(this.describe())
    }, 800)
  }

  /**
   * Shift+Left/Right moves the crosshair one bar at a time and says that bar's open, high, low, close, change and volume;
   * the first press lands on the last bar in view. Escape leaves it. The bar stays under the crosshair while the view
   * moves, and the view pans when the next bar is out of sight.
   */
  private keyboardInspect (event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || this.frame === null) return
    if (event.key === 'Escape') {
      if (this.keyboardBar !== null) { this.keyboardBar = null; this.moveCursor(null, null) }
      return
    }
    if (!event.shiftKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
    const target = event.target
    if (target instanceof this.win.HTMLElement && target !== this.root && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return
    const bars = this.series.getDataList(), visible = this.frame.snapshot.bars
    if (bars.length === 0 || visible.length === 0) return
    event.preventDefault()
    const direction = event.key === 'ArrowLeft' ? -1 : 1
    let position = this.keyboardBar === null ? barPosition(bars, visible[visible.length - 1].timestamp) : barPosition(bars, this.keyboardBar)
    if (this.keyboardBar !== null) position = Math.min(bars.length - 1, Math.max(0, position + direction))
    const bar = bars[position]
    this.keyboardBar = bar.timestamp
    const text = barReadoutText(bar, position > 0 ? bars[position - 1].close : undefined, priceDigits(this.frame, this.renderOptions), this.renderOptions)
    this.speech.announce((this.descriptions.bar ?? defaultBar)(text))
    if (bar.timestamp < visible[0].timestamp || bar.timestamp > visible[visible.length - 1].timestamp) this.view.pan(direction * 3)
    this.cursorDirty = true; this.schedule()
  }

  /** Keeps the crosshair on the bar a keyboard user is reading while the view pans, resizes or ticks. */
  private placeKeyboardCursor (frame: EngineFrame): void {
    if (this.keyboardBar === null) return
    const bar = frame.snapshot.bars.find(item => item.timestamp === this.keyboardBar)
    const at = bar === undefined ? null : frame.project(bar.timestamp, bar.close)
    this.keyboardMoving = true
    try { this.moveCursor(at === null ? null : at.x, at === null ? null : at.y) } finally { this.keyboardMoving = false }
  }

  dispose (): void {
    if (this.disposed) return
    this.disposed = true
    if (this.descriptionTimer !== null) clearTimeout(this.descriptionTimer)
    this.speech.dispose()
    this.abort.abort(); this.resizeObserver.disconnect(); this.unsubscribers.forEach(fn => fn())
    this.drawingInput.dispose(); this.badge.dispose(); this.drawingImages.dispose(); this.stopGestures(); this.view.dispose()
    this.dprQuery?.removeEventListener('change', this.pixelRatioChanged)
    if (this.frameId !== 0) this.win.cancelAnimationFrame(this.frameId)
    this.frameId = 0; this.inputs.clear(); this.frame = null; this.preview = null
    this.series.loadMore(() => {}); this.series.applyNewData([]); this.indicators.dispose()
    this.indicatorListeners.clear(); this.layoutListeners.clear(); this.frameListeners.clear(); this.crosshairListeners.clear()
    this.root.remove()
    this.canvas.width = this.canvas.height = this.drawingCanvas.width = this.drawingCanvas.height = this.cursorCanvas.width = this.cursorCanvas.height = 0
    const layers = [...this.layers]; this.layers.clear()
    // Finish owned cleanup even when a host-provided layer has a failing disposer.
    const failures: unknown[] = []
    for (const layer of layers) { try { layer.dispose?.() } catch (error) { failures.push(error) } }
    if (failures.length > 0) throw failures[0]
  }

  private assertLive (): void { if (this.disposed) throw new Error('Chart is disposed') }

  /** The magnet as it acts right now: the toggle, flipped while Control is held. */
  private magnetActive (): boolean { return this.drawingMagnet !== this.modifierHeld }

  private moveCursor (x: number | null, y: number | null): void {
    if (!this.keyboardMoving) this.keyboardBar = null
    if (this.cursorX === x && this.cursorY === y) return
    this.cursorX = x; this.cursorY = x === null ? null : y; this.cursorDirty = true; this.schedule()
  }

  /**
   * Where the crosshair is drawn: under the pointer, or, while a drawing tool is armed with the magnet in effect, on
   * the open, high, low or close the next point would land on.
   */
  private crosshairPoint (frame: EngineFrame): { x: number, y: number | null } | null {
    const x = this.cursorX, y = this.cursorY
    if (x === null) {
      if (this.syncedTime === null) return null
      const at = frame.project(this.syncedTime, frame.panes[0].scale.min)
      return at === null ? null : { x: at.x, y: null }
    }
    if (y === null) return { x, y: null }
    const price = frame.panes[0]
    if (this.activeTool !== null && this.magnetActive() && y >= 0 && y <= price.height) {
      const raw = frame.unproject(x, y)
      if (raw !== null) {
        const snapped = snapToBar(frame, { x, y }, raw), at = snapped === raw ? null : frame.project(snapped.timestamp, snapped.price)
        if (at !== null) return at
      }
    }
    return { x, y }
  }

  private updateReference (bars: readonly MarketBar[]): number | undefined {
    const current = this.series.getDataList()
    return current.length === 0 ? bars[0]?.close : current.length === 1 ? bars.find(bar => bar.timestamp === current[0].timestamp)?.close ?? current[0].close : current[0].close
  }

  private validateBars (bars: readonly MarketBar[], layout = this.layout, base = this.series.getDataList()[0]?.close ?? bars[0]?.close, normalized = false): void {
    if (layout.priceScale?.mode === 'percentage' && base === 0) throw new RangeError('Percentage scale needs a nonzero reference price')
    for (const bar of bars) {
      const { timestamp, open, high, low, close, volume, turnover } = bar
      if (normalized && ((volume != null && !Number.isFinite(volume)) || (turnover != null && !Number.isFinite(turnover)))) throw new TypeError('Normalized candle has invalid volume or turnover')
      if (!Number.isFinite(timestamp) || !Number.isFinite(open) || !Number.isFinite(high) || !Number.isFinite(low) || !Number.isFinite(close) || high < Math.max(open, close) || low > Math.min(open, close)) throw new RangeError('Candle has invalid OHLC bounds')
      if (Math.abs(timestamp) > 8.64e15) throw new RangeError('Candle timestamp is outside the supported Date range')
      if (layout.priceScale?.mode === 'log' && Math.min(open, high, low, close) <= 0) throw new RangeError('Log scale requires positive prices')
    }
  }

  private validateRender (options: EngineRenderOptions): void {
    if (options.timeZone !== undefined) new Intl.DateTimeFormat('en', { timeZone: options.timeZone }).format(0)
    if (options.candleDensity !== undefined && options.candleDensity !== 'raw' && options.candleDensity !== 'pixel-envelope') throw new RangeError('Unknown candle density mode')
    if (options.chartType !== undefined && !ENGINE_CHART_TYPES.includes(options.chartType)) throw new RangeError('Unknown chart type')
    if (options.baseline !== undefined && !Number.isFinite(options.baseline)) throw new RangeError('Baseline must be a finite price')
    if (options.chartType === 'point-figure' && options.pointFigureBox === undefined) throw new RangeError('The point-figure chart type needs pointFigureBox, the price height of a box; use the point-figure price mode')
    if (options.pointFigureBox !== undefined && !(Number.isFinite(options.pointFigureBox) && options.pointFigureBox > 0)) throw new RangeError('Point and figure box must be a positive finite price distance')
    if (options.gridLines !== undefined && !['horizontal', 'vertical', 'both', 'none'].includes(options.gridLines)) throw new RangeError('gridLines must be "horizontal", "vertical", "both" or "none"')
    if (options.lastPrice !== undefined && !['label-line', 'label', 'none'].includes(options.lastPrice)) throw new RangeError('lastPrice must be "label-line", "label" or "none"')
    for (const key of ['highLowLines', 'highLowPins', 'colorByPreviousClose', 'averageLine', 'legend', 'legendCollapsed', 'legendAmplitude', 'showTimeAxis'] as const) {
      if (options[key] !== undefined && typeof options[key] !== 'boolean') throw new TypeError(`${key} must be true or false`)
    }
    if (options.barOpacity !== undefined && !(Number.isFinite(options.barOpacity) && options.barOpacity >= 0.1 && options.barOpacity <= 1)) throw new RangeError('barOpacity must be a number from 0.1 to 1')
    if (options.indicatorColors !== undefined && !(Array.isArray(options.indicatorColors) && options.indicatorColors.length >= 1 && options.indicatorColors.length <= 3)) throw new RangeError('indicatorColors must be a list of one to three CSS colours')
    if (options.pricePrecision !== undefined && !(Number.isInteger(options.pricePrecision) && options.pricePrecision >= 0 && options.pricePrecision <= 20)) throw new RangeError('pricePrecision must be a whole number from 0 to 20')
    if (options.locale !== undefined && new Intl.NumberFormat(options.locale).resolvedOptions().locale.length === 0) throw new RangeError('locale must be a BCP 47 tag') // the constructor itself throws for a malformed tag
    const css = (this.win as Window & { CSS?: { supports?: (property: string, value: string) => boolean } }).CSS
    if (css?.supports !== undefined) {
      for (const key of ['background', 'grid', 'text', 'up', 'down', 'line', 'crosshair'] as const) {
        const value = options[key]
        if (value !== undefined && !(typeof value === 'string' && css.supports('color', value))) throw new RangeError(`${key} must be a CSS colour`)
      }
      for (const value of options.indicatorColors ?? []) if (!(typeof value === 'string' && css.supports('color', value))) throw new RangeError('indicatorColors must be CSS colours')
      for (const part of ['body', 'border', 'wick'] as const) {
        const colors = options.candleParts?.[part]
        if (colors === undefined || colors === false) continue
        for (const value of [colors.up, colors.down]) if (value !== undefined && !(typeof value === 'string' && css.supports('color', value))) throw new RangeError(`candleParts.${part} must be CSS colours`)
      }
    }
  }

  private readonly pixelRatioChanged = (): void => { this.watchPixelRatio(); this.schedule() }
  private watchPixelRatio (): void {
    this.dprQuery?.removeEventListener('change', this.pixelRatioChanged)
    this.dprQuery = this.win.matchMedia(`(resolution: ${this.win.devicePixelRatio || 1}dppx)`)
    this.dprQuery.addEventListener('change', this.pixelRatioChanged)
  }

  private schedule (): void {
    if (this.disposed || this.doc.hidden || this.frameId !== 0 || this.draining) return
    this.frameId = this.win.requestAnimationFrame(time => { this.frameId = 0; this.renderTick(time) })
  }

  private renderTick (time: number): void {
    this.draining = true
    let rendered = false
    // The time since the last frame, for easing. After a pause the first frame of a movement counts as one 60 Hz frame.
    const dt = this.animating ? Math.min(100, Math.max(1, time - this.lastTick)) : 1000 / 60
    this.lastTick = time; this.frameDt = dt
    try {
      const pending = [...this.inputs.entries()]
      for (const [id, callback] of pending) { if (this.inputs.delete(id)) callback(time) }
      this.view.animation = this.animates()
      if (this.view.gliding) { if (this.view.animation) this.view.stepGlide(dt); else this.view.finishGlide() }
      this.flush()
      rendered = true
    } finally {
      this.draining = false
      // Fading labels count as animation too, so their fade uses the real time between frames (60, 120 or 144 Hz alike).
      this.animating = rendered && (this.view.gliding || this.priceMoving || this.ticksFading)
      if (rendered && (this.animating || this.inputs.size > 0 || (this.width > 0 && this.height > 0 && (this.geometryDirty || this.paintDirty || this.drawingDirty || this.cursorDirty)))) this.schedule()
    }
  }

  /** Keep an unused transparent layer tiny without changing its CSS or hit geometry. */
  private sizeDrawingCanvas (active: boolean): void {
    const width = active ? this.canvas.width : 1, height = active ? this.canvas.height : 1
    if (this.drawingCanvas.width !== width) this.drawingCanvas.width = width
    if (this.drawingCanvas.height !== height) this.drawingCanvas.height = height
  }

  /** Prices on drawings (fibonacci levels, price labels) read like the axis: same precision, same scale mode. */
  private drawingPriceFormat (): ((price: number) => string) | undefined {
    const pane = this.frame?.panes[0]
    if (pane === undefined) return undefined
    const digits = this.renderOptions.pricePrecision ?? pane.frame.pricePrecision ?? derivePrecision(pane.frame.snapshot.bars)
    const label = this.priceLabel(pane.scale)
    return price => label(price, digits)
  }

  /**
   * How the price pane writes a price: the host's `render.formatPrice` when the scale shows prices (linear or log),
   * so an app's own number format (thousands separators) reaches the axis, the last-price tag and the pins as well as
   * the legend; the scale's own label for a percentage scale, whose numbers are percentages and not prices.
   */
  private priceLabel (scale: PriceScale): (price: number, precision: number) => string {
    const host = this.renderOptions.formatPrice
    return host === undefined || this.layout.priceScale?.mode === 'percentage' ? scale.label : host
  }

  private flush (): void {
    if (this.disposed) return
    const started = this.win.performance.now(), rect = this.root.getBoundingClientRect()
    const pixelBudget = this.resolution.maxCanvasPixels
    const ratio = Math.min(this.win.devicePixelRatio || 1, this.resolution.maxPixelRatio ?? Infinity,
      pixelBudget === undefined || rect.width <= 0 || rect.height <= 0 ? Infinity : Math.sqrt(pixelBudget / (rect.width * rect.height)))
    const plotWidth = rect.width > 0 ? financialGeometry(rect.width, rect.height, this.layout.axisGutter, 12, this.layout.axisSide ?? 'right').plotWidth : 0
    if (plotWidth > 0 && plotWidth !== this.densityWidth) {
      const previousWidth = this.densityWidth
      this.densityWidth = plotWidth; this.view.setLimits(viewportLimitsForWidth(plotWidth, this.viewportOptions))
      // A wider or narrower plot shows more or fewer bars at the same candle width.
      // The candle width stays, so the price-to-bar ratio does too: a resize is not a zoom for `lockBarRatio`.
      if (previousWidth > 0) { this.resizing = true; try { this.view.resize(plotWidth / previousWidth) } finally { this.resizing = false } }
      // No `count` from the host: open at a candle width that suits the plot (about 8 px a bar, 60 to 400 bars), not at a fixed 160 bars that is huge on a wide screen.
      else if (this.openingCountFromWidth) this.view.setOpeningCount(openingBarsForWidth(plotWidth))
    }
    const sizeChanged = rect.width !== this.width || rect.height !== this.height
    if (sizeChanged || ratio !== this.ratio) {
      this.width = rect.width; this.height = rect.height; this.ratio = ratio
      for (const canvas of [this.canvas, this.cursorCanvas]) {
        canvas.width = Math.min(pixelBudget ?? Infinity, Math.max(this.width > 0 ? 1 : 0, Math.floor(this.width * ratio)))
        canvas.height = Math.min(pixelBudget === undefined || canvas.width === 0 ? Infinity : Math.floor(pixelBudget / canvas.width), Math.max(this.height > 0 ? 1 : 0, Math.floor(this.height * ratio)))
      }
      this.geometryDirty = this.geometryDirty || sizeChanged
      this.paintDirty = true; this.drawingDirty = true; this.cursorDirty = true
    }
    if (this.width <= 0 || this.height <= 0) {
      if (this.preview === null && this.drawings.getSnapshot().drawings.length === 0) this.sizeDrawingCanvas(false)
      return
    }
    let repainted = false
    if (this.geometryDirty || this.frame === null) {
      const animate = this.animates()
      const bars = this.series.getDataList()
      const instances = new Map(this.indicators.list().map(instance => [instance.id, instance]))
      const indicators = this.indicators.compute(bars).map(result => {
        const instance = instances.get(result.id)
        const short = indicatorShortName(result.name)
        const label = result.name === 'VOL' ? 'Volume' : instance === undefined || instance.params.length === 0 ? short : `${short} ${instance.params.join(' ')}`
        return result.pane === 'separate'
          ? { ...result, label, pane: `indicator:${result.paneId ?? result.id}` }
          : { ...result, label, pane: 'price', overlay: result.pane === 'overlay' }
      })
      const snapshot = this.view.getSnapshot(), from = snapshot.dataStart ?? snapshot.viewport.i0
      const previousClose = from > 0 ? this.series.snapshot(from - 1, from, snapshot.mode).bars[0]?.close : undefined
      const include = this.layerPrices(snapshot.viewport)
      this.extentKey = include.join()
      this.frame = buildEngineFrame(snapshot, bars, indicators, this.width, this.height, this.layout, previousClose, this.series.version, { held: this.scaleHeld, include, ...(animate ? { shown: this.scaleShown, dt: this.frameDt, tau: this.motion.priceTau } : {}) })
      this.scaleHeld = this.frame.envelopes
      this.scaleShown = this.frame.shown ?? new Map()
      this.priceMoving = this.frame.moving === true
      this.releaseStrayRange()
      for (const layer of this.layers) layer.update(this.frame, bars)
      if (this.disposed) return
      this.geometryDirty = false; this.paintDirty = true; this.drawingDirty = true; this.cursorDirty = true
      // A range still sliding needs a fresh frame next tick. (Set after the reset above: set before it, it was cleared, and
      // the automatic range stopped part-way until the next tick or pan rebuilt the frame, then jumped the rest.)
      if (this.priceMoving) this.geometryDirty = true
      this.counters.geometryBuilds++
    }
    if (this.paintDirty) {
      repainted = true
      this.context.setTransform(this.canvas.width / this.width, 0, 0, this.canvas.height / this.height, 0, 0)
      this.context.clearRect(0, 0, this.width, this.height)
      const animateTicks = this.animates()
      this.ticksFading = false
      for (const [i, pane] of this.frame.panes.entries()) {
        let fader = this.tickFaders.get(pane.id)
        if (fader === undefined) { fader = new TickFader(); this.tickFaders.set(pane.id, fader) }
        if (fader.update(pane.frame.model.yTicks, pane.scale.tickStep, this.frameDt, animateTicks)) this.ticksFading = true
        this.context.save(); this.context.translate(0, pane.top)
        paintEngineFrame(this.context, pane.frame, { ...this.renderOptions, formatPrice: i === 0 ? this.priceLabel(pane.scale) : indicatorTickLabel(pane.frame), showTimeAxis: i === this.frame.panes.length - 1 }, fader)
        this.context.restore()
      }
      if (this.tickFaders.size > this.frame.panes.length) for (const id of this.tickFaders.keys()) if (!this.frame.panes.some(pane => pane.id === id)) this.tickFaders.delete(id)
      for (const layer of this.layers) {
        this.context.save()
        try { layer.paint(this.context) } finally { this.context.restore() }
        if (this.disposed) return
      }
      this.paintDirty = false; this.counters.plotPaints++
      // A label still fading needs another paint next tick (not a new frame).
      if (this.ticksFading) this.paintDirty = true
    }
    if (this.drawingDirty) {
      repainted = true
      const drawingState = this.drawings.getSnapshot()
      // Layer labels (agent chips, axis price tags) paint here too, so a chart with marks but no drawings still needs it.
      this.sizeDrawingCanvas(this.preview !== null || drawingState.drawings.length > 0 || this.hasLayerLabels())
      this.drawingContext.setTransform(this.canvas.width / this.width, 0, 0, this.canvas.height / this.height, 0, 0)
      this.drawingContext.clearRect(0, 0, this.width, this.height)
      const g = this.frame.model.geometry
      this.retainDrawingImages()
      // Offscreen tail edits need not rebuild candles, but anchored calculations
      // must see the current raw revision rather than the last viewport revision.
      this.frame.drawingContext = { bars: this.series.getDataList(), revision: this.series.version, visibleRange: [this.frame.snapshot.viewport.i0, this.frame.snapshot.viewport.i1] }
      const geometries = this.drawings.geometry(this.frame.project, g, this.frame.drawingContext).filter(item => item.id !== this.preview?.id)
      if (this.preview !== null) { const geometry = projectDrawing(this.preview, this.frame.project, g, this.frame.drawingContext); if (geometry !== null) geometries.push(geometry) }
      paintDrawings(this.drawingContext, geometries, this.preview?.id ?? drawingState.selectedId, { theme: this.renderOptions.theme, bounds: g, formatPrice: this.drawingPriceFormat(), imageRenderer: this.drawingImages, onInvalidate: this.invalidateDrawings })
      // Labels above every line, the person's drawings included (layer.ts has the full order).
      this.paintLayerLabels(this.drawingContext)
      if (this.disposed) return
      this.drawingDirty = false; this.counters.drawingPaints++
    }
    this.placeKeyboardCursor(this.frame)
    if (this.cursorDirty) {
      this.cursorContext.setTransform(this.canvas.width / this.width, 0, 0, this.canvas.height / this.height, 0, 0)
      this.cursorContext.clearRect(0, 0, this.width, this.height)
      const crosshair = this.crosshairPoint(this.frame)
      if (crosshair !== null) { for (const [i, pane] of this.frame.panes.entries()) {
        const local = crosshair.y === null ? undefined : crosshair.y - pane.top
        const inside = local !== undefined && local >= 0 && local < pane.height
        this.cursorContext.save(); this.cursorContext.translate(0, pane.top)
        paintEngineCursor(this.cursorContext, pane.frame, crosshair.x, {
          ...this.renderOptions,
          formatPrice: i === 0 ? this.priceLabel(pane.scale) : pane.scale.label,
          showTimeAxis: i === this.frame.panes.length - 1,
          ...(local === undefined ? {} : { cursorY: inside ? local : null, cursorPrice: inside ? pane.scale.value(local) : null })
        })
        this.cursorContext.restore()
      } }
      // The legend is always there: the latest bar at rest, the bar under the pointer while it is over the plot.
      // Each pane has its own legend; the price pane's reads real prices even when the axis shows percentages or a log scale.
      for (const pane of this.frame.panes) {
        this.cursorContext.save(); this.cursorContext.translate(0, pane.top)
        paintEngineLegend(this.cursorContext, pane.frame, crosshair === null ? null : crosshair.x, this.renderOptions)
        this.cursorContext.restore()
      }
      this.cursorContext.save(); this.cursorContext.translate(0, this.frame.panes[0].top)
      this.paintMeasure(this.cursorContext, this.frame)
      this.cursorContext.restore()
      this.cursorContext.save(); this.cursorContext.translate(0, this.frame.panes[0].top)
      if (this.lastCaption !== '') paintEngineLastCaption(this.cursorContext, this.frame.panes[0].frame, this.lastCaption, this.renderOptions)
      this.cursorContext.restore()
      this.cursorDirty = false; this.counters.cursorPaints++
      // Only the pointer (or keyboard) crosshair is told, never one that is only mirrored.
      const own = this.cursorX === null || crosshair === null ? null : this.frame.inspect(crosshair.x)
      this.onInspect?.(own)
      const told = own === null ? null : own.timestamp
      if (told !== this.lastTold) {
        this.lastTold = told
        for (const listener of [...this.crosshairListeners]) { try { listener(told) } catch (error) { console.warn('[super-chart] Crosshair observer failed', error) } }
      }
    }
    if (this.disposed || this.frame === null) return
    this.counters.frames++; this.counters.lastFrameMs = this.win.performance.now() - started
    if (this.counters.firstDataFrameMs === 0 && this.frame.snapshot.bars.length > 0) this.counters.firstDataFrameMs = this.counters.lastFrameMs
    this.counters.maxFrameMs = Math.max(this.counters.maxFrameMs, this.counters.lastFrameMs)
    if (repainted) this.scheduleDescription()
    if (repainted) for (const listener of [...this.frameListeners]) { try { listener() } catch (error) { console.warn('[super-chart] Frame observer failed', error) } }
  }
}

/** Index of the bar with this timestamp, or of the nearest earlier one; bars are in time order. */
function barPosition (bars: ReadonlyArray<Readonly<MarketBar>>, timestamp: number): number {
  let low = 0, high = bars.length - 1
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (bars[middle].timestamp <= timestamp) low = middle; else high = middle - 1
  }
  return low
}
