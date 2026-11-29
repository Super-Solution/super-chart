import { baselineSegments, halfBarWidth, columnExtents, hlcAreaPoints, stepLinePoints, type Bar } from './geometry'
import { rectPainter, meanSpacing } from './rectPainter'
import { nearestBarIndex, type ChartCandlePoint, type FinancialChartModel, type EngineRenderFrame, type EngineRenderOptions } from '@supersolutions/super-chart-core'
import { colors } from './tokens'

export { ENGINE_CHART_TYPES } from '@supersolutions/super-chart-core'

interface Point { x: number, y: number }

function barsOf (candles: readonly ChartCandlePoint[]): Bar[] {
  return candles.map(bar => ({ open: bar.o, high: bar.h, low: bar.l, close: bar.c, volume: bar.v }))
}
function path (ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y)
  }
}
/** Gaps in filtered data remain gaps in a line or area, including on logarithmic scales. */
function runs (candles: readonly ChartCandlePoint[], y: (value: number) => number, value: (bar: ChartCandlePoint) => number): ChartCandlePoint[][] {
  const result: ChartCandlePoint[][] = []
  let previous = -2, run: ChartCandlePoint[] = []
  for (const candle of candles) {
    if (!Number.isFinite(candle.x) || !Number.isFinite(y(value(candle)))) { previous = -2; continue }
    if (candle.index !== previous + 1) { run = []; result.push(run) }
    run.push(candle); previous = candle.index
  }
  return result
}
function drawBaseline (
  ctx: CanvasRenderingContext2D, model: FinancialChartModel, baseline: number, up: string, down: string, neutral: string
): void {
  const baseY = model.y(baseline)
  if (!Number.isFinite(baseY)) return
  const cross = (a: ChartCandlePoint, b: ChartCandlePoint): Point => {
    const ay = model.y(a.c), by = model.y(b.c)
    // Interpolate the rendered line, so the split meets the baseline under log/reversed scales too.
    const fraction = by === ay ? 0 : Math.max(0, Math.min(1, (baseY - ay) / (by - ay)))
    return { x: a.x + (b.x - a.x) * fraction, y: baseY }
  }
  for (const candles of runs(model.plottedCandles, model.y, candle => candle.c)) {
    const bars = barsOf(candles)
    for (const segment of baselineSegments(bars, baseline)) {
      const points: Point[] = []
      for (let i = segment.from; i <= segment.to; i++) {
        const candle = candles[i]
        if (i === segment.from && (candle.c >= baseline) !== segment.above && i + 1 < candles.length) points.push(cross(candle, candles[i + 1]))
        else points.push({ x: candle.x, y: model.y(candle.c) })
      }
      if (segment.to + 1 < candles.length && (candles[segment.to + 1].c >= baseline) !== segment.above) {
        points.push(cross(candles[segment.to], candles[segment.to + 1]))
      }
      const first = points[0], last = points[points.length - 1]
      if (first === undefined) continue
      const color = segment.above ? up : down
      ctx.fillStyle = ctx.strokeStyle = color
      ctx.beginPath(); ctx.moveTo(first.x, baseY)
      for (const p of points) ctx.lineTo(p.x, p.y)
      ctx.lineTo(last.x, baseY); ctx.closePath()
      ctx.globalAlpha = 0.22; ctx.fill(); ctx.globalAlpha = 1
      ctx.beginPath(); path(ctx, points); ctx.stroke()
    }
  }
  ctx.strokeStyle = neutral; ctx.lineWidth = 1; ctx.setLineDash([4, 4])
  ctx.beginPath(); ctx.moveTo(model.geometry.left, baseY); ctx.lineTo(model.geometry.right, baseY); ctx.stroke()
}

/** A column holds at most this many boxes before the glyphs give way to a solid bar: the page must stay responsive. */
const MAX_GLYPHS = 20_000

/**
 * Point and figure: each candle is one column. An X column (close above open) is drawn in the up colour with crosses,
 * an O column in the down colour with rings. Boxes are counted from the column's price span, so the height of a box
 * follows the price scale (also a logarithmic one). When a box is too small to hold a glyph the column is drawn as
 * one solid bar so the chart still reads.
 */
function paintPointFigure (
  ctx: CanvasRenderingContext2D, model: FinancialChartModel, candles: readonly ChartCandlePoint[], box: number,
  half: number, up: string, down: string, gridColor: string
): void {
  const width = half * 2
  // Box grid across the plot when the boxes are big enough to be told apart.
  const firstBox = Math.floor(model.min / box), lastBox = Math.ceil(model.max / box)
  const probe = Math.abs(model.y((firstBox + 1) * box) - model.y(firstBox * box))
  if (probe >= 6 && lastBox - firstBox <= 600) {
    ctx.strokeStyle = gridColor; ctx.globalAlpha = 0.5; ctx.lineWidth = 1; ctx.beginPath()
    for (let k = firstBox; k <= lastBox; k++) {
      const y = Math.round(model.y(k * box)) + 0.5
      if (Number.isFinite(y)) { ctx.moveTo(model.geometry.left, y); ctx.lineTo(model.geometry.right, y) }
    }
    ctx.stroke(); ctx.globalAlpha = 1
  }
  let glyphs = 0
  for (const candle of candles) {
    if (!Number.isFinite(candle.x)) continue
    const rising = candle.c >= candle.o, low = Math.min(candle.o, candle.c)
    const count = Math.max(1, Math.round(Math.abs(candle.c - candle.o) / box))
    const color = rising ? up : down
    const base = Math.round(low / box)
    const yTop = model.y((base + count) * box), yBottom = model.y(base * box)
    if (!Number.isFinite(yTop) || !Number.isFinite(yBottom)) continue
    const cell = Math.abs(yBottom - yTop) / count
    if (cell < 5 || width < 5 || glyphs + count > MAX_GLYPHS) {
      ctx.fillStyle = color; ctx.globalAlpha = 0.85
      ctx.fillRect(candle.x - Math.max(0.5, half * 0.6), Math.min(yTop, yBottom), Math.max(1, half * 1.2), Math.max(1, Math.abs(yBottom - yTop)))
      ctx.globalAlpha = 1
      continue
    }
    glyphs += count
    ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath()
    const r = Math.min(width, cell) * 0.36
    for (let k = 0; k < count; k++) {
      const top = model.y((base + k + 1) * box), bottom = model.y((base + k) * box)
      const cy = (top + bottom) / 2
      if (rising) { ctx.moveTo(candle.x - r, cy - r); ctx.lineTo(candle.x + r, cy + r); ctx.moveTo(candle.x - r, cy + r); ctx.lineTo(candle.x + r, cy - r) }
      else { ctx.moveTo(candle.x + r, cy); ctx.ellipse(candle.x, cy, r, r, 0, 0, Math.PI * 2) }
    }
    ctx.stroke()
  }
}

/** Extended price-series types only. The caller owns plot clipping and paints indicators separately. */
export function paintPriceSeries (
  ctx: CanvasRenderingContext2D,
  frame: EngineRenderFrame,
  options: EngineRenderOptions = {},
  bodyHalfWidth?: number
): boolean {
  const type = options.chartType ?? 'candles'
  if (type === 'candles' || type === 'ohlc' || type === 'line' || type === 'area') return false
  const model = frame.model, candles = model.plottedCandles, half = bodyHalfWidth ?? halfBarWidth(model), spacing = meanSpacing(candles.map(candle => candle.x))
  const theme = colors(options.theme)
  const up = options.up ?? theme.up, down = options.down ?? theme.down, line = options.line ?? theme.ink
  const color = (rising: boolean): string => rising ? up : down
  ctx.save()
  try {
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.setLineDash([])
    ctx.lineWidth = 1.5; ctx.strokeStyle = ctx.fillStyle = line
    switch (type) {
      case 'hollow-candles': case 'outline-candles': case 'hollow-down-candles': {
        for (let group = 0; group < 2; group++) {
          const rising = group === 0
          const hollow = type === 'outline-candles' || (type === 'hollow-candles' ? rising : !rising)
          ctx.strokeStyle = ctx.fillStyle = color(rising); ctx.lineWidth = 1
          ctx.beginPath()
          for (const candle of candles) {
            if ((candle.c >= candle.o) !== rising) continue
            const { bodyTop, bodyBottom, wickTop, wickBottom } = candle
            if (!Number.isFinite(bodyTop) || !Number.isFinite(bodyBottom) || !Number.isFinite(wickTop) || !Number.isFinite(wickBottom)) continue
            const height = Math.max(1, bodyBottom - bodyTop), top = (bodyTop + bodyBottom - height) / 2
            ctx.moveTo(candle.x, candle.wickTop); ctx.lineTo(candle.x, top)
            ctx.moveTo(candle.x, top + height); ctx.lineTo(candle.x, candle.wickBottom)
          }
          ctx.stroke()
          const bodies = rectPainter(ctx, hollow ? 'stroke' : 'fill', half * 2, spacing)
          for (const candle of candles) {
            if ((candle.c >= candle.o) !== rising) continue
            const { bodyTop, bodyBottom } = candle
            if (!Number.isFinite(bodyTop) || !Number.isFinite(bodyBottom)) continue
            const height = Math.max(1, bodyBottom - bodyTop)
            bodies.add(candle.x - half, (bodyTop + bodyBottom - height) / 2, half * 2, height)
          }
          bodies.end()
        }
        break
      }
      case 'columns': {
        const extents = columnExtents(frame.snapshot.bars), preceding = frame.previousClose
        if (extents.length > 0 && preceding !== undefined && Number.isFinite(preceding)) {
          extents[0] = { ...extents[0], from: preceding, up: extents[0].to >= preceding }
        }
        for (let group = 0; group < 2; group++) {
          const rising = group === 0
          ctx.fillStyle = color(rising)
          const columns = rectPainter(ctx, 'fill', half * 2, spacing)
          for (const candle of candles) {
            const index = frame.snapshot.bars[candle.index]?.timestamp === candle.t ? candle.index
              : typeof candle.t === 'number' ? nearestBarIndex(frame.snapshot.bars, candle.t) : null
            if (index === null || frame.snapshot.bars[index].timestamp !== candle.t) continue
            const extent = extents[index]
            if (extent.up !== rising) continue
            const a = model.y(extent.from), b = model.y(extent.to)
            if (!Number.isFinite(a) || !Number.isFinite(b)) continue
            columns.add(candle.x - half, Math.min(a, b), half * 2, Math.max(1, Math.abs(b - a)))
          }
          columns.end()
        }
        break
      }
      case 'high-low': {
        ctx.lineWidth = 2
        for (let group = 0; group < 2; group++) {
          const rising = group === 0
          ctx.strokeStyle = color(rising); ctx.beginPath()
          for (const candle of candles) {
            if ((candle.c >= candle.o) !== rising) continue
            const x = candle.x, a = model.y(candle.h), b = model.y(candle.l)
            if (!Number.isFinite(a) || !Number.isFinite(b)) continue
            ctx.moveTo(x, a); ctx.lineTo(x, b)
          }
          ctx.stroke()
        }
        break
      }
      case 'volume-bars': {
        let maximum = 0
        for (const candle of candles) maximum = Math.max(maximum, candle.v ?? 0)
        ctx.lineWidth = 2
        for (let i = 0; i < candles.length; i++) {
          const candle = candles[i], open = model.y(candle.o), close = model.y(candle.c)
          if (!Number.isFinite(open) || !Number.isFinite(close)) continue
          ctx.strokeStyle = color(candle.c >= candle.o); ctx.globalAlpha = 0.25 + 0.65 * (maximum <= 0 ? 0 : Math.max(0, Math.min(1, (candle.v ?? 0) / maximum)))
          ctx.beginPath(); ctx.moveTo(candle.x, candle.wickTop); ctx.lineTo(candle.x, candle.wickBottom)
          ctx.moveTo(candle.x - half, open); ctx.lineTo(candle.x, open)
          ctx.moveTo(candle.x, close); ctx.lineTo(candle.x + half, close); ctx.stroke()
        }
        break
      }
      case 'step-line': case 'hlc-area': case 'line-markers': {
        const hlc = type === 'hlc-area'
        for (const run of runs(candles, model.y, candle => hlc ? candle.h / 3 + candle.l / 3 + candle.c / 3 : candle.c)) {
          const bars = barsOf(run)
          const values = type === 'step-line' ? stepLinePoints(bars) : hlc ? hlcAreaPoints(bars) : bars.map((bar, index) => ({ index, value: bar.close }))
          if (hlc) { for (const value of values) {
            // Avoid overflowing the intermediate H + L + C sum for finite large prices.
            if (!Number.isFinite(value.value)) { const bar = bars[value.index]; value.value = bar.high / 3 + bar.low / 3 + bar.close / 3 }
          } }
          const points = values.map(value => ({ x: run[value.index].x, y: model.y(value.value) })).filter(p => Number.isFinite(p.y))
          if (points.length === 0) continue
          if (hlc) {
            ctx.beginPath(); ctx.moveTo(points[0].x, model.geometry.bottom)
            for (const p of points) ctx.lineTo(p.x, p.y)
            ctx.lineTo(points[points.length - 1].x, model.geometry.bottom); ctx.closePath()
            ctx.globalAlpha = 0.18; ctx.fill(); ctx.globalAlpha = 1
          }
          ctx.lineWidth = 1.75; ctx.beginPath(); path(ctx, points); ctx.stroke()
          if (type === 'line-markers') {
            ctx.beginPath()
            for (const p of points) { ctx.moveTo(p.x + 2.5, p.y); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2) }
            ctx.fill()
          }
        }
        break
      }
      case 'point-figure': {
        const box = options.pointFigureBox
        if (box === undefined || !(box > 0) || !Number.isFinite(box)) return false
        paintPointFigure(ctx, model, candles, box, half, up, down, options.grid ?? theme.line)
        break
      }
      case 'baseline': {
        const baseline = options.baseline ?? frame.snapshot.bars[0]?.close
        if (baseline !== undefined && Number.isFinite(baseline)) drawBaseline(ctx, model, baseline, up, down, options.text ?? theme.inkMuted)
        break
      }
      default: return false
    }
    return true
  } finally { ctx.restore() }
}
