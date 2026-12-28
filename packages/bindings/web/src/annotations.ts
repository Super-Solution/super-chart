import {
  ANNOTATION_TEMPLATE_LIMITS, ANNOTATION_TEMPLATE_NAME, BUILT_IN_ANNOTATION_TEMPLATES,
  axisStrip, derivePrecision, ENGINE_RENDER_THEMES,
  DEFAULT_DRAW_IN, drawInBox, drawInCorners, drawInEaseOut, drawInLine, drawInMarkerScale, drawInPolyline, drawInWords, resolveDrawIn,
  type AnnotationFigure, type AnnotationHandle, type AnnotationParams, type AnnotationTemplate, type EngineFrame, type ProjectedAnchor
} from '@supersolutions/super-chart-core'
import type { EngineLayer } from './layer'
import { colors, CANVAS_FONT, CANVAS_LABEL_FONT, type ThemeName } from './tokens'
export type {
  AnnotationFigure, AnnotationHandle, AnnotationLineFigure, AnnotationMarkerFigure, AnnotationParams, AnnotationPoint, AnnotationPolylineFigure,
  AnnotationRectFigure, AnnotationTemplate, AnnotationTemplateInput, AnnotationTextFigure, ProjectedAnchor
} from '@supersolutions/super-chart-core'
export { ANNOTATION_TEMPLATE_LIMITS, BUILT_IN_ANNOTATION_TEMPLATES, DEFAULT_FIBONACCI_LEVELS } from '@supersolutions/super-chart-core'
export { attachAnnotationIntents, ANNOTATION_INTENT_REACH } from './annotationIntents'
export type { AnnotationIntentEvent, AnnotationIntentOptions } from './annotationIntents'
export { attachAnnotationFocus } from './annotationFocus'
export type { AnnotationFocusOptions } from './annotationFocus'

export type EngineAnnotationTone = 'bull' | 'bear' | 'neutral' | 'accent'
/** The kinds the layer paints itself. Any other `kind` names a template: the built-in `trend`, `ray`, `fibonacci`, `plan`, or one the host registers. */
export type EngineAnnotationKind = 'level' | 'zone' | 'marker'
export type EngineAnnotationTheme = ThemeName
export interface EngineAnnotationAnchor { readonly time: number, readonly price?: number }
export interface EngineAnnotationSpec {
  readonly key: string
  readonly kind: EngineAnnotationKind | (string & Record<never, never>)
  readonly anchors: readonly EngineAnnotationAnchor[]
  readonly text?: string
  readonly tone?: EngineAnnotationTone
  readonly color?: string
  /** Options for a template (for example `{ extend: 'right' }` on a `trend`). Scalar values only. */
  readonly params?: AnnotationParams
  /**
   * A mark the person may drag: a `level` up and down, a `marker` anywhere, any other kind by each of its anchors (not
   * an `event`, or another template without prices). The chart never moves it: dragging only reports intent through `attachAnnotationIntents`, and
   * the host decides (validates, sends an order, then calls `setAnnotations`).
   */
  readonly draggable?: boolean
  /** How opaque the mark draws, its words included: 0 to 1. Default 1. Focus dimming multiplies it. */
  readonly opacity?: number
  /** Which mark keeps its label when there is not room for all: higher first. Default 0; equals keep their order. */
  readonly priority?: number
  /** False leaves the mark's prices off the price axis. Default true. */
  readonly axisTag?: boolean
  /** True widens the automatic price scale so the mark's prices are in view. A hand-set range is left alone. Default false. */
  readonly autoscale?: boolean
  /**
   * Who put the mark there. `assistant` (the default) draws dashed, with a violet chip and diamond; `user` draws solid,
   * with a plain chip in the mark's colour, so a person's own marks never read as the assistant's.
   */
  readonly author?: 'assistant' | 'user'
  /**
   * Marks that belong together (one step of an analysis, one trade plan). Focusing a group lights all of its marks at once,
   * and `setLeadGroup` lets the newest group read first. Same limits as a key.
   */
  readonly group?: string
}
/** What the chart lights up: marks by key, whole groups, or both. Everything else dims by `focusDim`. */
export interface EngineAnnotationFocus { readonly keys?: readonly string[], readonly groups?: readonly string[] }
/** The mark under the pointer, from `hitTest`. */
export interface EngineAnnotationHit { readonly id: string, readonly layer: string, readonly key: string, readonly group?: string }
export type EngineAnnotationRejectCode = 'bad_anchor' | 'out_of_range' | 'unknown_kind' | 'duplicate_key' | 'bad_key' | 'bad_style' | 'symbol_mismatch'
export interface EngineAnnotationRejection { readonly key: string, readonly code: EngineAnnotationRejectCode }
export interface EngineSetAnnotationsResult {
  readonly applied: readonly string[]
  readonly rejected: readonly EngineAnnotationRejection[]
}
export interface EngineAnnotationBounds { readonly left: number, readonly right: number, readonly top: number, readonly bottom: number }
export interface EngineAnnotationPoint { readonly x: number, readonly y: number }
export interface EngineAnnotationRectangle { readonly x: number, readonly y: number, readonly width: number, readonly height: number }
export interface EngineProjectedAnnotation {
  readonly id: string
  readonly layer: string
  readonly spec: EngineAnnotationSpec
  readonly color: string
  readonly status: 'visible' | 'offscreen' | 'unprojectable' | 'no-data'
  readonly point?: EngineAnnotationPoint
  readonly rect?: EngineAnnotationRectangle
  /** For a template kind: the figures its template produced for this frame, in pixel space. */
  readonly figures?: readonly AnnotationFigure[]
  /** For a draggable mark other than a `level`: where each anchor is picked up. */
  readonly handles?: ReadonlyArray<AnnotationHandle & { readonly anchor: number }>
}
/** A draggable mark under the pointer, from `hitTestHandle`. */
export interface EngineAnnotationHandleHit extends EngineAnnotationHit {
  /** Which of the spec's anchors was picked up. */
  readonly anchor: number
  /** What moving it may change: `price` alone for a level, else time and price. */
  readonly axis: 'price' | 'both'
  readonly time: number
  readonly price: number
}
export interface EngineAnnotationSnapshot {
  readonly version: number
  readonly symbol: string | null
  readonly bounds: EngineAnnotationBounds | null
  readonly annotations: readonly EngineProjectedAnnotation[]
}
/** A stretch of time, and optionally of price, that the chart can mark without a stored annotation. Times are milliseconds. */
export interface EngineAnnotationRange { readonly from: number, readonly to: number, readonly low?: number, readonly high?: number }
/** Where an annotation sits and whether the current view shows it. Prices are present when every anchor has one. */
export interface EngineAnnotationSpan extends EngineAnnotationRange { readonly status: EngineProjectedAnnotation['status'] }
export interface EngineAnnotationsOptions {
  /** Use a stable market identity, including venue/network when tickers collide. */
  symbol: string | null
  theme?: EngineAnnotationTheme
  font?: string
  /** Decimals for the exact price tags on the axis (the symbol's precision). Default: derived from the bars. */
  pricePrecision?: number
  /** Request a paint only: changed annotations reuse the latest frame geometry. */
  onChange?: () => void
  /**
   * How opaque every other mark stays while something is focused (a hovered mark, a sentence's link, a range): 0 to 1.
   * Default 0.22. 1 turns dimming off, so focus only adds the glow.
   */
  focusDim?: number
  /** How opaque the marks outside the lead group stay (`setLeadGroup`), while nothing is focused: 0 to 1. Default 0.55. */
  leadDim?: number
  /** How marks passed with `setAnnotations(..., { animate: true })` draw in. */
  drawIn?: EngineAnnotationDrawIn
}
/**
 * The draw-in of new marks, as a hand would draw them: a band grows from its first anchor's corner to the opposite one, a
 * level runs out both ways from its anchor, a line runs from its first anchor to its second, a marker pops, and words
 * fade in as the shape lands. A glowing tip rides the growing edge. Reduced motion shows marks at once.
 */
export interface EngineAnnotationDrawIn {
  /** Milliseconds one mark takes. Default 560. */
  readonly duration?: number
  /** Milliseconds between the starts of marks in one call. Default 160. */
  readonly stagger?: number
}

/** Explicit host-resource bounds. Exceeding a document bound leaves its previous contents intact. */
export const ENGINE_ANNOTATION_LIMITS = Object.freeze({ scopes: 16, layersPerScope: 32, entriesPerLayer: 1024, entriesPerScope: 2048, keyLength: 128, symbolLength: 256, textLength: 2048, colorLength: 128 })
/** How wide a label is once there is no room for its words. */
const DOT_WIDTH = 14
const EMPTY_SPECS: readonly EngineAnnotationSpec[] = Object.freeze([])
const KINDS: readonly string[] = ['level', 'zone', 'marker']
const TONES: readonly EngineAnnotationTone[] = ['bull', 'bear', 'neutral', 'accent']
type Layers = Map<string, readonly EngineAnnotationSpec[]>

function named (value: unknown, limit: number, name: string): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > limit) throw new TypeError(`Invalid annotation ${name}`)
  return value
}
function scope (value: unknown): string | null {
  return value === null ? null : named(value, ENGINE_ANNOTATION_LIMITS.symbolLength, 'symbol')
}
function theme (value: unknown): EngineAnnotationTheme {
  if (typeof value !== 'string' || !(ENGINE_RENDER_THEMES as readonly string[]).includes(value)) throw new TypeError('Invalid annotation theme')
  return value as EngineAnnotationTheme
}
function annotationId (layer: string, key: string): string {
  // Escape each part separately; a colon in a host key cannot collide with another layer.
  return `sc:ann:${encodeURIComponent(layer)}:${encodeURIComponent(key)}`
}
function copiedParams (value: unknown): AnnotationParams | null | undefined {
  if (value === undefined) return undefined
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const entries = Object.entries(value as Record<string, unknown>)
  if (entries.length > ANNOTATION_TEMPLATE_LIMITS.params) return null
  const copy: Record<string, number | string | boolean> = {}
  for (const [key, item] of entries) {
    if (key.length === 0 || key.length > ANNOTATION_TEMPLATE_LIMITS.paramKeyLength || key === '__proto__') return null
    if (typeof item === 'number' ? !Number.isFinite(item) : typeof item === 'string' ? item.length > ANNOTATION_TEMPLATE_LIMITS.paramStringLength : typeof item !== 'boolean') return null
    copy[key] = item as number | string | boolean
  }
  return Object.freeze(copy)
}
function sameParams (a: AnnotationParams | undefined, b: AnnotationParams | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key])
}
function copiedSpec (value: EngineAnnotationSpec, templates: ReadonlyMap<string, AnnotationTemplate>): { spec: EngineAnnotationSpec } | { code: EngineAnnotationRejectCode } {
  if (value === null || typeof value !== 'object') return { code: 'bad_anchor' }
  if (typeof value.key !== 'string' || value.key.trim().length === 0 || value.key.length > ENGINE_ANNOTATION_LIMITS.keyLength) return { code: 'bad_key' }
  const template = KINDS.includes(value.kind) ? undefined : templates.get(value.kind)
  if (template === undefined && !KINDS.includes(value.kind)) return { code: 'unknown_kind' }
  const count = template !== undefined ? template.anchors : value.kind === 'zone' ? 2 : 1
  if (!Array.isArray(value.anchors) || value.anchors.length < count) return { code: 'bad_anchor' }
  const anchors: EngineAnnotationAnchor[] = []
  for (let i = 0; i < count; i++) {
    const anchor = value.anchors[i]
    const unpriced = template?.priceless === true && anchor?.price === undefined
    if (anchor === null || typeof anchor !== 'object' || typeof anchor.time !== 'number' || !Number.isFinite(anchor.time) || (!unpriced && typeof anchor.price !== 'number')) return { code: 'bad_anchor' }
    if (Math.abs(anchor.time) > 8.64e15 || (!unpriced && !Number.isFinite(anchor.price))) return { code: 'out_of_range' }
    anchors.push(Object.freeze(unpriced ? { time: anchor.time } : { time: anchor.time, price: anchor.price }))
  }
  if (count === 2 && anchors[0].time === anchors[1].time && anchors[0].price === anchors[1].price) return { code: 'out_of_range' }
  const params = copiedParams(value.params)
  if (params === null) return { code: 'bad_style' }
  if (value.draggable !== undefined && (typeof value.draggable !== 'boolean' || (value.draggable && template?.priceless === true))) return { code: 'bad_style' }
  if (value.opacity !== undefined && !(typeof value.opacity === 'number' && value.opacity >= 0 && value.opacity <= 1)) return { code: 'bad_style' }
  if (value.priority !== undefined && !Number.isFinite(value.priority)) return { code: 'bad_style' }
  if ((value.axisTag !== undefined && typeof value.axisTag !== 'boolean') || (value.autoscale !== undefined && typeof value.autoscale !== 'boolean')) return { code: 'bad_style' }
  if (value.author !== undefined && value.author !== 'assistant' && value.author !== 'user') return { code: 'bad_style' }
  if (value.group !== undefined && (typeof value.group !== 'string' || value.group.trim().length === 0 || value.group.length > ENGINE_ANNOTATION_LIMITS.keyLength)) return { code: 'bad_style' }
  if ((value.text !== undefined && (typeof value.text !== 'string' || value.text.length > ENGINE_ANNOTATION_LIMITS.textLength)) ||
      (value.tone !== undefined && !TONES.includes(value.tone)) ||
      (value.color !== undefined && (typeof value.color !== 'string' || value.color.trim().length === 0 || value.color.length > ENGINE_ANNOTATION_LIMITS.colorLength))) return { code: 'bad_style' }
  return {
    spec: Object.freeze({
      key: value.key,
      kind: value.kind,
      anchors: Object.freeze(anchors),
      ...(value.text !== undefined ? { text: value.text } : {}),
      ...(value.tone !== undefined ? { tone: value.tone } : {}),
      ...(value.color !== undefined ? { color: value.color } : {}),
      ...(params !== undefined ? { params } : {}),
      ...(value.draggable === true ? { draggable: true } : {}),
      ...(value.opacity !== undefined ? { opacity: value.opacity } : {}),
      ...(value.priority !== undefined ? { priority: value.priority } : {}),
      ...(value.axisTag !== undefined ? { axisTag: value.axisTag } : {}),
      ...(value.autoscale === true ? { autoscale: true } : {}),
      ...(value.author !== undefined ? { author: value.author } : {}),
      ...(value.group !== undefined ? { group: value.group } : {})
    })
  }
}
function sameSpec (a: EngineAnnotationSpec, b: EngineAnnotationSpec): boolean {
  return a.key === b.key && a.kind === b.kind && a.text === b.text && a.tone === b.tone && a.color === b.color && sameParams(a.params, b.params) && a.draggable === b.draggable && a.group === b.group &&
    a.opacity === b.opacity && a.priority === b.priority && a.axisTag === b.axisTag && a.autoscale === b.autoscale && a.author === b.author &&
    a.anchors.length === b.anchors.length && a.anchors.every((anchor, i) => anchor.time === b.anchors[i].time && anchor.price === b.anchors[i].price)
}
function opacity (value: unknown, fallback: number, name: string): number {
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) throw new RangeError(`Annotation ${name} must be a number from 0 to 1`)
  return value
}
const clamp01 = (value: number): number => Math.max(0, Math.min(1, value))
const nowMs = (): number => typeof performance !== 'undefined' ? performance.now() : Date.now()
/** Distance from a point to a segment, in pixels. */
function segmentDistance (px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}
function resolveColor (spec: EngineAnnotationSpec, currentTheme: EngineAnnotationTheme): string {
  if (spec.color !== undefined) return spec.color
  const palette = colors(currentTheme)
  return spec.tone === 'bull' ? palette.up : spec.tone === 'bear' ? palette.down : spec.tone === 'accent' ? palette.violet : palette.inkMuted
}
/** A zone's translucent band; candles stay readable through it. */
function zoneFill (spec: EngineAnnotationSpec, currentTheme: EngineAnnotationTheme): string {
  const palette = colors(currentTheme)
  return spec.tone === 'bull' ? palette.upZone : spec.tone === 'bear' ? palette.downZone : spec.tone === 'accent' ? palette.violetZone : palette.inkWash
}
function diamond (context: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  context.beginPath(); context.moveTo(x, y - r); context.lineTo(x + r, y); context.lineTo(x, y + r); context.lineTo(x - r, y); context.closePath(); context.fill()
}
const EMPTY_PARAMS: AnnotationParams = Object.freeze({})
/** The assistant's marks are dashed, so they never pass for the person's own; a person's marks are solid. */
const markDash = (spec: EngineAnnotationSpec): number[] => spec.author === 'user' ? [] : [4, 3]
const finiteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 1e7
const pointOk = (point: unknown): boolean => point !== null && typeof point === 'object' && finiteNumber((point as { x?: unknown }).x) && finiteNumber((point as { y?: unknown }).y)
/** Copies what a template returned and drops what cannot be painted. Null when the whole return is unusable. */
function sanitizeFigures (raw: unknown): readonly AnnotationFigure[] | null {
  if (!Array.isArray(raw) || raw.length > ANNOTATION_TEMPLATE_LIMITS.figures) return null
  const out: AnnotationFigure[] = []
  const tones: readonly unknown[] = TONES
  for (const item of raw as unknown[]) {
    if (item === null || typeof item !== 'object') continue
    const figure = item as Record<string, unknown>
    const stroked = (width: unknown): width is number => typeof width === 'number' && width >= 0.5 && width <= 8
    const paintStyle = {
      ...(typeof figure.color === 'string' && figure.color.length > 0 && figure.color.length <= ENGINE_ANNOTATION_LIMITS.colorLength ? { color: figure.color } : {}),
      ...(tones.includes(figure.tone) ? { tone: figure.tone as EngineAnnotationTone } : {}),
      ...(figure.dash === 'solid' ? { dash: 'solid' as const } : Array.isArray(figure.dash) && figure.dash.length <= 4 && figure.dash.every(part => typeof part === 'number' && part >= 0 && part <= 64) ? { dash: Object.freeze([...figure.dash] as number[]) } : {})
    }
    const style = { ...paintStyle, ...(stroked(figure.width) ? { width: figure.width } : {}) }
    const fill = typeof figure.fillOpacity === 'number' && figure.fillOpacity >= 0 && figure.fillOpacity <= 1 ? { fillOpacity: figure.fillOpacity } : {}
    const stroke = figure.stroke === false ? { stroke: false } : {}
    if (figure.type === 'line' && pointOk(figure.from) && pointOk(figure.to)) {
      const from = figure.from as { x: number, y: number }, to = figure.to as { x: number, y: number }
      out.push(Object.freeze({ type: 'line', from: Object.freeze({ x: from.x, y: from.y }), to: Object.freeze({ x: to.x, y: to.y }), ...(figure.extend === 'right' || figure.extend === 'both' ? { extend: figure.extend } : {}), ...style }))
    } else if (figure.type === 'rect' && [figure.x, figure.y, figure.width, figure.height].every(finiteNumber) && (figure.width as number) >= 0 && (figure.height as number) >= 0) {
      out.push(Object.freeze({ type: 'rect', x: figure.x as number, y: figure.y as number, width: figure.width as number, height: figure.height as number, ...fill, ...stroke, ...paintStyle, ...(stroked(figure.strokeWidth) ? { strokeWidth: figure.strokeWidth } : {}) }))
    } else if (figure.type === 'polyline' && Array.isArray(figure.points) && figure.points.length >= 2 && figure.points.length <= ANNOTATION_TEMPLATE_LIMITS.polylinePoints && figure.points.every(pointOk)) {
      out.push(Object.freeze({ type: 'polyline', points: Object.freeze((figure.points as Array<{ x: number, y: number }>).map(point => Object.freeze({ x: point.x, y: point.y }))), ...(figure.closed === true ? { closed: true } : {}), ...fill, ...stroke, ...style }))
    } else if (figure.type === 'marker' && finiteNumber(figure.x) && finiteNumber(figure.y)) {
      const shapes: readonly unknown[] = ['diamond', 'circle', 'triangle-up', 'triangle-down']
      out.push(Object.freeze({ type: 'marker', x: figure.x, y: figure.y, ...(shapes.includes(figure.shape) ? { shape: figure.shape as 'diamond' } : {}), ...(typeof figure.size === 'number' && figure.size >= 2 && figure.size <= 16 ? { size: figure.size } : {}), ...style }))
    } else if (figure.type === 'text' && finiteNumber(figure.x) && finiteNumber(figure.y) && typeof figure.text === 'string' && figure.text.length > 0) {
      out.push(Object.freeze({ type: 'text', x: figure.x, y: figure.y, text: figure.text.slice(0, ANNOTATION_TEMPLATE_LIMITS.textLength), ...(figure.align === 'right' || figure.align === 'center' ? { align: figure.align } : {}), ...(typeof figure.color === 'string' && figure.color.length > 0 && figure.color.length <= ENGINE_ANNOTATION_LIMITS.colorLength ? { color: figure.color } : {}) }))
    }
  }
  return Object.freeze(out)
}
function figureTouches (figure: AnnotationFigure, bounds: EngineAnnotationBounds): boolean {
  if (figure.type === 'line') {
    if (figure.extend !== undefined) return true
    return Math.max(figure.from.x, figure.to.x) >= bounds.left && Math.min(figure.from.x, figure.to.x) <= bounds.right && Math.max(figure.from.y, figure.to.y) >= bounds.top && Math.min(figure.from.y, figure.to.y) <= bounds.bottom
  }
  if (figure.type === 'rect') return figure.x + figure.width >= bounds.left && figure.x <= bounds.right && figure.y + figure.height >= bounds.top && figure.y <= bounds.bottom
  if (figure.type === 'polyline') {
    const xs = figure.points.map(point => point.x), ys = figure.points.map(point => point.y)
    return Math.max(...xs) >= bounds.left && Math.min(...xs) <= bounds.right && Math.max(...ys) >= bounds.top && Math.min(...ys) <= bounds.bottom
  }
  return figure.x >= bounds.left && figure.x <= bounds.right && figure.y >= bounds.top && figure.y <= bounds.bottom
}
function result (applied: string[], rejected: EngineAnnotationRejection[]): EngineSetAnnotationsResult {
  return Object.freeze({ applied: Object.freeze(applied), rejected: Object.freeze(rejected.map(item => Object.freeze(item))) })
}

/**
 * Host/AI annotations are retained separately from user drawings and never enter
 * their selection or undo history. Layer replacement is keyed and scope-local.
 * Malformed individual entries are rejected; as in the existing annotation API,
 * only accepted keys remain after replacement. Duplicate keys keep the first.
 *
 * Time anchors interpolate on the engine's loaded category timeline, including
 * explicit times outside loaded history. Lines span the price pane; zones and
 * markers are clipped there. They do not expand the candle/indicator price scale.
 * This is an owned annotation contract, not arbitrary upstream overlay support.
 */
export class EngineAnnotations implements EngineLayer {
  private readonly scopes = new Map<string, Layers>()
  private readonly templates = new Map<string, AnnotationTemplate>(BUILT_IN_ANNOTATION_TEMPLATES.map(template => [template.name, template]))
  private readonly onChange: (() => void) | undefined
  private readonly font: string
  private pricePrecision: number | undefined
  private symbol: string | null
  private currentTheme: EngineAnnotationTheme
  private frame: EngineFrame | null = null
  private ghost: { id: string, price: number, anchor: number, time: number | undefined } | null = null
  /** Where each collapsed label's dot sits, so the pointer stays on its mark after the whole label opens. */
  private dots = new Map<string, { id: string, left: number, right: number, top: number, bottom: number }>()
  private emphasis: { keys: ReadonlySet<string>, groups: ReadonlySet<string>, layer: string | undefined } | null = null
  private lead: { group: string, layer: string | undefined } | null = null
  private focusDim: number
  private leadDim: number
  /** The opacity of the mark being painted; tone and figure colours reapply it. */
  private paintAlpha = 1
  /** Where each label chip landed in the last paint, so a pointer over a label finds its mark. */
  private labelBoxes: Array<{ id: string, left: number, right: number, top: number, bottom: number }> = []
  /** Marks drawing in: when each starts, by id. */
  private readonly entering = new Map<string, number>()
  private drawIn: { duration: number, stagger: number }
  private animationFrame: number | null = null
  /** The growing tips of the marks drawing in, collected while painting. */
  private tips: Array<{ x: number, y: number, color: string }> = []
  private range: EngineAnnotationRange | null = null
  private version = 0
  private disposed = false
  private snapshot: EngineAnnotationSnapshot

  constructor (options: EngineAnnotationsOptions) {
    this.symbol = scope(options.symbol)
    this.currentTheme = theme(options.theme ?? 'dark')
    this.font = options.font === undefined ? CANVAS_LABEL_FONT : named(options.font, 256, 'font')
    if (options.pricePrecision !== undefined && !(Number.isInteger(options.pricePrecision) && options.pricePrecision >= 0 && options.pricePrecision <= 20)) throw new RangeError('Annotation price precision must be an integer from 0 to 20')
    this.pricePrecision = options.pricePrecision
    this.onChange = options.onChange
    this.focusDim = opacity(options.focusDim, 0.22, 'focusDim')
    this.leadDim = opacity(options.leadDim, 0.55, 'leadDim')
    this.drawIn = resolveDrawIn(options.drawIn, DEFAULT_DRAW_IN)
    this.snapshot = Object.freeze({ version: 0, symbol: this.symbol, bounds: null, annotations: Object.freeze([]) })
  }

  /** Null hides all annotations during async loading. A new scope needs a fresh frame. */
  setScope (symbol: string | null): void {
    this.assertLive()
    const next = scope(symbol)
    if (next === this.symbol) return
    this.symbol = next; this.frame = null; this.changed()
  }

  /** Decimals for the exact price tags; undefined derives them from the loaded bars again. */
  setPricePrecision (value: number | undefined): void {
    this.assertLive()
    if (value !== undefined && !(Number.isInteger(value) && value >= 0 && value <= 20)) throw new RangeError('Annotation price precision must be an integer from 0 to 20')
    if (value === this.pricePrecision) return
    this.pricePrecision = value; this.changed()
  }

  setTheme (value: EngineAnnotationTheme): void {
    this.assertLive()
    const next = theme(value)
    if (next === this.currentTheme) return
    this.currentTheme = next; this.changed()
  }

  /**
   * Adds a template kind to this layer, the owned equivalent of registering an upstream overlay.
   * Returns a function that removes it again: specs already stored under that kind stay, project as
   * `unprojectable` and paint nothing until the kind is registered again. Names are per layer, may not
   * reuse `level`, `zone`, `marker` or a template already registered, and never reach another layer.
   * Anything that can call `setAnnotations` on this layer (including a chat plugin's agent) can select it.
   */
  registerTemplate (template: AnnotationTemplate): () => void {
    this.assertLive()
    if (template === null || typeof template !== 'object') throw new TypeError('Annotation template must be an object')
    const { name, anchors, create, axisTags, priceless, prices, handle } = template
    if (typeof name !== 'string' || name.length > ANNOTATION_TEMPLATE_LIMITS.nameLength || !ANNOTATION_TEMPLATE_NAME.test(name)) throw new TypeError('Annotation template name must be lowercase letters, digits and "-" starting with a letter, up to 48 characters')
    if (KINDS.includes(name)) throw new RangeError(`Annotation kind "${name}" is built in`)
    if (this.templates.has(name)) throw new RangeError(`Annotation template "${name}" is already registered`)
    if (!Number.isInteger(anchors) || anchors < 1 || anchors > ANNOTATION_TEMPLATE_LIMITS.anchors) throw new RangeError('Annotation template anchors must be an integer from 1 to 8')
    if (typeof create !== 'function') throw new TypeError('Annotation template needs a create function')
    if (axisTags !== undefined && (!Array.isArray(axisTags) || axisTags.some(index => !Number.isInteger(index) || index < 0 || index >= anchors))) throw new RangeError('Annotation template axisTags must be anchor indices')
    if ((prices !== undefined && typeof prices !== 'function') || (handle !== undefined && typeof handle !== 'function')) throw new TypeError('Annotation template prices and handle must be functions')
    const stored = Object.freeze({
      name,
      anchors,
      create,
      ...(axisTags !== undefined ? { axisTags: Object.freeze([...axisTags]) } : {}),
      ...(priceless === true ? { priceless: true } : {}),
      ...(prices !== undefined ? { prices } : {}),
      ...(handle !== undefined ? { handle } : {})
    })
    this.templates.set(name, stored); this.changed()
    return () => { if (this.templates.get(name) === stored) { this.templates.delete(name); if (!this.disposed) this.changed() } }
  }

  /** Every kind this layer accepts: the three it paints itself, then each template by name. */
  listKinds (): readonly string[] { return Object.freeze([...KINDS, ...this.templates.keys()]) }

  /**
   * Replaces a layer's marks. With `animate`, the marks whose keys are new to the layer draw in (see `drawIn`), one after
   * another in the order given; marks that stay or change are not redrawn.
   */
  setAnnotations (layer: string, specs: readonly EngineAnnotationSpec[], options: { symbol?: string, animate?: boolean } = {}): EngineSetAnnotationsResult {
    this.assertLive()
    named(layer, ENGINE_ANNOTATION_LIMITS.keyLength, 'layer')
    if (!Array.isArray(specs) || specs.length > ENGINE_ANNOTATION_LIMITS.entriesPerLayer) throw new RangeError('Annotation layer document exceeds its bound')
    const requested = options.symbol === undefined ? this.symbol : scope(options.symbol)
    const keyOf = (spec: EngineAnnotationSpec): string => spec !== null && typeof spec === 'object' && typeof spec.key === 'string' ? spec.key : ''
    if (this.symbol === null || requested !== this.symbol) return result([], specs.map(spec => ({ key: keyOf(spec), code: 'symbol_mismatch' })))
    const priorLayers = this.scopes.get(this.symbol)
    const old = priorLayers?.get(layer) ?? EMPTY_SPECS
    const priorByKey = new Map(old.map(spec => [spec.key, spec]))
    const seen = new Set<string>(), next: EngineAnnotationSpec[] = [], applied: string[] = [], rejected: EngineAnnotationRejection[] = []
    for (const value of specs) {
      const key = keyOf(value)
      if (seen.has(key)) { rejected.push({ key, code: 'duplicate_key' }); continue }
      seen.add(key)
      const copied = copiedSpec(value, this.templates)
      if ('code' in copied) { rejected.push({ key, code: copied.code }); continue }
      const previous = priorByKey.get(key)
      next.push(previous !== undefined && sameSpec(previous, copied.spec) ? previous : copied.spec)
      applied.push(annotationId(layer, key))
    }
    if (old.length === next.length && old.every((spec, i) => spec === next[i])) return result(applied, rejected)
    if (options.animate === true && !this.reducedMotion()) {
      const start = nowMs()
      let index = 0
      for (const spec of next) if (!priorByKey.has(spec.key)) this.entering.set(annotationId(layer, spec.key), start + index++ * this.drawIn.stagger)
    }
    if (next.length > 0) {
      if (priorLayers === undefined && this.scopes.size >= ENGINE_ANNOTATION_LIMITS.scopes) throw new RangeError('Annotation scope limit reached; clear an unused scope')
      if (!priorLayers?.has(layer) && (priorLayers?.size ?? 0) >= ENGINE_ANNOTATION_LIMITS.layersPerScope) throw new RangeError('Annotation layer limit reached')
      let count = next.length
      for (const [name, entries] of priorLayers ?? []) if (name !== layer) count += entries.length
      if (count > ENGINE_ANNOTATION_LIMITS.entriesPerScope) throw new RangeError('Annotation scope entry limit reached')
      const layers = priorLayers ?? new Map<string, readonly EngineAnnotationSpec[]>()
      layers.set(layer, Object.freeze(next)); this.scopes.set(this.symbol, layers)
    } else if (priorLayers !== undefined) {
      priorLayers.delete(layer)
      if (priorLayers.size === 0) this.scopes.delete(this.symbol)
    }
    this.changed()
    return result(applied, rejected)
  }

  getAnnotations (layer?: string): readonly EngineAnnotationSpec[] {
    if (layer !== undefined) named(layer, ENGINE_ANNOTATION_LIMITS.keyLength, 'layer')
    const layers = this.symbol === null ? undefined : this.scopes.get(this.symbol)
    return layer === undefined ? Object.freeze([...(layers?.values() ?? [])].flat()) : layers?.get(layer) ?? EMPTY_SPECS
  }

  clearAnnotations (layer: string): void {
    this.assertLive(); named(layer, ENGINE_ANNOTATION_LIMITS.keyLength, 'layer')
    const layers = this.symbol === null ? undefined : this.scopes.get(this.symbol)
    if (layers === undefined || !layers.delete(layer)) return
    if (layers.size === 0) this.scopes.delete(this.symbol!)
    this.changed()
  }

  /** Releases retained layers for one symbol without evicting any other symbol. */
  clearScope (symbol: string | null = this.symbol): void {
    this.assertLive()
    const key = scope(symbol)
    if (key === null || !this.scopes.delete(key)) return
    if (key === this.symbol) this.changed()
  }

  readonly getSnapshot = (): EngineAnnotationSnapshot => this.snapshot

  update (frame: EngineFrame): void {
    if (this.disposed) return
    this.frame = this.symbol === null ? null : frame
    this.project()
  }

  /** Shapes on the main canvas: bands, dashed lines and markers. Their words come later, above every line. */
  paint (context: CanvasRenderingContext2D): void {
    const { bounds, annotations } = this.snapshot
    if (this.disposed || bounds === null || !annotations.some(item => item.status === 'visible')) return
    context.save()
    try {
      context.globalCompositeOperation = 'source-over'; context.globalAlpha = 1
      context.beginPath(); context.rect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top); context.clip()
      context.lineWidth = 1.5
      // Focused marks paint last, so a dimmed band never washes over the one being read.
      const tips: typeof this.tips = []
      this.tips = tips
      const ordered = this.paintOrder(annotations)
      for (const annotation of ordered) {
        if (annotation.status !== 'visible') continue
        const progress = this.entryProgress(annotation)
        if (progress <= 0) continue
        this.paintAlpha = this.alphaOf(annotation)
        this.paintShape(context, annotation, bounds, this.isEmphasised(annotation), progress, tips)
      }
      // The points a draggable mark is picked up by, above every shape.
      context.setLineDash([]); context.lineWidth = 1.5
      for (const annotation of ordered) {
        if (annotation.handles === undefined || this.entryProgress(annotation) < 1) continue
        this.paintAlpha = this.alphaOf(annotation)
        const tone = this.applyTone(context, annotation)
        for (const handle of annotation.handles) {
          context.fillStyle = colors(this.currentTheme).surface; context.strokeStyle = tone
          context.beginPath(); context.arc(handle.x, handle.y, 3.5, 0, Math.PI * 2); context.fill(); context.stroke()
        }
      }
      this.paintAlpha = 1; context.globalAlpha = 1
      this.paintTips(context, tips)
      this.scheduleDrawIn()
      this.paintRange(context, bounds)
      this.paintGhost(context, bounds)
    } finally { context.restore() }
  }

  private paintShape (context: CanvasRenderingContext2D, annotation: EngineProjectedAnnotation, bounds: EngineAnnotationBounds, emphasised: boolean, progress: number, tips: Array<{ x: number, y: number, color: string }>): void {
    const tone = this.applyTone(context, annotation)
    if (emphasised) { context.shadowColor = colors(this.currentTheme).violet; context.shadowBlur = 10; context.lineWidth = 3 }
    context.setLineDash(markDash(annotation.spec))
    if (annotation.figures !== undefined) {
      this.paintFigures(context, annotation, bounds, emphasised, progress)
    } else if (annotation.spec.kind === 'level' && annotation.point !== undefined) {
      const y = Math.round(annotation.point.y) + 0.5
      // Drawing in, the line runs out both ways from where it was placed.
      const e = drawInEaseOut(progress)
      const origin = Math.max(bounds.left, Math.min(bounds.right, annotation.point.x))
      const left = origin - (origin - bounds.left) * e, right = origin + (bounds.right - origin) * e
      context.beginPath(); context.moveTo(left, y); context.lineTo(right, y); context.stroke()
      if (progress < 1) tips.push({ x: right, y, color: tone }, { x: left, y, color: tone })
    } else if (annotation.spec.kind === 'zone' && annotation.rect !== undefined) {
      // Drawing in, the band grows from its first anchor's corner to the opposite one, as if dragged out.
      const rect = progress < 1 ? this.grownRect(annotation, annotation.rect, progress, tips, tone) : annotation.rect
      if (annotation.spec.color === undefined) context.fillStyle = zoneFill(annotation.spec, this.currentTheme)
      context.globalAlpha = (annotation.spec.color === undefined ? 1 : 0.12) * this.paintAlpha * (0.35 + 0.65 * progress)
      context.fillRect(rect.x, rect.y, rect.width, rect.height); context.globalAlpha = this.paintAlpha
      context.lineWidth = 1; context.strokeRect(Math.round(rect.x) + 0.5, Math.round(rect.y) + 0.5, Math.round(rect.width), Math.round(rect.height)); context.lineWidth = 1.5
    } else if (annotation.point !== undefined) {
      const radius = (emphasised ? 7 : 4.5) * drawInMarkerScale(progress)
      context.fillStyle = context.strokeStyle
      if (annotation.spec.author === 'user') { context.beginPath(); context.arc(annotation.point.x, annotation.point.y, radius * 0.85, 0, Math.PI * 2); context.fill() }
      else diamond(context, annotation.point.x, annotation.point.y, radius)
    }
    if (emphasised) { context.shadowBlur = 0; context.shadowColor = 'transparent'; context.lineWidth = 1.5 }
  }

  /** A faint copy of a dragged mark where it would land. */
  private paintGhost (context: CanvasRenderingContext2D, bounds: EngineAnnotationBounds): void {
    const ghost = this.ghost, frame = this.frame
    const source = ghost === null ? undefined : this.snapshot.annotations.find(item => item.id === ghost.id)
    if (ghost === null || source === undefined || frame === null) return
    if (source.spec.kind === 'level') {
      const projected = frame.project(source.spec.anchors[0].time, ghost.price)
      if (projected == null || !Number.isFinite(projected.y)) return
      this.applyTone(context, source); context.globalAlpha = 0.9; context.setLineDash([2, 3]); context.lineWidth = 1.5
      const y = Math.round(projected.y) + 0.5
      context.beginPath(); context.moveTo(bounds.left, y); context.lineTo(bounds.right, y); context.stroke()
      return
    }
    const anchors = source.spec.anchors.map((anchor, i) => i === ghost.anchor ? Object.freeze({ time: ghost.time ?? anchor.time, price: ghost.price }) : anchor)
    const moved = this.projectSpec(frame, bounds, source.layer, Object.freeze({ ...source.spec, anchors: Object.freeze(anchors) }))
    if (moved.status !== 'visible') return
    this.paintAlpha = 0.55
    this.paintShape(context, moved, bounds, false, 1, [])
    this.paintAlpha = 1; context.globalAlpha = 1
  }

  /** The shaded stretch a sentence points at, over the marks and under their words. */
  private paintRange (context: CanvasRenderingContext2D, bounds: EngineAnnotationBounds): void {
    const range = this.range, frame = this.frame
    if (range === null || frame === null) return
    const anchorPrice = range.high ?? frame.snapshot.bars[frame.snapshot.bars.length - 1]?.close
    if (anchorPrice === undefined) return
    const a = frame.project(range.from, anchorPrice), b = frame.project(range.to, range.low ?? anchorPrice)
    if (a === null || b === null || ![a.x, a.y, b.x, b.y].every(Number.isFinite)) return
    const left = Math.max(bounds.left, Math.min(a.x, b.x)), right = Math.min(bounds.right, Math.max(a.x, b.x))
    const top = range.low === undefined ? bounds.top : Math.max(bounds.top, Math.min(a.y, b.y))
    const bottom = range.low === undefined ? bounds.bottom : Math.min(bounds.bottom, Math.max(a.y, b.y))
    if (right < left || bottom < top) return
    const color = colors(this.currentTheme).violet
    context.save()
    try {
      context.fillStyle = color; context.strokeStyle = color; context.setLineDash([]); context.shadowColor = color; context.shadowBlur = 8
      context.globalAlpha = 0.14; context.fillRect(left, top, Math.max(1, right - left), bottom - top)
      context.globalAlpha = 0.9; context.lineWidth = 1.5; context.strokeRect(Math.round(left) + 0.5, Math.round(top) + 0.5, Math.max(1, Math.round(right - left)), Math.round(bottom - top))
    } finally { context.restore() }
  }

  /**
   * Words on the drawing canvas, after the person's drawings, so no line ever crosses them:
   * the label chips, and each level's and zone edge's exact price on the axis.
   */
  paintLabels (context: CanvasRenderingContext2D): void {
    const { bounds, annotations } = this.snapshot
    if (this.disposed || bounds === null || !annotations.some(item => item.status === 'visible')) return
    const palette = colors(this.currentTheme)
    const tags: Array<{ y: number, price: number, color: string, alpha: number }> = []
    const chips: Array<{ left: number, right: number, top: number }> = []
    const boxes: typeof this.labelBoxes = []
    this.labelBoxes = boxes
    const dots: typeof this.dots = new Map()
    context.save()
    try {
      context.globalCompositeOperation = 'source-over'; context.globalAlpha = 1
      context.beginPath(); context.rect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top); context.clip()
      context.font = this.font; context.textAlign = 'left'; context.textBaseline = 'middle'; context.setLineDash([])
      // Focused marks place their words first, so they keep their own spot and the others move aside.
      for (const annotation of this.labelOrder(annotations)) {
        if (annotation.status !== 'visible') continue
        // Words arrive as the shape lands.
        const words = drawInWords(this.entryProgress(annotation))
        if (words <= 0) continue
        this.paintAlpha = this.alphaOf(annotation) * words
        const tone = this.applyTone(context, annotation)
        const alpha = this.paintAlpha, tagged = annotation.spec.axisTag !== false
        if (annotation.figures !== undefined) {
          this.paintFigureText(context, annotation, bounds, palette, chips, boxes, dots)
          if (tagged) {
            for (const point of this.taggedPoints(annotation.spec)) {
              const projected = this.frame?.project(point.time, point.price)
              if (projected != null && Number.isFinite(projected.y)) tags.push({ y: projected.y, price: point.price, color: tone, alpha })
            }
          }
          continue
        }
        if (tagged && annotation.spec.kind !== 'marker') {
          for (const point of annotation.spec.kind === 'zone' ? annotation.spec.anchors : annotation.spec.anchors.slice(0, 1)) {
            const price = point.price
            if (price === undefined) continue
            const projected = this.frame?.project(point.time, price)
            if (projected != null && Number.isFinite(projected.y)) tags.push({ y: projected.y, price, color: tone, alpha })
          }
        }
        // A label never sits over a price other than the one it names: it is centred on its
        // line, inside or centred on its band, or level with its marker.
        let anchor: { x: number, y: number, side: 'left' | 'right' } | null = null
        if (annotation.spec.kind === 'level' && annotation.point !== undefined) {
          // Left end, so the newest bars on the right stay uncovered; the line runs into the chip.
          anchor = { x: bounds.left + 8, y: Math.round(annotation.point.y) + 0.5, side: 'left' }
        } else if (annotation.spec.kind === 'zone' && annotation.rect !== undefined) {
          anchor = { x: annotation.rect.x + 6, y: annotation.rect.y + annotation.rect.height / 2, side: 'left' }
        } else if (annotation.point !== undefined) {
          anchor = { x: annotation.point.x - 10, y: annotation.point.y, side: 'right' }
        }
        const text = annotation.spec.text
        if (anchor === null || text === undefined || text === '') continue
        // Label chip: violet tint, the assistant's diamond, ink text.
        const width = Math.min(Math.max(1, bounds.right - bounds.left - 8), context.measureText(text).width + 27)
        let left = anchor.side === 'right' ? anchor.x - width : anchor.x
        let top = anchor.y - 9
        if (left < bounds.left + 4 && anchor.side === 'right' && annotation.spec.kind === 'marker') left = anchor.x + 20
        const rect = annotation.spec.kind === 'zone' ? annotation.rect : undefined
        if (rect !== undefined) {
          // Inside the band's top-left when it fits. Otherwise beside the band, left first, centred
          // on its height: at the band's own prices, and never covering the band it names.
          if (width <= rect.width - 12 && rect.height >= 30) top = rect.y + 6
          else left = rect.x - width - 6 >= bounds.left + 4 ? rect.x - width - 6 : rect.x + rect.width + 6
        }
        left = Math.max(bounds.left + 4, Math.min(left, bounds.right - width - 4))
        top = Math.max(bounds.top + 2, Math.min(top, bounds.bottom - 20))
        // The legend sits at the top left. A level near the top would put its chip under the legend's text, so that chip goes to
        // the right end of its line instead, still level with the price it names. The legend has a quote row (two if the title
        // wraps) and a row per indicator on the price pane.
        if (annotation.spec.kind === 'level' && anchor.side === 'left') {
          const legendBottom = bounds.top + 6 + (2 + (this.frame?.legend?.length ?? 0)) * 17
          if (top < legendBottom && left < bounds.left + 380) left = bounds.right - width - 8
        }
        const placed = this.placeLabel(context, annotation, annotation.id, tone, left, top, width, 18, chips, boxes, dots, bounds)
        if (placed === null) continue
        left = placed
        const own = annotation.spec.author === 'user', emphasised = this.isEmphasised(annotation)
        context.fillStyle = own ? palette.surface : palette.violetTint; context.fillRect(left, top, width, 18)
        if (emphasised || own) { context.strokeStyle = tone; context.lineWidth = emphasised ? 1.5 : 1; context.strokeRect(left + 0.5, top + 0.5, width - 1, 17) }
        if (own) { context.fillStyle = tone; context.beginPath(); context.arc(left + 10, top + 9, 3, 0, Math.PI * 2); context.fill() } else { context.fillStyle = palette.violet; diamond(context, left + 10, top + 9, 3) }
        context.fillStyle = palette.ink; context.fillText(text, left + 19, top + 9.5, width - 25)
      }
      // An opened label still answers where its dot was, on top of whatever else is there.
      for (const [key, dot] of this.dots) if (!dots.has(key) && boxes.some(box => box.id === dot.id && this.isEmphasisedId(dot.id))) { dots.set(key, dot); boxes.push(dot) }
    } finally { this.dots = dots; this.paintAlpha = 1; context.restore() }
    // Each level's price and each zone's top and bottom on the price axis. A tag sits at its
    // exact y; when that spot is taken (the last-price tag, another mark) it moves the least
    // distance needed and a connector runs from the tag to the exact price at the plot edge.
    const strip = this.frame === null ? null : axisStrip(this.frame.model.geometry)
    if (tags.length === 0 || strip === null || strip.width < 36) return
    const bars = this.frame?.snapshot.bars ?? []
    const digits = this.pricePrecision ?? derivePrecision(bars)
    const taken: number[] = []
    const lastBar = bars[bars.length - 1]
    if (lastBar !== undefined && this.frame !== null) {
      const lastY = Math.round(this.frame.model.y(lastBar.close))
      if (Number.isFinite(lastY) && lastY >= bounds.top && lastY <= bounds.bottom) taken.push(lastY)
    }
    // Tags keep 25px apart, so each can clear the axis 15px either side of itself: a grid price
    // label is then fully hidden rather than half covered, and the last-price tag is never touched.
    const free = (y: number): boolean => taken.every(other => Math.abs(other - y) >= 25)
    const placed: Array<{ tag: typeof tags[number], y: number, exact: number }> = []
    let previous: { exact: number, shown: string } | null = null
    for (const tag of [...tags].sort((a, b) => a.y - b.y)) {
      if (tag.y < bounds.top || tag.y > bounds.bottom) continue
      const exact = Math.round(tag.y)
      // Two marks at one price (a fibonacci end on a support level) share one tag, not a stack of identical ones.
      const shown = tag.price.toFixed(digits)
      if (previous !== null && previous.exact === exact && previous.shown === shown) continue
      previous = { exact, shown }
      let y = exact
      for (let step = 1; !free(y) && step <= 400; step++) {
        if (free(exact + step) && exact + step <= bounds.bottom) { y = exact + step; break }
        if (free(exact - step) && exact - step >= bounds.top) { y = exact - step; break }
      }
      taken.push(y); placed.push({ tag, y, exact })
    }
    context.save()
    try {
      context.font = CANVAS_FONT; context.textAlign = strip.align; context.textBaseline = 'middle'; context.setLineDash([]); context.lineWidth = 1
      context.fillStyle = palette.surface
      // `into` points from the strip toward the plot, so the connector leans the same way on either side.
      const into = strip.side === 'right' ? -1 : 1
      for (const { y } of placed) context.fillRect(strip.from, y - 15, strip.width, 30)
      for (const { tag, y, exact } of placed) {
        context.globalAlpha = Math.max(tag.alpha, 0.5)
        context.fillStyle = palette.surface; context.fillRect(strip.from + 2, y - 9, strip.width - 4, 18)
        context.strokeStyle = tag.color; context.strokeRect(strip.from + 2.5, y - 8.5, strip.width - 5, 17)
        if (y !== exact) {
          context.beginPath(); context.moveTo(strip.inner - into * 2, y); context.lineTo(strip.inner + into * 4, exact + 0.5); context.stroke()
        }
        context.fillStyle = tag.color; context.fillText(tag.price.toFixed(digits), strip.textX, y, Math.max(1, strip.width - 10))
      }
    } finally { context.restore() }
  }

  /** Sets the mark's tone on fill and stroke; a malformed host colour falls back to the tone, never another mark's. */
  private applyTone (context: CanvasRenderingContext2D, annotation: EngineProjectedAnnotation): string {
    // Canvas rejects unsupported CSS colors by keeping its previous value: reset to the tone first.
    const fallback = resolveColor({ ...annotation.spec, color: undefined }, this.currentTheme)
    context.fillStyle = fallback; context.strokeStyle = fallback
    context.fillStyle = annotation.color; context.strokeStyle = annotation.color
    context.globalAlpha = this.paintAlpha
    return String(context.strokeStyle)
  }

  dispose (): void {
    if (this.disposed) return
    this.disposed = true; this.scopes.clear(); this.frame = null; this.symbol = null; this.entering.clear(); this.dots.clear()
    if (this.animationFrame !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.animationFrame)
    this.animationFrame = null
    this.project()
  }

  /**
   * Lights up marks so a sentence, a legend row or the pointer can point at them: they draw bolder, with a glow, and every
   * other mark dims to `focusDim`. Pass keys, or `{ keys, groups }` to light whole groups. `layer` limits it to one layer;
   * without it a key or group matches in every layer. Pass null to return to normal. It never changes a spec.
   */
  setEmphasis (target: readonly string[] | EngineAnnotationFocus | null, layer?: string): void {
    this.assertLive()
    if (layer !== undefined) named(layer, ENGINE_ANNOTATION_LIMITS.keyLength, 'layer')
    const list = (values: unknown): Set<string> => new Set(Array.isArray(values) ? values.slice(0, ENGINE_ANNOTATION_LIMITS.entriesPerScope).filter((value): value is string => typeof value === 'string') : [])
    const focus: EngineAnnotationFocus | null = target === null ? null : Array.isArray(target) ? { keys: target as readonly string[] } : target as EngineAnnotationFocus
    const keys = list(focus?.keys), groups = list(focus?.groups)
    const next = keys.size === 0 && groups.size === 0 ? null : { keys, groups, layer }
    const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => a.size === b.size && [...a].every(value => b.has(value))
    const same = next === null ? this.emphasis === null : this.emphasis !== null && this.emphasis.layer === next.layer && sameSet(this.emphasis.keys, next.keys) && sameSet(this.emphasis.groups, next.groups)
    if (same) return
    this.emphasis = next; this.onChange?.()
  }

  /** Changes how far other marks dim while something is focused (`focus`) or another group leads (`lead`), 0 to 1. */
  setDimming (dimming: { readonly focus?: number, readonly lead?: number }): void {
    this.assertLive()
    const focus = opacity(dimming.focus, this.focusDim, 'focusDim'), lead = opacity(dimming.lead, this.leadDim, 'leadDim')
    if (focus === this.focusDim && lead === this.leadDim) return
    this.focusDim = focus; this.leadDim = lead; this.onChange?.()
  }

  /**
   * The group that reads first while nothing is focused, typically the step an agent just drew: marks outside it dim to
   * `leadDim`. Pass null when the run settles. It never changes a spec.
   */
  setLeadGroup (group: string | null, layer?: string): void {
    this.assertLive()
    if (layer !== undefined) named(layer, ENGINE_ANNOTATION_LIMITS.keyLength, 'layer')
    const next = group === null ? null : { group: named(group, ENGINE_ANNOTATION_LIMITS.keyLength, 'group'), layer }
    if (next?.group === this.lead?.group && next?.layer === this.lead?.layer) return
    this.lead = next; this.onChange?.()
  }

  /** Shades a stretch of time (and of price, when `low` and `high` are given) without storing an annotation. Pass null to remove it. */
  setRangeHighlight (range: EngineAnnotationRange | null): void {
    this.assertLive()
    if (range !== null && !(Number.isFinite(range.from) && Number.isFinite(range.to) && range.from <= range.to && (range.low === undefined) === (range.high === undefined) && (range.low === undefined || (Number.isFinite(range.low) && Number.isFinite(range.high!) && range.low <= range.high!)))) throw new RangeError('Invalid annotation range')
    const same = range === null ? this.range === null : this.range !== null && this.range.from === range.from && this.range.to === range.to && this.range.low === range.low && this.range.high === range.high
    if (same) return
    this.range = range === null ? null : Object.freeze({ ...range }); this.onChange?.()
  }

  /** Where the mark with this key sits in time and price, and whether the current view shows it; null when there is no such mark. */
  getAnnotationSpan (key: string, layer?: string): EngineAnnotationSpan | null {
    if (this.disposed) return null
    const found = this.snapshot.annotations.find(item => item.spec.key === key && (layer === undefined || item.layer === layer))
    if (found === undefined) return null
    const times = found.spec.anchors.map(anchor => anchor.time)
    const prices = found.spec.anchors.map(anchor => anchor.price).filter((price): price is number => price !== undefined)
    const span = { from: Math.min(...times), to: Math.max(...times), status: found.status }
    return Object.freeze(prices.length === found.spec.anchors.length ? { ...span, low: Math.min(...prices), high: Math.max(...prices) } : span)
  }

  /** Changes how long a mark takes to draw in and the gap between marks of one call, in milliseconds. */
  setDrawIn (drawIn: EngineAnnotationDrawIn): void {
    this.assertLive()
    this.drawIn = resolveDrawIn(drawIn, this.drawIn)
  }

  /** Whether any mark is still drawing in. */
  isDrawingIn (): boolean { return this.entering.size > 0 }

  private reducedMotion (): boolean {
    try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
  }

  /** 0 before a mark's draw-in starts, 1 once drawn (and for every mark that never drew in). */
  private entryProgress (annotation: EngineProjectedAnnotation): number {
    const start = this.entering.get(annotation.id)
    if (start === undefined) return 1
    const progress = this.drawIn.duration <= 0 ? 1 : clamp01((nowMs() - start) / this.drawIn.duration)
    return progress
  }

  /** Keeps painting while marks draw in, one frame at a time, and forgets the ones that have landed. */
  private scheduleDrawIn (): void {
    if (this.entering.size === 0 || this.animationFrame !== null || this.disposed) return
    const now = nowMs()
    for (const [id, start] of this.entering) if (now - start >= this.drawIn.duration + 50) this.entering.delete(id)
    if (this.entering.size === 0) { this.onChange?.(); return }
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (run: () => void) => setTimeout(run, 16) as unknown as number
    this.animationFrame = raf(() => { this.animationFrame = null; if (!this.disposed) this.onChange?.() })
  }

  /** The part of `rect` dragged out so far from the corner nearest the mark's first anchor. */
  private grownRect (annotation: EngineProjectedAnnotation, rect: EngineAnnotationRectangle, progress: number, tips: Array<{ x: number, y: number, color: string }>, color: string): EngineAnnotationRectangle {
    const anchor = annotation.spec.anchors[0]
    const start = this.frame?.project(anchor.time, anchor.price ?? 0) ?? null
    const { from, to } = drawInCorners(rect, start)
    const grown = drawInBox(from, to, progress)
    tips.push({ ...grown.tip, color })
    return grown.rect
  }

  /** The pen: a small glowing dot at each growing edge. */
  private paintTips (context: CanvasRenderingContext2D, tips: ReadonlyArray<{ x: number, y: number, color: string }>): void {
    if (tips.length === 0) return
    context.save()
    try {
      context.setLineDash([])
      for (const tip of tips) {
        context.shadowColor = tip.color; context.shadowBlur = 12
        context.fillStyle = tip.color; context.beginPath(); context.arc(tip.x, tip.y, 3.5, 0, Math.PI * 2); context.fill()
        context.shadowBlur = 0; context.fillStyle = colors(this.currentTheme).surface
        context.beginPath(); context.arc(tip.x, tip.y, 1.5, 0, Math.PI * 2); context.fill()
      }
    } finally { context.restore() }
  }

  private isEmphasised (annotation: EngineProjectedAnnotation): boolean {
    const emphasis = this.emphasis
    if (emphasis === null || (emphasis.layer !== undefined && emphasis.layer !== annotation.layer)) return false
    return emphasis.keys.has(annotation.spec.key) || (annotation.spec.group !== undefined && emphasis.groups.has(annotation.spec.group))
  }

  /** Whether a mark has a time in the highlighted range (and, when the range has prices, a price in it too). */
  private inRange (annotation: EngineProjectedAnnotation, range: EngineAnnotationRange): boolean {
    const times = annotation.spec.anchors.map(anchor => anchor.time)
    if (Math.max(...times) < range.from || Math.min(...times) > range.to) return annotation.spec.kind === 'level' && range.low !== undefined && this.priceIn(annotation, range)
    return range.low === undefined || this.priceIn(annotation, range)
  }

  private priceIn (annotation: EngineProjectedAnnotation, range: EngineAnnotationRange): boolean {
    const prices = annotation.spec.anchors.map(anchor => anchor.price).filter((price): price is number => price !== undefined)
    return prices.length === 0 || (Math.max(...prices) >= range.low! && Math.min(...prices) <= range.high!)
  }

  /** How opaque a mark draws right now: 1, or dimmed while something else is focused or another group leads. */
  private alphaOf (annotation: EngineProjectedAnnotation): number {
    return this.focusAlpha(annotation) * (annotation.spec.opacity ?? 1)
  }

  private focusAlpha (annotation: EngineProjectedAnnotation): number {
    if (this.emphasis !== null) return this.isEmphasised(annotation) ? 1 : this.focusDim
    if (this.range !== null) return this.inRange(annotation, this.range) ? 1 : this.focusDim
    const lead = this.lead
    if (lead !== null && (lead.layer === undefined || lead.layer === annotation.layer)) return annotation.spec.group === lead.group ? 1 : this.leadDim
    return 1
  }

  private paintOrder (annotations: readonly EngineProjectedAnnotation[]): readonly EngineProjectedAnnotation[] {
    if (this.emphasis === null) return annotations
    return [...annotations.filter(item => !this.isEmphasised(item)), ...annotations.filter(item => this.isEmphasised(item))]
  }

  private labelOrder (annotations: readonly EngineProjectedAnnotation[]): readonly EngineProjectedAnnotation[] {
    const ranked = annotations.some(item => item.spec.priority !== undefined) ? [...annotations].sort((a, b) => (b.spec.priority ?? 0) - (a.spec.priority ?? 0)) : annotations
    if (this.emphasis === null) return ranked
    return [...ranked.filter(item => this.isEmphasised(item)), ...ranked.filter(item => !this.isEmphasised(item))]
  }

  private isEmphasisedId (id: string): boolean {
    const found = this.snapshot.annotations.find(item => item.id === id)
    return found !== undefined && this.isEmphasised(found)
  }

  /**
   * Where a label goes: its own place, or beside the labels already there, level with the price it names. With no room on
   * that row it shrinks to a dot (pointing at it opens the whole label) and this returns null.
   */
  private placeLabel (context: CanvasRenderingContext2D, annotation: EngineProjectedAnnotation, key: string, tone: string, left: number, top: number, width: number, height: number, chips: Array<{ left: number, right: number, top: number }>, boxes: Array<{ id: string, left: number, right: number, top: number, bottom: number }>, dots: Map<string, { id: string, left: number, right: number, top: number, bottom: number }>, bounds: EngineAnnotationBounds): number | null {
    const free = this.clearOfLabels(left, top, width, height, chips, bounds)
    if (free !== null) {
      chips.push({ left: free, right: free + width, top })
      boxes.push({ id: annotation.id, left: free, right: free + width, top, bottom: top + height })
      return free
    }
    const at = this.clearOfLabels(left, top, DOT_WIDTH, height, chips, bounds) ?? left
    const dot = { id: annotation.id, left: at, right: at + DOT_WIDTH, top, bottom: top + height }
    chips.push({ left: at, right: at + DOT_WIDTH, top }); boxes.push(dot); dots.set(key, dot)
    const x = at + DOT_WIDTH / 2, y = top + height / 2
    context.fillStyle = colors(this.currentTheme).surface; context.beginPath(); context.arc(x, y, 6, 0, Math.PI * 2); context.fill()
    context.fillStyle = tone
    if (annotation.spec.author === 'user') { context.beginPath(); context.arc(x, y, 3.5, 0, Math.PI * 2); context.fill() } else diamond(context, x, y, 4)
    return null
  }

  /** The prices a template mark puts on the axis: its tagged anchors, then the further prices it names. */
  private taggedPoints (spec: EngineAnnotationSpec): ReadonlyArray<{ readonly time: number, readonly price: number }> {
    const template = this.templates.get(spec.kind), indices = template?.axisTags ?? []
    if (template === undefined || indices.length === 0) return []
    const points = indices.flatMap(index => { const anchor = spec.anchors[index]; return anchor?.price === undefined ? [] : [{ time: anchor.time, price: anchor.price }] })
    for (const price of this.extraPrices(template, spec)) points.push({ time: spec.anchors[0].time, price })
    return points
  }

  private extraPrices (template: AnnotationTemplate, spec: EngineAnnotationSpec): readonly number[] {
    if (template.prices === undefined) return []
    try {
      const anchors = spec.anchors.slice(0, template.anchors).map(anchor => ({ time: anchor.time, price: anchor.price! }))
      const prices: unknown = template.prices(Object.freeze(anchors), spec.params ?? EMPTY_PARAMS)
      return Array.isArray(prices) ? prices.slice(0, ANNOTATION_TEMPLATE_LIMITS.figures).filter((price): price is number => Number.isFinite(price)) : []
    } catch { return [] }
  }

  /**
   * The prices of the marks with `autoscale` that the plot between `from` and `to` shows, or would if the price axis
   * reached them: the chart widens its automatic scale to take them in.
   */
  priceExtent (from: number, to: number): readonly number[] {
    const layers = this.symbol === null || this.disposed ? undefined : this.scopes.get(this.symbol)
    const prices: number[] = []
    for (const specs of layers?.values() ?? []) {
      for (const spec of specs) {
        if (spec.autoscale !== true) continue
        const template = KINDS.includes(spec.kind) ? undefined : this.templates.get(spec.kind)
        const extend = spec.params?.extend
        const openRight = spec.kind === 'level' || (spec.kind === 'ray' && extend !== 'none') || extend === 'right' || extend === 'both' || extend === true
        const openLeft = spec.kind === 'level' || extend === 'both'
        const times = spec.anchors.map(anchor => anchor.time)
        if ((!openLeft && Math.min(...times) > to) || (!openRight && Math.max(...times) < from)) continue
        for (const anchor of spec.anchors) if (anchor.price !== undefined) prices.push(anchor.price)
        if (template !== undefined) prices.push(...this.extraPrices(template, spec))
      }
    }
    return prices
  }

  /**
   * The mark under a point of the plot (CSS pixels from the chart host's top-left): its label first, then the nearest
   * line, marker or figure within `tolerance`, then the smallest band that contains the point. Null when there is none.
   */
  hitTest (x: number, y: number, tolerance = 6): EngineAnnotationHit | null {
    const bounds = this.snapshot.bounds
    if (this.disposed || bounds === null || !Number.isFinite(x) || !Number.isFinite(y) || x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return null
    const byId = new Map(this.snapshot.annotations.map(item => [item.id, item]))
    const hit = (item: EngineProjectedAnnotation): EngineAnnotationHit => Object.freeze({ id: item.id, layer: item.layer, key: item.spec.key, ...(item.spec.group !== undefined ? { group: item.spec.group } : {}) })
    for (let i = this.labelBoxes.length - 1; i >= 0; i--) {
      const box = this.labelBoxes[i], item = byId.get(box.id)
      if (item !== undefined && item.status === 'visible' && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return hit(item)
    }
    let near: EngineProjectedAnnotation | null = null, nearest = tolerance
    let inside: EngineProjectedAnnotation | null = null, smallest = Infinity
    const consider = (item: EngineProjectedAnnotation, distance: number): void => { if (distance <= nearest) { nearest = distance; near = item } }
    const contain = (item: EngineProjectedAnnotation, rect: { x: number, y: number, width: number, height: number }): void => {
      if (x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height && rect.width * rect.height < smallest) { smallest = rect.width * rect.height; inside = item }
    }
    for (const item of this.snapshot.annotations) {
      if (item.status !== 'visible') continue
      if (item.figures !== undefined) {
        for (const figure of item.figures) {
          if (figure.type === 'line') {
            let { from, to } = figure
            const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy)
            if (length === 0) continue
            const reach = 2 * Math.hypot(bounds.right - bounds.left, bounds.bottom - bounds.top) / length
            if (figure.extend === 'right' || figure.extend === 'both') to = { x: to.x + dx * reach, y: to.y + dy * reach }
            if (figure.extend === 'both') from = { x: from.x - dx * reach, y: from.y - dy * reach }
            consider(item, segmentDistance(x, y, from.x, from.y, to.x, to.y))
          } else if (figure.type === 'marker') consider(item, Math.max(0, Math.hypot(x - figure.x, y - figure.y) - (figure.size ?? 4.5)))
          else if (figure.type === 'rect') contain(item, figure)
          else if (figure.type === 'polyline') figure.points.forEach((point, index) => { if (index > 0) consider(item, segmentDistance(x, y, figure.points[index - 1].x, figure.points[index - 1].y, point.x, point.y)) })
        }
      } else if (item.spec.kind === 'level' && item.point !== undefined) consider(item, Math.abs(y - item.point.y))
      else if (item.spec.kind === 'zone' && item.rect !== undefined) contain(item, item.rect)
      else if (item.point !== undefined) consider(item, Math.max(0, Math.hypot(x - item.point.x, y - item.point.y) - 4.5))
    }
    const found: EngineProjectedAnnotation | null = near ?? inside
    return found === null ? null : hit(found)
  }

  /** The nearest visible draggable level within `tolerance` px of `y`, for pointer code that turns a drag into intent. */
  hitTestDraggable (y: number, tolerance = 6): { readonly id: string, readonly layer: string, readonly key: string, readonly price: number, readonly time: number } | null {
    if (this.disposed || !Number.isFinite(y)) return null
    let best: { id: string, layer: string, key: string, price: number, time: number } | null = null, distance = tolerance
    for (const item of this.snapshot.annotations) {
      if (item.status !== 'visible' || item.spec.draggable !== true || item.spec.kind !== 'level' || item.point === undefined) continue
      const gap = Math.abs(item.point.y - y)
      if (gap <= distance) { distance = gap; best = { id: item.id, layer: item.layer, key: item.spec.key, price: item.spec.anchors[0].price!, time: item.spec.anchors[0].time } }
    }
    return best === null ? null : Object.freeze(best)
  }

  /**
   * The draggable mark to pick up at a point of the plot: the nearest anchor handle within `tolerance` px, else the
   * nearest draggable level. Null when there is none. `hitTestDraggable` answers for levels alone.
   */
  hitTestHandle (x: number, y: number, tolerance = 6): EngineAnnotationHandleHit | null {
    const bounds = this.snapshot.bounds
    if (this.disposed || bounds === null || !Number.isFinite(x) || !Number.isFinite(y) || x < bounds.left || x > bounds.right) return null
    let best: { item: EngineProjectedAnnotation, anchor: number, axis: 'price' | 'both' } | null = null, distance = tolerance, line = true
    const consider = (item: EngineProjectedAnnotation, anchor: number, axis: 'price' | 'both', gap: number, isLine: boolean): void => {
      // A point handle wins over a level's line under the same pointer: it is the smaller target.
      if (gap > tolerance || (isLine && !line) || (isLine === line && gap > distance)) return
      best = { item, anchor, axis }; distance = gap; line = isLine
    }
    for (const item of this.snapshot.annotations) {
      if (item.status !== 'visible' || item.spec.draggable !== true) continue
      if (item.spec.kind === 'level') { if (item.point !== undefined) consider(item, 0, 'price', Math.abs(item.point.y - y), true) } else for (const handle of item.handles ?? []) consider(item, handle.anchor, handle.axis ?? 'both', Math.hypot(handle.x - x, handle.y - y), false)
    }
    const found = best as { item: EngineProjectedAnnotation, anchor: number, axis: 'price' | 'both' } | null
    if (found === null) return null
    const { item, anchor, axis } = found, spec = item.spec
    return Object.freeze({ id: item.id, layer: item.layer, key: spec.key, ...(spec.group !== undefined ? { group: spec.group } : {}), anchor, axis, time: spec.anchors[anchor].time, price: spec.anchors[anchor].price! })
  }

  /** The time and price under a point of the plot, held inside its bounds; null before a frame exists. */
  anchorAt (x: number, y: number): { time: number, price: number } | null {
    const frame = this.frame, bounds = this.snapshot.bounds
    if (this.disposed || frame === null || bounds === null || !Number.isFinite(x) || !Number.isFinite(y)) return null
    const anchor = frame.unproject(Math.max(bounds.left, Math.min(bounds.right, x)), Math.max(bounds.top, Math.min(bounds.bottom, y)))
    return anchor !== null && Number.isFinite(anchor.price) && Number.isFinite(anchor.timestamp) ? { time: anchor.timestamp, price: anchor.price } : null
  }

  /** The price at a pane y position under the current scale, or null before a frame exists. */
  priceAt (y: number): number | null {
    const frame = this.frame, bounds = this.snapshot.bounds
    if (this.disposed || frame === null || bounds === null || !Number.isFinite(y)) return null
    const anchor = frame.unproject(bounds.left, Math.max(bounds.top, Math.min(bounds.bottom, y)))
    return anchor !== null && Number.isFinite(anchor.price) ? anchor.price : null
  }

  /**
   * Paints a ghost of a draggable mark while the host decides: a level at `price`, another mark with its anchor
   * `move.anchor` (default 0) at `move.time` and `price`. Pass null to remove it. Never changes the spec.
   */
  setGhost (id: string | null, price?: number, move: { readonly anchor?: number, readonly time?: number } = {}): void {
    this.assertLive()
    const next = id === null || price === undefined || !Number.isFinite(price) ? null : { id, price, anchor: move.anchor ?? 0, time: move.time !== undefined && Number.isFinite(move.time) ? move.time : undefined }
    if (this.ghost?.id === next?.id && this.ghost?.price === next?.price && this.ghost?.anchor === next?.anchor && this.ghost?.time === next?.time) return
    this.ghost = next; this.onChange?.()
  }

  private projectTemplate (frame: EngineFrame, bounds: EngineAnnotationBounds, base: Omit<EngineProjectedAnnotation, 'status'>, spec: EngineAnnotationSpec): EngineProjectedAnnotation {
    const template = this.templates.get(spec.kind)
    const fail = (): EngineProjectedAnnotation => Object.freeze({ ...base, status: 'unprojectable' })
    if (template === undefined) return fail()
    const finite = (point: { x: number, y: number } | null | undefined): point is { x: number, y: number } => point != null && Number.isFinite(point.x) && Number.isFinite(point.y)
    const anchors = []
    // A priceless template's anchor with no price is projected at the last close, so only its time carries meaning.
    const standIn = frame.snapshot.bars.length > 0 ? frame.snapshot.bars[frame.snapshot.bars.length - 1].close : undefined
    for (let i = 0; i < template.anchors; i++) {
      const anchor = spec.anchors[i], price = anchor.price ?? standIn
      if (price === undefined || !Number.isFinite(price)) return fail()
      const projected = frame.project(anchor.time, price)
      if (!finite(projected)) return fail()
      anchors.push(Object.freeze({ time: anchor.time, price, x: projected.x, y: projected.y }))
    }
    const digits = this.pricePrecision ?? derivePrecision(frame.snapshot.bars)
    let figures: readonly AnnotationFigure[] | null
    try {
      figures = sanitizeFigures(template.create({
        anchors: Object.freeze(anchors),
        bounds,
        params: spec.params ?? EMPTY_PARAMS,
        text: spec.text,
        tone: spec.tone ?? 'neutral',
        color: base.color,
        project: (time, price) => { const point = frame.project(time, price); return finite(point) ? { x: point.x, y: point.y } : null },
        formatPrice: price => price.toFixed(digits)
      }))
    } catch { return fail() }
    if (figures === null) return fail()
    const visible = figures.some(figure => figureTouches(figure, bounds))
    const handles = visible && spec.draggable === true ? this.handlesOf(bounds, anchors, template) : []
    return Object.freeze({ ...base, status: visible ? 'visible' : 'offscreen', ...(visible ? { figures } : {}), ...(handles.length > 0 ? { handles } : {}) })
  }

  /** Where each anchor of a draggable mark is picked up, keeping only those inside the plot. */
  private handlesOf (bounds: EngineAnnotationBounds, anchors: readonly ProjectedAnchor[], template?: AnnotationTemplate): ReadonlyArray<AnnotationHandle & { readonly anchor: number }> {
    const out: Array<AnnotationHandle & { anchor: number }> = []
    for (let index = 0; index < anchors.length; index++) {
      let handle: AnnotationHandle = anchors[index]
      try { handle = template?.handle?.(Object.freeze([...anchors]), index) ?? handle } catch { continue }
      if (!pointOk(handle) || handle.x < bounds.left || handle.x > bounds.right || handle.y < bounds.top || handle.y > bounds.bottom) continue
      out.push(Object.freeze({ anchor: index, x: handle.x, y: handle.y, ...(handle.axis === 'price' ? { axis: 'price' as const } : {}) }))
    }
    return Object.freeze(out)
  }

  private paintFigures (context: CanvasRenderingContext2D, annotation: EngineProjectedAnnotation, bounds: EngineAnnotationBounds, emphasised = false, progress = 1): void {
    for (const figure of annotation.figures ?? []) {
      if (figure.type === 'text') continue
      const color = this.figureColor(context, figure.color, figure.tone, annotation)
      context.setLineDash(figure.dash === undefined ? markDash(annotation.spec) : figure.dash === 'solid' ? [] : [...figure.dash])
      context.lineWidth = ((figure.type === 'rect' ? figure.strokeWidth : figure.width) ?? 1.5) + (emphasised ? 1.5 : 0)
      if (figure.type === 'line') {
        let { from, to } = figure
        const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy)
        if (length === 0) continue
        const reach = 2 * Math.hypot(bounds.right - bounds.left, bounds.bottom - bounds.top) / length
        if (progress < 1) {
          // Drawing in, the line runs from its first point to its second, then on along its extension, inside the plot.
          const end = figure.extend === 'right' || figure.extend === 'both' ? { x: to.x + dx * reach, y: to.y + dy * reach } : to
          const drawn = drawInLine(from, end, progress, bounds)
          if (drawn === null) continue
          context.beginPath(); context.moveTo(drawn.from.x, drawn.from.y); context.lineTo(drawn.to.x, drawn.to.y); context.stroke()
          this.tips.push({ ...drawn.to, color })
          continue
        }
        if (figure.extend === 'right' || figure.extend === 'both') to = { x: to.x + dx * reach, y: to.y + dy * reach }
        if (figure.extend === 'both') from = { x: from.x - dx * reach, y: from.y - dy * reach }
        context.beginPath(); context.moveTo(from.x, from.y); context.lineTo(to.x, to.y); context.stroke()
      } else if (figure.type === 'marker') {
        const size = (figure.size ?? 4.5) * drawInMarkerScale(progress)
        context.beginPath()
        if (figure.shape === 'circle') context.arc(figure.x, figure.y, size, 0, Math.PI * 2)
        else if (figure.shape === 'triangle-up') { context.moveTo(figure.x, figure.y - size); context.lineTo(figure.x + size, figure.y + size); context.lineTo(figure.x - size, figure.y + size); context.closePath() }
        else if (figure.shape === 'triangle-down') { context.moveTo(figure.x, figure.y + size); context.lineTo(figure.x + size, figure.y - size); context.lineTo(figure.x - size, figure.y - size); context.closePath() }
        else { context.moveTo(figure.x, figure.y - size); context.lineTo(figure.x + size, figure.y); context.lineTo(figure.x, figure.y + size); context.lineTo(figure.x - size, figure.y); context.closePath() }
        context.setLineDash([]); context.fill()
      } else {
        context.beginPath()
        if (figure.type === 'rect') {
          // Drawing in, a box grows from its top-left corner to the opposite one.
          if (progress < 1) {
            const grown = drawInBox({ x: figure.x, y: figure.y }, { x: figure.x + figure.width, y: figure.y + figure.height }, progress)
            context.rect(grown.rect.x, grown.rect.y, grown.rect.width, grown.rect.height)
            this.tips.push({ ...grown.tip, color })
          } else context.rect(figure.x, figure.y, figure.width, figure.height)
        } else {
          const points = progress < 1 ? drawInPolyline(figure.points, progress) : figure.points
          if (progress < 1 && points.length > 0) this.tips.push({ ...points[points.length - 1], color })
          points.forEach((point, index) => { if (index === 0) context.moveTo(point.x, point.y); else context.lineTo(point.x, point.y) })
          if (progress >= 1 && (figure.closed === true || (figure.fillOpacity ?? 0) > 0)) context.closePath()
        }
        if ((figure.fillOpacity ?? 0) > 0 && (figure.type === 'rect' || progress >= 1)) { context.globalAlpha = figure.fillOpacity! * this.paintAlpha; context.fill(); context.globalAlpha = this.paintAlpha }
        if (figure.stroke !== false) context.stroke()
      }
    }
  }

  private paintFigureText (context: CanvasRenderingContext2D, annotation: EngineProjectedAnnotation, bounds: EngineAnnotationBounds, palette: ReturnType<typeof colors>, chips: Array<{ left: number, right: number, top: number }>, boxes: Array<{ id: string, left: number, right: number, top: number, bottom: number }>, dots: Map<string, { id: string, left: number, right: number, top: number, bottom: number }>): void {
    for (const [index, figure] of (annotation.figures ?? []).entries()) {
      if (figure.type !== 'text') continue
      const tone = this.figureColor(context, figure.color, undefined, annotation)
      const width = Math.min(Math.max(1, bounds.right - bounds.left - 8), context.measureText(figure.text).width + 12)
      let left = figure.align === 'right' ? figure.x - width : figure.align === 'center' ? figure.x - width / 2 : figure.x
      left = Math.max(bounds.left + 4, Math.min(left, bounds.right - width - 4))
      const top = Math.max(bounds.top + 2, Math.min(figure.y - 8, bounds.bottom - 18))
      // Under the legend's text a label would be unreadable: it goes to the right end of the plot, still level with its price.
      const legendBottom = bounds.top + 6 + (2 + (this.frame?.legend?.length ?? 0)) * 17
      if (top < legendBottom && left < bounds.left + 380) left = Math.max(bounds.left + 4, bounds.right - width - 8)
      const placed = this.placeLabel(context, annotation, `${annotation.id}#${index}`, tone, left, top, width, 16, chips, boxes, dots, bounds)
      if (placed === null) continue
      left = placed
      context.globalAlpha = 0.88 * this.paintAlpha; context.fillStyle = palette.surface; context.fillRect(left, top, width, 16); context.globalAlpha = this.paintAlpha
      context.lineWidth = 1; context.strokeStyle = tone; context.strokeRect(left + 0.5, top + 0.5, width - 1, 15)
      context.fillStyle = palette.ink; context.fillText(figure.text, left + 6, top + 8.5, width - 10)
    }
  }

  /**
   * Where a label of this size can sit so it does not cover one already placed at about the same height: its own place if that
   * is free, else the free spot nearest to it beside a label in its way (to its right or left), so it stays level with the
   * price it names; null when the row has no free spot.
   */
  private clearOfLabels (left: number, top: number, width: number, height: number, placed: ReadonlyArray<{ left: number, right: number, top: number }>, bounds: EngineAnnotationBounds): number | null {
    const min = bounds.left + 4, max = bounds.right - width - 4
    const hits = (x: number): boolean => placed.some(chip => x < chip.right && x + width > chip.left && top < chip.top + 18 && top + height > chip.top)
    if (!hits(left)) return left
    const candidates: number[] = []
    for (const chip of placed) {
      if (!(top < chip.top + 18 && top + height > chip.top)) continue
      candidates.push(chip.right + 6, chip.left - 6 - width)
    }
    candidates.sort((a, b) => Math.abs(a - left) - Math.abs(b - left))
    for (const x of candidates) if (x >= min && x <= max && !hits(x)) return x
    return null
  }

  /** A figure's own colour or tone, else the annotation's; a malformed value keeps the annotation's colour. */
  private figureColor (context: CanvasRenderingContext2D, color: string | undefined, tone: EngineAnnotationTone | undefined, annotation: EngineProjectedAnnotation): string {
    const base = annotation.color
    context.fillStyle = base; context.strokeStyle = base
    const wanted = color ?? (tone !== undefined ? resolveColor({ ...annotation.spec, tone, color: undefined }, this.currentTheme) : undefined)
    if (wanted !== undefined) { context.fillStyle = wanted; context.strokeStyle = wanted }
    context.globalAlpha = this.paintAlpha
    return String(context.strokeStyle)
  }

  private assertLive (): void { if (this.disposed) throw new Error('Annotations have been disposed') }
  private changed (): void { this.project(); this.onChange?.() }
  private projectSpec (frame: EngineFrame | null, bounds: EngineAnnotationBounds | null, layer: string, spec: EngineAnnotationSpec): EngineProjectedAnnotation {
    const base = { id: annotationId(layer, spec.key), layer, spec, color: resolveColor(spec, this.currentTheme) }
    if (frame === null || bounds === null || frame.snapshot.bars.length === 0) return Object.freeze({ ...base, status: 'no-data' })
    if (!KINDS.includes(spec.kind)) return this.projectTemplate(frame, bounds, base, spec)
    const a = frame.project(spec.anchors[0].time, spec.anchors[0].price!)
    const b = spec.kind === 'zone' ? frame.project(spec.anchors[1].time, spec.anchors[1].price!) : a
    if (a === null || b === null || ![a.x, a.y, b.x, b.y].every(Number.isFinite)) return Object.freeze({ ...base, status: 'unprojectable' })
    const points = (): ProjectedAnchor[] => (spec.kind === 'zone' ? [a, b] : [a]).map((point, i) => ({ time: spec.anchors[i].time, price: spec.anchors[i].price!, x: point.x, y: point.y }))
    const handles = spec.draggable === true && spec.kind !== 'level' ? this.handlesOf(bounds, points()) : []
    const held = handles.length > 0 ? { handles } : {}
    if (spec.kind === 'zone') {
      const left = Math.max(bounds.left, Math.min(a.x, b.x)), right = Math.min(bounds.right, Math.max(a.x, b.x))
      const top = Math.max(bounds.top, Math.min(a.y, b.y)), bottom = Math.min(bounds.bottom, Math.max(a.y, b.y))
      return Object.freeze({
        ...base,
        status: right >= left && bottom >= top ? 'visible' : 'offscreen',
        ...(right >= left && bottom >= top ? { rect: Object.freeze({ x: left, y: top, width: right - left, height: bottom - top }), ...held } : {})
      })
    }
    const visible = a.y >= bounds.top && a.y <= bounds.bottom && (spec.kind === 'level' || (a.x >= bounds.left && a.x <= bounds.right))
    return Object.freeze({ ...base, status: visible ? 'visible' : 'offscreen', ...(visible ? { point: Object.freeze({ x: a.x, y: a.y }), ...held } : {}) })
  }

  private project (): void {
    const frame = this.frame, geometry = frame?.model.geometry
    const usable = geometry !== undefined && [geometry.left, geometry.right, geometry.top, geometry.bottom].every(Number.isFinite) && geometry.right > geometry.left && geometry.bottom > geometry.top
    const bounds = usable ? Object.freeze({ left: geometry.left, right: geometry.right, top: geometry.top, bottom: geometry.bottom }) : null
    const annotations: EngineProjectedAnnotation[] = []
    const layers = this.symbol === null ? undefined : this.scopes.get(this.symbol)
    for (const [layer, specs] of layers ?? []) for (const spec of specs) annotations.push(this.projectSpec(frame, bounds, layer, spec))
    this.snapshot = Object.freeze({ version: ++this.version, symbol: this.symbol, bounds, annotations: Object.freeze(annotations) })
  }
}
