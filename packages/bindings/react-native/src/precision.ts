import type { DrawingGeometry, DrawingPoint, EngineFrame } from '@supersolutions/super-chart-core'

/** Move the sight above the finger, keeping both precision and free placement reachable at plot edges. */
export function drawingSight (frame: EngineFrame, finger: DrawingPoint, lifted: boolean) {
  const g = frame.model.geometry
  return { x: Math.max(g.left, Math.min(g.right, finger.x)), y: Math.max(g.top, Math.min(g.bottom, finger.y - (lifted ? 40 : 0))) }
}

/** Use a pixel threshold: a magnet which is useful on a phone should still allow arbitrary prices. */
export function nearestOHLC (frame: EngineFrame, point: DrawingPoint, radius = 10) {
  const bar = (frame.inspectBar ?? frame.inspect)(point.x)?.displayBar
  if (!bar) return null
  let best: { x: number, y: number, timestamp: number, price: number } | null = null
  let limit = radius
  for (const price of [bar.close, bar.open, bar.high, bar.low]) {
    const p = frame.project(bar.timestamp, price)
    if (!p) continue
    const distance = Math.hypot(p.x - point.x, p.y - point.y)
    if (distance < limit) { best = { ...p, timestamp: bar.timestamp, price }; limit = distance }
  }
  return best
}

/** Limit a candle wick or rectangular body to a chord of the circular magnifier. */
export function lensSegment (x: number, top: number, bottom: number, radius: number, halfWidth: number) {
  const outsideEdge = Math.abs(x) + halfWidth
  if (outsideEdge >= radius) return null
  const extent = Math.sqrt(radius * radius - outsideEdge * outsideEdge)
  const from = Math.max(top, -extent), to = Math.min(bottom, extent)
  return to > from ? { from, to } : null
}

type HitRegion = { line: boolean; x1: number; x2: number; y1: number; y2: number; tolerance: number }

/** Transfer only the selected object's hit regions to the UI runtime. A miss can start panning even if JS is busy. */
export function drawingRegions (item: DrawingGeometry | undefined): HitRegion[] {
  if (!item || item.locked) return []
  const regions: HitRegion[] = []
  const line = (a: DrawingPoint, b: DrawingPoint, tolerance = 14) => {
    regions.push({ line: true, x1: a.x, x2: b.x, y1: a.y, y2: b.y, tolerance })
  }
  const box = (x1: number, y1: number, x2: number, y2: number) => {
    regions.push({ line: false, x1, y1, x2, y2, tolerance: 14 })
  }
  for (const handle of item.handles) line(handle.point, handle.point)
  for (const p of item.primitives) {
    if (p.kind === 'line') line(p.from, p.to)
    else if (p.kind === 'rect') box(p.from.x, p.from.y, p.to.x, p.to.y)
    else if (p.kind === 'label' || p.kind === 'image') box(p.bounds.left, p.bounds.top, p.bounds.right, p.bounds.bottom)
    else if (p.kind === 'ellipse') box(p.center.x - p.radiusX, p.center.y - p.radiusY, p.center.x + p.radiusX, p.center.y + p.radiusY)
    else if (p.kind === 'stroke') {
      for (let i = 1; i < p.points.length; i++) line(p.points[i - 1], p.points[i], 14 + p.width / 2)
    } else if (p.kind === 'polygon' && p.points.length) {
      const xs = p.points.map(v => v.x), ys = p.points.map(v => v.y)
      box(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))
    }
  }
  return regions
}

export function mayEditAt (regions: readonly HitRegion[], x: number, y: number) {
  'worklet'
  for (const r of regions) {
    if (r.line) {
      const dx = r.x2 - r.x1, dy = r.y2 - r.y1
      const t = Math.max(0, Math.min(1, ((x - r.x1) * dx + (y - r.y1) * dy) / (dx * dx + dy * dy || 1)))
      if (Math.hypot(x - r.x1 - t * dx, y - r.y1 - t * dy) <= r.tolerance) return true
    } else if (x >= r.x1 - r.tolerance && x <= r.x2 + r.tolerance && y >= r.y1 - r.tolerance && y <= r.y2 + r.tolerance) return true
  }
  return false
}
