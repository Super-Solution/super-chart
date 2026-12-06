import {
  BUILT_IN_ANNOTATION_TEMPLATES, clipDrawingLine, type AnnotationFigure, type AnnotationParams,
  type AnnotationTone, type DrawingBounds, type DrawingPoint, type EngineFrame, type ProjectedAnchor
} from '@supersolutions/super-chart-core'
import { formatPrice } from './labels'

export interface NativeAnnotation {
  readonly key: string
  readonly kind: 'level' | 'zone' | 'marker' | 'trend' | 'ray' | 'fibonacci' | 'plan' | 'arrow' | 'event' | 'callout'
  readonly anchors: readonly { readonly time: number, readonly price?: number }[]
  readonly text?: string
  readonly tone?: AnnotationTone
  readonly color?: string
  readonly params?: AnnotationParams
}

export interface NativeChartMarker {
  readonly id: string
  /** Unix milliseconds on the chart's trading timeline. */
  readonly time: number
  readonly price: number
  readonly label: string
  readonly avatarUri?: string
  readonly color?: string
}

export interface MarkerCluster {
  slot: number
  x: number
  y: number
  anchor: DrawingPoint
  representative: NativeChartMarker
  members: NativeChartMarker[]
}

export function contains (bounds: DrawingBounds, p: DrawingPoint): boolean {
  return p.x >= bounds.left && p.x <= bounds.right && p.y >= bounds.top && p.y <= bounds.bottom
}

const templates = new Map(BUILT_IN_ANNOTATION_TEMPLATES.map(t => [t.name, t]))
export interface ProjectedAnnotation { spec: NativeAnnotation, figures: readonly AnnotationFigure[], color: string }

interface LabelBounds { left: number, right: number, top: number, bottom: number }
function labelBounds (f: Extract<AnnotationFigure, { type: 'text' }>, scale: number): LabelBounds {
  // Account for full-width CJK labels before choosing which words can fit between the candles.
  const chars = Array.from(f.text)
  const text = chars.length > 26 ? [...chars.slice(0, 25), '…'] : chars
  const width = text.reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 10 : 6), 0) * scale
  const left = f.x - (f.align === 'right' ? width : f.align === 'center' ? width / 2 : 0)
  return { left, right: left + width, top: f.y - 10 * scale, bottom: f.y + 2 * scale }
}

/** A completely covered unlabelled primitive also needs an entry in the disclosure. */
function primitivePosition (figures: readonly AnnotationFigure[]): string | undefined {
  const shapes = figures.filter(f => f.type !== 'text')
  if (shapes.length !== 1) return undefined
  const f = shapes[0]
  if (f.type === 'line') return 'line:' + [f.from.x, f.from.y, f.to.x, f.to.y].map(Math.round).join(',')
  if (f.type === 'rect') return 'rect:' + [f.x, f.y, f.width, f.height].map(Math.round).join(',')
  if (f.type === 'marker') return f.shape + ':' + [f.x, f.y, f.size ?? 5].map(Math.round).join(',')
  return undefined
}

/** Keep the first legible caption at each location. Every underlying price/shape remains tappable. */
export function layoutAnnotationLabels (annotations: ProjectedAnnotation[], bounds: DrawingBounds, fontScale = 1) {
  const hidden = new Map<string, NativeAnnotation>()
  const rows = new Map<number, LabelBounds[]>()
  const visible = annotations.map(entry => ({
    ...entry,
    figures: entry.figures.filter(f => {
      if (f.type !== 'text') return true
      const box = labelBounds(f, fontScale)
      if (box.left > bounds.right || box.right < bounds.left || box.top > bounds.bottom || box.bottom < bounds.top) return false
      const first = Math.floor((box.top - 2) / 16), last = Math.floor((box.bottom + 2) / 16)
      for (let i = first; i <= last; i++) {
        if (rows.get(i)?.some(other => box.left < other.right + 3 && box.right + 3 > other.left && box.top < other.bottom + 2 && box.bottom + 2 > other.top)) {
          hidden.set(entry.spec.key, entry.spec)
          return false
        }
      }
      for (let i = first; i <= last; i++) {
        const row = rows.get(i)
        if (row) row.push(box)
        else rows.set(i, [box])
      }
      return true
    })
  }))
  const occupied = new Map<string, ProjectedAnnotation>()
  for (const entry of visible) {
    const key = primitivePosition(entry.figures)
    if (!key || !annotationPosition(entry, bounds)) continue
    const previous = occupied.get(key)
    if (previous && !entry.figures.some(f => f.type === 'text')) hidden.set(entry.spec.key, entry.spec)
    else {
      if (previous && !previous.figures.some(f => f.type === 'text')) hidden.set(previous.spec.key, previous.spec)
      occupied.set(key, entry)
    }
  }
  return { visible, hidden: [...hidden.values()] }
}

export function projectAnnotation (
  frame: EngineFrame, spec: NativeAnnotation, palette: Readonly<Record<AnnotationTone, string>>,
  locale?: string, bounds: DrawingBounds = frame.model.geometry, precision = frame.pricePrecision ?? 2
): ProjectedAnnotation | null {
  const tone = spec.tone ?? 'accent', color = spec.color ?? palette[tone]
  const template = templates.get(spec.kind)
  const count = template?.anchors ?? (spec.kind === 'zone' ? 2 : 1)
  if (!Array.isArray(spec.anchors) || spec.anchors.length < count) return null
  const anchors: ProjectedAnchor[] = []
  for (const anchor of spec.anchors.slice(0, count)) {
    if (!anchor || !Number.isFinite(anchor.time)) return null
    const price = anchor.price ?? (template?.priceless ? frame.snapshot.bars[0]?.close : undefined)
    if (price === undefined || !Number.isFinite(price)) return null
    const point = frame.project(anchor.time, price)
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null
    anchors.push({ ...point, time: anchor.time, price })
  }
  const [a, b] = anchors
  let figures: readonly AnnotationFigure[]
  if (template) {
    figures = template.create({ anchors, bounds, tone, color, text: spec.text, params: spec.params ?? {}, project: frame.project, formatPrice: p => formatPrice(p, precision, locale) })
  } else {
    const result: AnnotationFigure[] = []
    let label: DrawingPoint
    if (spec.kind === 'level') {
      if (a.y < bounds.top || a.y > bounds.bottom) return null
      result.push({ type: 'line', from: { x: bounds.left, y: a.y }, to: { x: bounds.right, y: a.y } })
      label = { x: bounds.left + 5, y: a.y - 4 }
    } else if (spec.kind === 'zone') {
      const x = Math.max(bounds.left, Math.min(a.x, b.x)), right = Math.min(bounds.right, Math.max(a.x, b.x))
      const y = Math.max(bounds.top, Math.min(a.y, b.y)), bottom = Math.min(bounds.bottom, Math.max(a.y, b.y))
      if (x > right || y > bottom) return null
      result.push({ type: 'rect', x, y, width: right - x, height: bottom - y, fillOpacity: 0.12 })
      label = { x: x + 4, y: y + 11 }
    } else if (spec.kind === 'marker') {
      if (!contains(bounds, a)) return null
      result.push({ type: 'marker', ...a, shape: 'diamond' })
      label = { x: a.x + 7, y: a.y - 4 }
    } else return null
    if (spec.text) result.push({ type: 'text', ...label, text: spec.text })
    figures = result
  }
  const clipped: AnnotationFigure[] = []
  for (const figure of figures) {
    if (figure.type === 'line') {
      const line = clipDrawingLine(figure.from, figure.to, bounds, figure.extend === 'right', figure.extend === 'both')
      if (line) clipped.push({ ...figure, from: line.from, to: line.to })
    } else clipped.push(figure)
  }
  return { spec, figures: clipped, color }
}

function segmentDistance (p: DrawingPoint, a: DrawingPoint, b: DrawingPoint): number {
  const dx = b.x - a.x, dy = b.y - a.y
  const ratio = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p.x - a.x - ratio * dx, p.y - a.y - ratio * dy)
}

/** Mobile paint and picking share the same clipped figures, including plan bands and fibonacci levels. */
export function hitsAnnotation (annotation: ProjectedAnnotation, p: DrawingPoint, fontScale = 1): boolean {
  return annotation.figures.some(f => {
    switch (f.type) {
      case 'line': return segmentDistance(p, f.from, f.to) < 12
      case 'polyline': return f.points.some((b, i) => i > 0 && segmentDistance(p, f.points[i - 1], b) < 12)
      case 'marker': return Math.hypot(p.x - f.x, p.y - f.y) <= 20
      case 'rect': return p.x >= f.x - 5 && p.x <= f.x + f.width + 5 && p.y >= f.y - 5 && p.y <= f.y + f.height + 5
      case 'text': {
        const box = labelBounds(f, fontScale)
        return p.x >= box.left - 4 && p.x <= box.right + 4 && p.y >= box.top - 4 && p.y <= box.bottom + 4
      }
    }
  })
}

/** One focus position per on-screen annotation. */
export function annotationPosition (entry: ProjectedAnnotation, bounds: DrawingBounds): DrawingPoint | null {
  const center = (x: number, y: number) => ({ x: Math.max(bounds.left, Math.min(x, bounds.right)), y: Math.max(bounds.top, Math.min(y, bounds.bottom)) })
  for (const f of entry.figures) {
    if ((f.type === 'text' || f.type === 'marker') && contains(bounds, f)) return center(f.x, f.y)
    if (f.type === 'line') return center((f.from.x + f.to.x) / 2, (f.from.y + f.to.y) / 2)
    if (f.type === 'rect' && f.x <= bounds.right && f.x + f.width >= bounds.left && f.y <= bounds.bottom && f.y + f.height >= bounds.top) {
      return center((Math.max(f.x, bounds.left) + Math.min(f.x + f.width, bounds.right)) / 2,
        (Math.max(f.y, bounds.top) + Math.min(f.y + f.height, bounds.bottom)) / 2)
    }
    if (f.type === 'polyline') {
      for (let i = 1; i < f.points.length; i++) {
        const clipped = clipDrawingLine(f.points[i - 1], f.points[i], bounds)
        if (clipped) return center((clipped.from.x + clipped.to.x) / 2, (clipped.from.y + clipped.to.y) / 2)
      }
    }
  }
  return null
}
