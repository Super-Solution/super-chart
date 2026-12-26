import { nearestChartIndex, axisStrip, derivePrecision, formatBarDate, timeAxisTicks, futureBarTime, sessionLayout, formatFigureValue, type FinancialChartModel, type ChartCandlePoint, type EngineRenderFrame, type EngineRenderOptions, type BarDateRequestType, type TickFader } from '@supersolutions/super-chart-core'
import { rectPainter, meanSpacing } from './rectPainter'
import { paintPriceSeries } from './seriesRenderer'
import { typicalPrice, halfBarWidth } from './geometry'
import { timeLabelCentre } from './badge'
import { paintLegend, legendRowBoxes, paneFigure, seriesColors, type LegendPalette, type LegendRowBox } from './legend'
import { colors, withAlpha, CANVAS_FONT, CANVAS_LABEL_FONT, FONT_SANS } from './tokens'

export type { EngineRenderOptions } from '@supersolutions/super-chart-core'

/** The theme's palette with the host's single-colour overrides applied. */
interface Palette {
  background: string
  grid: string
  text: string
  ink: string
  inkMuted: string
  up: string
  down: string
  flat: string
  line: string
  font: string
  upBar: string
  downBar: string
  crosshair: string
  tagFill: string
  tagText: string
  onMarket: string
  indicator: readonly [string, string, string]
}
function palette (options: EngineRenderOptions): Palette {
  const c = colors(options.theme)
  const up = options.up ?? c.up, down = options.down ?? c.down, background = options.background ?? c.surface
  return {
    background,
    grid: options.grid ?? c.line,
    text: options.text ?? c.inkMuted,
    ink: c.ink,
    inkMuted: c.inkMuted,
    up,
    down,
    flat: c.flat,
    line: options.line ?? c.ink,
    font: options.font ?? CANVAS_FONT,
    upBar: options.barOpacity !== undefined ? withAlpha(up, options.barOpacity) : options.up === undefined ? c.upBar : withAlpha(up, 0.42),
    downBar: options.barOpacity !== undefined ? withAlpha(down, options.barOpacity) : options.down === undefined ? c.downBar : withAlpha(down, 0.42),
    crosshair: options.crosshair ?? c.lineStrong,
    tagFill: c.ink,
    tagText: background,
    onMarket: c.onMarket,
    indicator: options.indicatorColors === undefined ? c.indicator : [options.indicatorColors[0] ?? c.indicator[0], options.indicatorColors[1] ?? c.indicator[1], options.indicatorColors[2] ?? c.indicator[2]]
  }
}
// Axis labels are painted a few times per frame. Reuse Intl setup without retaining chart history.
const timeFormats = new Map<string, Intl.DateTimeFormat>()
function timeFormat (timeZone: string): Intl.DateTimeFormat {
  let format = timeFormats.get(timeZone)
  if (format !== undefined) return format
  format = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
  if (timeFormats.size === 8) timeFormats.delete(timeFormats.keys().next().value as string)
  timeFormats.set(timeZone, format)
  return format
}
function precision (value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) ? Math.max(0, Math.min(20, Math.trunc(value))) : 2
}
const dateLabels = new Map<string, string>()
function boundedSet<T> (cache: Map<string, T>, key: string, value: T): T {
  if (cache.size >= 512) cache.delete(cache.keys().next().value as string)
  cache.set(key, value)
  return value
}
function timeLabel (displayDtf: Intl.DateTimeFormat, timestamp: number, options: EngineRenderOptions, type: BarDateRequestType, format = 'HH:mm'): string {
  if (!Number.isFinite(timestamp) || Math.abs(timestamp) > 8.64e15) return String(timestamp)
  const key = JSON.stringify([options.timeZone ?? 'UTC', timestamp, options.timespan ?? '', options.symbolTimezone, type, format])
  const cached = dateLabels.get(key)
  return cached ?? boundedSet(dateLabels, key, formatBarDate({ displayDtf, timestamp, timespan: options.timespan ?? '', symbolTimezone: options.symbolTimezone, type, format }))
}
function ready (m: FinancialChartModel): boolean {
  const g = m.geometry
  return Number.isFinite(g.width) && Number.isFinite(g.height) && g.width > 0 && g.height > 0 &&
    Number.isFinite(g.left) && Number.isFinite(g.top) && Number.isFinite(g.plotWidth) && Number.isFinite(g.plotHeight) &&
    g.plotWidth > 0 && g.plotHeight > 0
}
/**
 * Shades the area between a line figure and the figure it is `fillTo` (Bollinger, Keltner, Donchian bands, the Ichimoku
 * cloud). Only the stretches where both lines have a value are filled, so a gap in either line is a gap in the shading.
 * With `fillColors` the shade changes colour where the two lines cross, at the crossing and not a bar later.
 */
function paintBandFills (ctx: CanvasRenderingContext2D, frame: EngineRenderFrame, list: ReadonlyArray<FinancialChartModel['plottedSeries'][number]>, swatches: ReadonlyMap<string, string>): void {
  interface Pair { x: number, top: number, bottom: number, above: boolean, value: number }
  for (const series of list) {
    const style = frame.figureStyles?.get(series.source.id)
    const target = style?.fillTo
    if (target === undefined || series.source.type !== 'line') continue
    let owner: unknown
    try { owner = (JSON.parse(series.source.id) as unknown[])[0] } catch { continue }
    const partner = list.find(other => other.source.id === JSON.stringify([owner, target]))
    const single = swatches.get(series.source.id)
    const colors = style?.fillColors ?? (single === undefined ? undefined : [single, single] as const)
    if (partner === undefined || colors === undefined) continue
    const partnerAt = new Map(partner.points.map(point => [point.index, point]))
    const paths: [Path2D, Path2D] = [new Path2D(), new Path2D()]
    let run: Pair[] = []
    let side = 0
    const flush = (): void => {
      if (run.length > 1) {
        const path = paths[side]
        path.moveTo(run[0].x, run[0].top)
        for (const pair of run) path.lineTo(pair.x, pair.top)
        for (let i = run.length - 1; i >= 0; i--) path.lineTo(run[i].x, run[i].bottom)
        path.closePath()
      }
      run = []
    }
    let previous: { index: number, pair: Pair } | null = null
    for (const point of series.points) {
      const other = partnerAt.get(point.index)
      if (other === undefined) { flush(); previous = null; continue }
      const pair: Pair = { x: point.x, top: point.y, bottom: other.y, above: point.value >= other.value, value: point.value - other.value }
      if (previous === null || previous.index !== point.index - 1) { flush(); side = pair.above ? 0 : 1; run.push(pair) } else {
        if (previous.pair.above !== pair.above && previous.pair.value !== 0 && pair.value !== 0) {
          // The lines cross between the two bars: close this colour at the crossing and open the other from it.
          const t = previous.pair.value / (previous.pair.value - pair.value)
          const x = previous.pair.x + (pair.x - previous.pair.x) * t, y = previous.pair.top + (pair.top - previous.pair.top) * t
          run.push({ x, top: y, bottom: y, above: previous.pair.above, value: 0 })
          flush(); side = pair.above ? 0 : 1; run.push({ x, top: y, bottom: y, above: pair.above, value: 0 })
        }
        run.push(pair)
      }
      previous = { index: point.index, pair }
    }
    flush()
    ctx.save()
    try {
      ctx.globalAlpha = 0.08; ctx.setLineDash([])
      for (const [index, path] of paths.entries()) { ctx.fillStyle = colors[index]; ctx.fill(path) }
    } finally { ctx.restore() }
  }
}

function clipPlot (ctx: CanvasRenderingContext2D, m: FinancialChartModel): void {
  const g = m.geometry
  ctx.beginPath(); ctx.rect(g.left, g.top, g.plotWidth, g.plotHeight); ctx.clip()
}
interface CloseGeometry { points: Array<{ x: number, y: number, index: number }>, stroke?: Path2D, area?: Path2D }
const closeGeometry = new WeakMap<FinancialChartModel, CloseGeometry>()
function closePoints (m: FinancialChartModel): CloseGeometry {
  let geometry = closeGeometry.get(m)
  if (geometry !== undefined) return geometry
  geometry = { points: [] }
  for (const candle of m.plottedCandles) {
    const y = m.y(candle.c)
    if (Number.isFinite(candle.x) && Number.isFinite(y)) geometry.points.push({ x: candle.x, y, index: candle.index })
  }
  closeGeometry.set(m, geometry)
  return geometry
}
function closePath (target: Pick<CanvasRenderingContext2D, 'moveTo' | 'lineTo' | 'closePath'>, m: FinancialChartModel, area: boolean): void {
  let previous = -2, firstX = 0, lastX = 0, open = false
  for (const point of closePoints(m).points) {
    if (point.index !== previous + 1) {
      if (area && open) { target.lineTo(lastX, m.geometry.bottom); target.lineTo(firstX, m.geometry.bottom); target.closePath() }
      target.moveTo(point.x, point.y); firstX = point.x; open = true
    } else target.lineTo(point.x, point.y)
    previous = point.index; lastX = point.x
  }
  if (area && open) { target.lineTo(lastX, m.geometry.bottom); target.lineTo(firstX, m.geometry.bottom); target.closePath() }
}
function paintClose (ctx: CanvasRenderingContext2D, m: FinancialChartModel, area: boolean): void {
  if (typeof Path2D !== 'undefined') {
    const geometry = closePoints(m), key = area ? 'area' : 'stroke'
    let path = geometry[key]
    if (path === undefined) { path = new Path2D(); closePath(path, m, area); geometry[key] = path }
    if (area) ctx.fill(path); else ctx.stroke(path)
  } else {
    ctx.beginPath(); closePath(ctx, m, area)
    if (area) ctx.fill(); else ctx.stroke()
  }
}
const envelopes = new WeakMap<FinancialChartModel, readonly ChartCandlePoint[]>()
/** Explicit pixel-envelope paint mode: first open, last close, all highs/lows. Never changes the public model. */
function candleEnvelope (m: FinancialChartModel): readonly ChartCandlePoint[] {
  if (m.plottedCandles.length <= m.geometry.plotWidth) return m.plottedCandles
  const cached = envelopes.get(m)
  if (cached !== undefined) return cached
  const result: ChartCandlePoint[] = []
  let bucket = NaN
  for (const candle of m.plottedCandles) {
    const pixel = Math.floor(candle.x)
    if (!Number.isFinite(pixel)) continue
    const previous = result[result.length - 1]
    if (pixel !== bucket || previous === undefined) { result.push({ ...candle }); bucket = pixel; continue }
    previous.c = candle.c; previous.h = Math.max(previous.h, candle.h); previous.l = Math.min(previous.l, candle.l)
    previous.wickTop = Math.min(previous.wickTop, candle.wickTop); previous.wickBottom = Math.max(previous.wickBottom, candle.wickBottom)
    const open = m.y(previous.o), close = m.y(previous.c)
    previous.bodyTop = Math.min(open, close); previous.bodyBottom = Math.max(open, close)
  }
  envelopes.set(m, result)
  return result
}
/** The close of the bar before each visible candle, by candle index, only when colouring by the previous close. */
function previousCloses (frame: EngineRenderFrame, options: EngineRenderOptions): ReadonlyMap<number, number> | undefined {
  if (options.colorByPreviousClose !== true) return undefined
  const bars = frame.snapshot.bars, map = new Map<number, number>()
  for (let i = 0; i < bars.length; i++) {
    const before = i === 0 ? frame.previousClose : bars[i - 1].close
    if (before !== undefined) map.set(i, before)
  }
  return map
}
/**
 * The highest high and the lowest low on screen as a small label next to the bar that made it, with a dot on the extreme
 * itself. The label sits on the side with more room, so it never runs off the plot.
 */
function paintHighLowPins (ctx: CanvasRenderingContext2D, m: FinancialChartModel, p: Palette, options: EngineRenderOptions, digits: number): void {
  const candles = m.plottedCandles, g = m.geometry
  if (candles.length === 0) return
  let hi = candles[0], lo = candles[0]
  for (const candle of candles) { if (candle.h > hi.h) hi = candle; if (candle.l < lo.l) lo = candle }
  const pins = hi === lo || hi.h === lo.l ? [{ candle: hi, price: hi.h }] : [{ candle: hi, price: hi.h }, { candle: lo, price: lo.l }]
  ctx.save()
  try {
    ctx.setLineDash([]); ctx.lineWidth = 1; ctx.font = p.font; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'
    for (const { candle, price } of pins) {
      const y = m.y(price)
      if (!Number.isFinite(y) || !Number.isFinite(candle.x) || y < g.top || y > g.bottom) continue
      const label = options.formatPrice?.(price, digits) ?? price.toFixed(digits)
      const width = Math.ceil(ctx.measureText(label).width) + 12, height = 18, gap = 8
      const room = candle.x - g.left > g.right - candle.x
      const x0 = room ? candle.x - gap - width : candle.x + gap
      const top = Math.min(g.bottom - height, Math.max(g.top, y - height / 2))
      ctx.strokeStyle = p.inkMuted
      ctx.beginPath(); ctx.moveTo(candle.x + (room ? -3 : 3), y); ctx.lineTo(room ? x0 + width : x0, y); ctx.stroke()
      ctx.fillStyle = p.background; ctx.beginPath(); ctx.arc(candle.x, y, 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
      ctx.beginPath(); if (typeof ctx.roundRect === 'function') ctx.roundRect(x0 + 0.5, top + 0.5, width, height, 4); else ctx.rect(x0 + 0.5, top + 0.5, width, height)
      ctx.fillStyle = p.background; ctx.fill(); ctx.stroke()
      ctx.fillStyle = p.text; ctx.fillText(label, x0 + 6, top + height / 2 + 0.5)
    }
  } finally { ctx.restore() }
}

/** +1 up, -1 down, 0 flat: the close against the open. */
function direction (open: number, close: number): number {
  return close > open ? 1 : close < open ? -1 : 0
}

/**
 * Solid bodies, up and down, one line when flat; the hollow looks are chart types of their own
 * (`hollow-candles`, `hollow-down-candles`, `outline-candles`). A path per group, not a stroke per bar.
 */
function paintCandles (ctx: CanvasRenderingContext2D, m: FinancialChartModel, candles: readonly ChartCandlePoint[], half: number, type: 'candles' | 'ohlc', p: Palette, options: EngineRenderOptions = {}, closes?: ReadonlyMap<number, number>): void {
  const bodies = type === 'candles', spacing = meanSpacing(candles.map(candle => candle.x))
  const parts = options.candleParts
  // One colour per part and direction; a part set to `false` is left out, one not set takes the chart's up/down.
  const partColor = (part: 'body' | 'border' | 'wick', group: number): string | null => {
    const setting = parts?.[part]
    if (setting === false) return null
    const own = group > 0 ? setting?.up : group < 0 ? setting?.down : undefined
    return own ?? (group > 0 ? p.up : group < 0 ? p.down : p.flat)
  }
  // The direction a candle is coloured by: its close against its open, or against the previous bar's close.
  const dir = (candle: ChartCandlePoint): number => {
    if (options.colorByPreviousClose === true) {
      const before = closes?.get(candle.index)
      if (before !== undefined && Number.isFinite(before)) return candle.c > before ? 1 : candle.c < before ? -1 : 0
    }
    return direction(candle.o, candle.c)
  }
  ctx.lineWidth = 1
  for (const group of [1, -1, 0]) {
    const wick = partColor('wick', group), border = partColor('border', group), body = partColor('body', group)
    if (wick !== null) {
      ctx.strokeStyle = wick
      ctx.beginPath()
      for (const candle of candles) {
        if (dir(candle) !== group) continue
        ctx.moveTo(candle.x, candle.wickTop); ctx.lineTo(candle.x, candle.wickBottom)
        if (type === 'ohlc') {
          const openY = m.y(candle.o), closeY = m.y(candle.c)
          ctx.moveTo(candle.x - half, openY); ctx.lineTo(candle.x, openY)
          ctx.moveTo(candle.x, closeY); ctx.lineTo(candle.x + half, closeY)
        } else if (group === 0 || (dir(candle) !== direction(candle.o, candle.c) && candle.o === candle.c)) {
          ctx.moveTo(candle.x - half, candle.bodyTop); ctx.lineTo(candle.x + half, candle.bodyTop)
        }
      }
      ctx.stroke()
    }
    if (!bodies) continue
    // A flat candle has no body; with colour by previous close a candle that did move still has one.
    const solid = candles.filter(candle => dir(candle) === group && (candle.bodyBottom - candle.bodyTop > 0 || group !== 0))
    if (solid.length === 0) continue
    if (body !== null) {
      ctx.fillStyle = body
      const fill = rectPainter(ctx, 'fill', 2 * half, spacing)
      for (const candle of solid) fill.add(candle.x - half, candle.bodyTop, 2 * half, Math.max(1, candle.bodyBottom - candle.bodyTop))
      fill.end()
    }
    // The border only shows once it differs from the body, and needs room: a body a few pixels wide is all border.
    if (border !== null && (border !== body || parts?.border !== undefined) && half >= 2) {
      ctx.strokeStyle = border
      ctx.beginPath()
      for (const candle of solid) ctx.rect(candle.x - half + 0.5, candle.bodyTop + 0.5, 2 * half - 1, Math.max(1, candle.bodyBottom - candle.bodyTop) - 1)
      ctx.stroke()
    }
  }
}

/**
 * The bars of the time axis: the visible ones, and, when the view scrolls past the newest bar, empty future slots with
 * the times they would have, so the axis keeps naming time there as it does left of the data. Slots only for what is shown.
 */
function axisSlots (m: FinancialChartModel, snapshot: EngineRenderFrame['snapshot'], options: EngineRenderOptions): { timestamps: number[], positions: number[] } {
  const timestamps = m.xKeys as number[], positions = m.xPositions, tail = snapshot.tailTimes
  const span = snapshot.viewport.i1 - snapshot.viewport.i0
  if (tail === undefined || snapshot.dataStart === undefined || !(span > 0)) return { timestamps, positions }
  const g = m.geometry
  const slots = Math.min(MAX_FUTURE_SLOTS, Math.floor(snapshot.viewport.i1) - snapshot.length + 1)
  if (slots < 1) return { timestamps, positions }
  const ts = timestamps.slice(), xs = Array.from(positions)
  for (let k = 0; k < slots; k++) {
    const time = futureBarTime(tail, k + 1, options.timespan)
    if (!Number.isFinite(time)) break
    ts.push(time); xs.push(g.left + (snapshot.length + k - snapshot.viewport.i0) / span * g.plotWidth)
  }
  return { timestamps: ts, positions: xs }
}
const MAX_FUTURE_SLOTS = 6000

/** The time of the empty slot under `x` when it lies past the newest bar (NaN elsewhere), for the crosshair's time tag. */
function futureTimeAt (m: FinancialChartModel, snapshot: EngineRenderFrame['snapshot'], x: number, options: EngineRenderOptions): number {
  const tail = snapshot.tailTimes, span = snapshot.viewport.i1 - snapshot.viewport.i0, g = m.geometry
  if (tail === undefined || !(span > 0)) return NaN
  const ahead = Math.round(snapshot.viewport.i0 + (x - g.left) / g.plotWidth * span) - (snapshot.length - 1)
  return ahead >= 1 ? futureBarTime(tail, ahead, options.timespan) : NaN
}
/** Where the time axis puts its ticks (x in pane pixels), the same choice `paintTimeAxis` makes, for a vertical grid to sit on them. */
function timeTickXs (ctx: CanvasRenderingContext2D, m: FinancialChartModel, snapshot: EngineRenderFrame['snapshot'], options: EngineRenderOptions): number[] {
  const g = m.geometry
  if (!(m.xKeys.length > 0 && m.xKeys.every(key => typeof key === 'number'))) return m.xTickIndices.map(index => m.xPositions[index]).filter(Number.isFinite)
  const { timestamps, positions } = axisSlots(m, snapshot, options)
  const sample = ctx.measureText(options.timespan === 'second' ? '00:00:00' : '00:00').width
  return timeAxisTicks(timestamps, positions, { timeZone: options.timeZone, symbolTimezone: options.symbolTimezone, timespan: options.timespan, locale: options.locale, minSpacing: sample + 40, left: g.left, right: g.right })
    .map(tick => positions[tick.index]).filter(Number.isFinite)
}

const BOLD_FONT = /^(\d+)\s/
/** Emphasised (years, months, days) ticks are drawn heavier than times of day. */
function boldFont (font: string): string { return font.replace(BOLD_FONT, '700 ') }
/**
 * The time-axis row: round-time ticks chosen for the width (`timeAxisTicks`), each with a short stroke at its bar and
 * its label clear of the badge and the chart edge. Keys that are not timestamps (category axes) keep the three-point layout.
 */
function paintTimeAxis (ctx: CanvasRenderingContext2D, m: FinancialChartModel, snapshot: EngineRenderFrame['snapshot'], p: Palette, options: EngineRenderOptions): void {
  const g = m.geometry
  const timed = m.xKeys.length > 0 && m.xKeys.every(key => typeof key === 'number')
  const { timestamps, positions } = timed ? axisSlots(m, snapshot, options) : { timestamps: [], positions: m.xPositions }
  let labels: Array<{ index: number, label: string, emphasised: boolean }>
  if (timed) {
    const seconds = options.timespan === 'second'
    const sample = ctx.measureText(seconds ? '00:00:00' : '00:00').width
    labels = timeAxisTicks(timestamps, positions, {
      timeZone: options.timeZone,
      symbolTimezone: options.symbolTimezone,
      timespan: options.timespan,
      locale: options.locale,
      minSpacing: sample + 40,
      left: g.left,
      right: g.right
    }).map(tick => ({ index: tick.index, label: tick.label, emphasised: tick.level === 'year' || tick.level === 'month' || tick.level === 'day' }))
  } else {
    labels = m.xTickIndices.map(index => ({ index, label: String(m.xKeys[index]), emphasised: false }))
  }
  let labelRight = -Infinity
  ctx.fillStyle = p.text; ctx.textAlign = 'center'
  const font = ctx.font, heavy = boldFont(font)
  ctx.strokeStyle = p.grid
  for (const { index, label, emphasised } of labels) {
    ctx.font = emphasised ? heavy : font
    const width = Math.min(ctx.measureText(label).width, Math.max(1, g.width - 8))
    const x = timeLabelCentre(positions[index], width, g.width, 4)
    if (x - width / 2 < labelRight + 8) continue
    ctx.beginPath(); ctx.moveTo(Math.round(positions[index]) + 0.5, g.bottom); ctx.lineTo(Math.round(positions[index]) + 0.5, g.bottom + 4); ctx.stroke()
    ctx.fillStyle = emphasised ? options.text ?? p.ink : p.text
    ctx.fillText(label, x, Math.min(g.height - 8, g.bottom + 18), width)
    labelRight = x + width / 2
  }
  ctx.font = font
}

const DATE_ONLY: ReadonlySet<string> = new Set(['day', 'week', 'month', 'year'])
/**
 * Pre-market and after-hours as a wash behind the bars, and a faint dashed line where a new local date begins, from
 * `options.session`. Intraday periods only (a bar of a day or more has no time of day); bars outside every session are
 * left bare. The wash spans from the middle of the gap before the first extended bar to the middle of the gap after
 * the last, so it meets the next bar's region without a seam.
 */
function paintSession (ctx: CanvasRenderingContext2D, m: FinancialChartModel, p: Palette, options: EngineRenderOptions): void {
  const session = options.session
  if (session === undefined || session === null || DATE_ONLY.has(options.timespan ?? '')) return
  const xs = m.xPositions, count = xs.length, g = m.geometry
  if (count < 2 || !m.xKeys.every(key => typeof key === 'number')) return
  const { kinds, breaks } = sessionLayout(session, m.xKeys as number[])
  const edge = (i: number, side: -1 | 1): number => {
    const j = i + side
    return j < 0 || j >= count ? xs[i] + side * Math.abs(xs[i] - xs[i - side]) / 2 : (xs[i] + xs[j]) / 2
  }
  ctx.fillStyle = colors(options.theme).inkWash
  for (let i = 0; i < count; i++) {
    if (kinds[i] !== 1 && kinds[i] !== 2) continue
    let end = i
    while (end + 1 < count && (kinds[end + 1] === 1 || kinds[end + 1] === 2)) end++
    const left = edge(i, -1), right = edge(end, 1)
    if (Number.isFinite(left) && Number.isFinite(right) && right > left) ctx.fillRect(left, g.top, right - left, g.plotHeight)
    i = end
  }
  ctx.strokeStyle = p.grid; ctx.setLineDash([2, 4]); ctx.beginPath()
  for (let i = 1; i < count; i++) {
    if (breaks[i] === 0) continue
    const x = Math.round(edge(i, -1)) + 0.5
    if (Number.isFinite(x)) { ctx.moveTo(x, g.top); ctx.lineTo(x, g.bottom) }
  }
  ctx.stroke(); ctx.setLineDash([])
}

/**
 * Draw in the frame's logical-pixel coordinate system. The host sets the DPR transform.
 * No data or geometry is recalculated here; inspection and rendering use the same model.
 * Separate indicator panes use the same model and painter without candle geometry.
 */
/** Reused across paints: the label heights drawn so far on one axis. */
const LABEL_YS: number[] = []
const FADE_PASSES = [true, false] as const

export function paintEngineFrame (
  ctx: CanvasRenderingContext2D,
  frame: EngineRenderFrame,
  options: EngineRenderOptions = {},
  /** The price ticks to draw with their opacity, when labels fade as the tick density changes; absent: `model.yTicks`, opaque. */
  ticks?: Pick<TickFader, 'each'>
): void {
  const m = frame.model, g = m.geometry
  if (!ready(m)) return
  const eachTick = ticks !== undefined ? (visit: (value: number, opacity: number, entering: boolean) => void) => { ticks.each(visit) } : (visit: (value: number, opacity: number, entering: boolean) => void) => { for (const tick of m.yTicks) visit(tick, 1, true) }
  const p = palette(options)
  const digits = precision(options.pricePrecision ?? frame.pricePrecision ?? derivePrecision(frame.snapshot.bars))
  const bars = frame.snapshot.bars
  // The last price is the newest bar's, also while the view is scrolled back; its tag stays on the axis at the nearer edge
  // when the price is off the visible range, and its line is only drawn while the price is in range.
  const last = frame.indicatorPane === true ? undefined : frame.snapshot.latestBar ?? bars[bars.length - 1]
  const rawY = last === undefined ? NaN : m.y(last.close)
  const lastInRange = Number.isFinite(rawY) && rawY >= g.top && rawY <= g.bottom
  const lastY = Number.isFinite(rawY) ? Math.max(g.top + 9, Math.min(g.bottom - 9, rawY)) : NaN
  const lastMode = options.lastPrice ?? 'label-line'
  const showLast = lastMode !== 'none' && last !== undefined && Number.isFinite(lastY)
  const lastColor = last === undefined ? p.flat : [p.down, p.flat, p.up][direction(last.open, last.close) + 1]
  // The highest high and lowest low of the bars on screen, only on the price pane and only when they are not the same level.
  const extremes: Array<{ price: number, y: number }> = []
  if (options.highLowLines === true && frame.indicatorPane !== true && bars.length > 0) {
    let hi = -Infinity, lo = Infinity
    for (const bar of bars) { if (bar.high > hi) hi = bar.high; if (bar.low < lo) lo = bar.low }
    for (const price of hi > lo ? [hi, lo] : Number.isFinite(hi) ? [hi] : []) {
      const y = m.y(price)
      if (Number.isFinite(y) && y >= g.top && y <= g.bottom) extremes.push({ price, y })
    }
  }
  // The average close of the bars on screen, drawn like the extremes (a dashed line, an outline tag).
  if (options.averageLine === true && frame.indicatorPane !== true && bars.length > 0) {
    let sum = 0, count = 0
    for (const bar of bars) if (Number.isFinite(bar.close)) { sum += bar.close; count++ }
    const price = count > 0 ? sum / count : NaN, y = m.y(price)
    if (Number.isFinite(y) && y >= g.top && y <= g.bottom) extremes.push({ price, y })
  }
  ctx.save()
  try {
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'
    ctx.setLineDash([]); ctx.lineWidth = 1
    ctx.fillStyle = p.background
    ctx.fillRect(0, 0, g.width, g.height)
    ctx.font = p.font
    ctx.textBaseline = 'middle'

    ctx.save()
    try {
      clipPlot(ctx, m)
      paintSession(ctx, m, p, options)
      // Price levels by default (time is read from the axis); `gridLines` adds the time ticks or removes either.
      const grid = options.gridLines ?? 'horizontal'
      ctx.strokeStyle = p.grid
      if (grid === 'horizontal' || grid === 'both') {
        // Lines of ticks that are fading in or out are stroked one by one at their opacity, after the opaque ones.
        let fadingLines = false
        ctx.beginPath()
        eachTick((tick, opacity) => {
          if (opacity < 1) { fadingLines = true; return }
          const y = Math.round(m.y(tick)) + 0.5
          ctx.moveTo(g.left, y); ctx.lineTo(g.right, y)
        })
        ctx.stroke()
        if (fadingLines) {
          eachTick((tick, opacity) => {
            if (opacity >= 1) return
            const y = Math.round(m.y(tick)) + 0.5
            ctx.globalAlpha = opacity; ctx.beginPath(); ctx.moveTo(g.left, y); ctx.lineTo(g.right, y); ctx.stroke()
          })
          ctx.globalAlpha = 1
        }
      }
      ctx.beginPath()
      if ((grid === 'vertical' || grid === 'both') && frame.indicatorPane !== true) {
        for (const tickX of timeTickXs(ctx, m, frame.snapshot, options)) { const x = Math.round(tickX) + 0.5; ctx.moveTo(x, g.top); ctx.lineTo(x, g.bottom) }
      }
      ctx.stroke()

      if (frame.levels !== undefined && frame.levels.length > 0) {
        // Reference levels of an oscillator (RSI 30/70, CCI ±100, a zero line): dashed and quieter than any series.
        ctx.save()
        try {
          ctx.strokeStyle = p.text; ctx.globalAlpha = 0.45; ctx.setLineDash([4, 4]); ctx.beginPath()
          for (const level of frame.levels) {
            const raw = m.y(level)
            if (!Number.isFinite(raw)) continue
            const y = Math.round(raw) + 0.5
            ctx.moveTo(g.left, y); ctx.lineTo(g.right, y)
          }
          ctx.stroke()
        } finally { ctx.restore() }
      }

      if (frame.indicatorPane !== true && options.watermark !== undefined && options.watermark !== null && options.watermark.title !== '') {
        // Behind everything: the symbol and what it is, faint enough that no candle or line loses to it.
        const mark = options.watermark, size = Math.max(14, Math.min(g.plotHeight * 0.22, g.plotWidth * 0.1, 96))
        ctx.save()
        try {
          ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = p.ink; ctx.globalAlpha = 0.04
          const cx = (g.left + g.right) / 2, cy = (g.top + g.bottom) / 2 + (mark.subtitle === undefined ? size * 0.35 : -size * 0.05)
          ctx.font = `700 ${size}px ${FONT_SANS}`; ctx.fillText(mark.title, cx, cy, g.plotWidth - 24)
          if (mark.subtitle !== undefined && mark.subtitle !== '') { ctx.font = `500 ${Math.max(11, size * 0.3)}px ${FONT_SANS}`; ctx.fillText(mark.subtitle, cx, cy + size * 0.5, g.plotWidth - 24) }
        } finally { ctx.restore() }
      }

      const type = options.chartType ?? 'candles'
      const span = frame.snapshot.viewport.i1 - frame.snapshot.viewport.i0
      const half = (type !== 'line' && type !== 'area') || m.plottedSeries.some(series => series.source.type === 'bar') ? halfBarWidth(m, frame.snapshot.dataStart !== undefined && span > 0 ? g.plotWidth / span : undefined) : 0
      const colorMemo = new Map<string, string>()
      seriesColors.set(m, colorMemo)
      const paintSeries = (list: ReadonlyArray<FinancialChartModel['plottedSeries'][number]>): void => {
        // Lines without their own colour take the pane's slots in order; a fourth
        // and later line is ink-muted and dashed. Bars follow the candle (volume)
        // or their sign around the base (histograms).
        let slot = 0
        let directions: Map<unknown, number> | null = null
        for (const series of list) {
          const style = frame.figureStyles?.get(series.source.id)
          const own = series.source.color
          if (series.source.type === 'bar') {
            const base = Math.max(m.min, Math.min(m.max, style?.base ?? 0))
            const zero = series.zeroY !== undefined ? series.zeroY : Math.max(g.top, Math.min(g.bottom, m.y(base)))
            const signed = series.points.some(point => point.value < base), barSpacing = meanSpacing(series.points.map(point => point.x))
            if (own === undefined && !signed && directions === null) directions = new Map(bars.map(bar => [bar.timestamp, direction(bar.open, bar.close)]))
            // `momentum`: each sign has a strong shade (the bar moved away from the base) and a dim one (it moved back).
            const momentum = style?.momentum === true && own === undefined
            const rose = new Map<number, boolean>()
            if (style?.byChange === true && own === undefined) {
              let before: { index: number, value: number } | null = null
              for (const point of series.points) {
                rose.set(point.index, before === null || before.index !== point.index - 1 || point.value >= before.value)
                before = point
              }
            }
            const strong = new Map<number, boolean>()
            if (momentum) {
              let before: { index: number, value: number } | null = null
              for (const point of series.points) {
                strong.set(point.index, before === null || before.index !== point.index - 1 || (point.value >= base ? point.value >= before.value : point.value <= before.value))
                before = point
              }
            }
            for (const rising of [true, false]) {
              for (const bold of momentum ? [true, false] : [true]) {
                ctx.fillStyle = own ?? (rising ? p.upBar : p.downBar)
                ctx.globalAlpha = bold ? 1 : 0.45
                const bars = rectPainter(ctx, 'fill', half * 2, barSpacing)
                for (const point of series.points) {
                  const up = own !== undefined || (rose.size > 0 ? rose.get(point.index) === true : signed ? point.value >= base : directions?.get(point.key) !== -1)
                  if (up !== rising || (momentum && strong.get(point.index) !== bold)) continue
                  bars.add(point.x - half, Math.min(zero, point.y), half * 2, Math.max(1, Math.abs(point.y - zero)))
                }
                bars.end()
                ctx.globalAlpha = 1
              }
              if (own !== undefined) break
            }
            continue
          }
          let color = own, dash = style?.dash
          if (color === undefined) {
            color = slot < p.indicator.length ? p.indicator[slot] : p.inkMuted
            if (slot >= p.indicator.length && dash === undefined) dash = [4, 3]
            slot++
          }
          colorMemo.set(series.source.id, color)
          ctx.lineWidth = style?.lineWidth ?? 1.5
          ctx.setLineDash(dash === undefined ? [] : [...dash])
          ctx.strokeStyle = ctx.fillStyle = color
          if (series.source.type === 'scatter') {
            ctx.beginPath()
            for (const point of series.points) { ctx.moveTo(point.x + ctx.lineWidth, point.y); ctx.arc(point.x, point.y, ctx.lineWidth, 0, 2 * Math.PI) }
            ctx.fill(); continue
          }
          ctx.lineJoin = 'round'
          ctx.beginPath()
          let previous = -2
          for (const point of series.points) {
            // The model filters null/non-finite values. Index discontinuities still identify those gaps.
            if (point.index !== previous + 1) ctx.moveTo(point.x, point.y)
            else ctx.lineTo(point.x, point.y)
            previous = point.index
          }
          ctx.stroke()
        }
        paintBandFills(ctx, frame, list, colorMemo)
      }
      // Overlay bands (volume) sit behind the price series, on a scale of their own.
      paintSeries(m.plottedSeries.filter(series => series.zeroY !== undefined))
      if (paintPriceSeries(ctx, frame, { ...options, up: p.up, down: p.down, line: p.line, text: p.text, background: p.background }, half)) {
        // Extended series share this clip and the exact same price transform.
      } else if (type === 'line' || type === 'area') {
        if (type === 'area') {
          ctx.fillStyle = options.line === undefined ? colors(options.theme).inkWash : p.line
          ctx.globalAlpha = options.line === undefined ? 1 : 0.14
          paintClose(ctx, m, true); ctx.globalAlpha = 1
        }
        ctx.strokeStyle = p.line; ctx.lineWidth = 2; ctx.lineJoin = 'round'
        paintClose(ctx, m, false)
      } else {
        // Density changes only the paint list; raw data, inspection and indicator rows remain exact.
        const candles = options.candleDensity === 'pixel-envelope' ? candleEnvelope(m) : m.plottedCandles
        paintCandles(ctx, m, candles, half, type === 'ohlc' ? 'ohlc' : 'candles', p, options, previousCloses(frame, options))
      }

      paintSeries(m.plottedSeries.filter(series => series.zeroY === undefined))
      ctx.setLineDash([])

      if (showLast && lastInRange && lastMode === 'label-line') {
        const y = Math.round(lastY) + 0.5
        ctx.strokeStyle = lastColor; ctx.lineWidth = 1; ctx.setLineDash([2, 3])
        ctx.beginPath(); ctx.moveTo(g.left, y); ctx.lineTo(g.right, y); ctx.stroke(); ctx.setLineDash([])
      }
      if (options.highLowPins === true && frame.indicatorPane !== true) paintHighLowPins(ctx, m, p, options, digits)
      for (const extreme of extremes) {
        const y = Math.round(extreme.y) + 0.5
        ctx.strokeStyle = p.inkMuted; ctx.lineWidth = 1; ctx.setLineDash([4, 4])
        ctx.beginPath(); ctx.moveTo(g.left, y); ctx.lineTo(g.right, y); ctx.stroke(); ctx.setLineDash([])
      }
    } finally { ctx.restore() }

    if (frame.indicatorPane === true && frame.title !== undefined && options.legend === false) {
      ctx.font = CANVAS_LABEL_FONT; ctx.fillStyle = p.text; ctx.textAlign = 'left'
      ctx.fillText(frame.title, g.left + 4, Math.max(8, g.top - 7), Math.max(1, g.plotWidth - 8))
      ctx.font = p.font
    }
    // Price labels never collide with each other or with the last-price tag.
    const strip = axisStrip(g)
    ctx.fillStyle = p.text; ctx.textAlign = strip.align
    if (ticks === undefined) {
      let previousY = -Infinity
      for (const tick of [...m.yTicks].sort((a, b) => m.y(a) - m.y(b))) {
        const y = m.y(tick)
        if (y - previousY < 12 || (showLast && Math.abs(y - lastY) < 14)) continue
        ctx.fillText(options.formatPrice?.(tick, digits) ?? tick.toFixed(digits), strip.textX, y, Math.max(1, strip.width - 10))
        previousY = y
      }
    } else {
      // Opaque labels first, by the same spacing rule, then arriving ones, then leaving ones: a fading label is drawn only where
      // it clears every label drawn so far, so during a crossfade (a step of 20 becoming 25) the new labels win the space.
      const drawn = LABEL_YS; drawn.length = 0
      // A leaving label needs more room than the usual 12 px, so a crossfade never reads as two crowded columns of numbers.
      const clear = (y: number, room = 12): boolean => {
        if (showLast && Math.abs(y - lastY) < 14) return false
        for (let i = 0; i < drawn.length; i++) if (Math.abs(drawn[i] - y) < room) return false
        return true
      }
      const label = (tick: number, y: number): void => { ctx.fillText(options.formatPrice?.(tick, digits) ?? tick.toFixed(digits), strip.textX, y, Math.max(1, strip.width - 10)); drawn.push(y) }
      eachTick((tick, opacity) => { if (opacity < 1) return; const y = m.y(tick); if (clear(y)) label(tick, y) })
      for (const arriving of FADE_PASSES) {
        eachTick((tick, opacity, entering) => {
          if (opacity >= 1 || entering !== arriving) return
          const y = m.y(tick)
          if (!clear(y, arriving ? 12 : 22)) return
          ctx.globalAlpha = opacity; label(tick, y)
        })
      }
      ctx.globalAlpha = 1
    }
    if (m.hasRightAxis) {
      ctx.textAlign = 'left'
      for (const tick of m.rightTicks) ctx.fillText(tick.toFixed(digits), g.right + 6, m.y(tick, 'right'), Math.max(1, g.width - g.right - 10))
    }
    if (showLast && last !== undefined) {
      ctx.fillStyle = lastColor
      ctx.fillRect(strip.from + 2, Math.round(lastY) - 9, Math.max(1, strip.width - 4), 18)
      ctx.fillStyle = p.onMarket; ctx.textAlign = strip.align
      ctx.fillText(options.formatPrice?.(last.close, digits) ?? last.close.toFixed(digits), strip.textX, Math.round(lastY), Math.max(1, strip.width - 10))
    }
    // High and low tags: a muted outline tag on the axis, skipped where it would sit on the last-price tag.
    for (const extreme of extremes) {
      if (showLast && Math.abs(extreme.y - lastY) < 18) continue
      ctx.strokeStyle = p.inkMuted; ctx.lineWidth = 1
      ctx.strokeRect(strip.from + 2.5, Math.round(extreme.y) - 8.5, Math.max(1, strip.width - 5), 17)
      ctx.fillStyle = p.text; ctx.textAlign = strip.align
      ctx.fillText(options.formatPrice?.(extreme.price, digits) ?? extreme.price.toFixed(digits), strip.textX, Math.round(extreme.y), Math.max(1, strip.width - 10))
    }
    if (options.showTimeAxis !== false) paintTimeAxis(ctx, m, frame.snapshot, p, options)
  } finally { ctx.restore() }
}

/** The always-on legend, drawn on the cursor layer so a pointer move repaints only it. `x` is the pointer's, or null for the latest bar. */
export function paintEngineLegend (ctx: CanvasRenderingContext2D, frame: EngineRenderFrame, x: number | null, options: EngineRenderOptions = {}): void {
  if (!ready(frame.model)) return
  const p = palette(options)
  const legend: LegendPalette = { background: p.background, ink: p.ink, muted: p.inkMuted, up: p.up, down: p.down, flat: p.flat, font: p.font }
  paintLegend(ctx, frame, x, options, legend, precision(options.pricePrecision ?? frame.pricePrecision ?? derivePrecision(frame.snapshot.bars)))
}

/** The boxes of the legend's indicator rows at rest, in pane pixels, so the workspace can put actions beside them. */
export function engineLegendRowBoxes (ctx: CanvasRenderingContext2D, frame: EngineRenderFrame, options: EngineRenderOptions = {}): LegendRowBox[] {
  if (!ready(frame.model)) return []
  const p = palette(options)
  const legend: LegendPalette = { background: p.background, ink: p.ink, muted: p.inkMuted, up: p.up, down: p.down, flat: p.flat, font: p.font }
  return legendRowBoxes(ctx, frame, options, legend, precision(options.pricePrecision ?? frame.pricePrecision ?? derivePrecision(frame.snapshot.bars)))
}

/** A small second tag under the last-price tag (the bar-close countdown), on the cursor layer so it can change every second at no cost to the plot. */
export function paintEngineLastCaption (ctx: CanvasRenderingContext2D, frame: EngineRenderFrame, text: string, options: EngineRenderOptions = {}): void {
  const m = frame.model, g = m.geometry
  if (!ready(m) || frame.indicatorPane === true || text === '' || options.lastPrice === 'none') return
  const last = frame.snapshot.latestBar ?? frame.snapshot.bars[frame.snapshot.bars.length - 1]
  if (last === undefined) return
  const raw = m.y(last.close)
  if (!Number.isFinite(raw)) return
  const y = Math.max(g.top + 9, Math.min(g.bottom - 9, raw))
  const p = palette(options), strip = axisStrip(g)
  const color = [p.down, p.flat, p.up][direction(last.open, last.close) + 1]
  const top = Math.min(g.bottom - 16, Math.round(y) + 10)
  ctx.save()
  try {
    ctx.font = CANVAS_LABEL_FONT; ctx.textBaseline = 'middle'; ctx.textAlign = strip.align
    ctx.fillStyle = color; ctx.fillRect(strip.from + 2, top, Math.max(1, strip.width - 4), 16)
    ctx.fillStyle = p.onMarket; ctx.fillText(text, strip.textX, top + 8.5, Math.max(1, strip.width - 10))
  } finally { ctx.restore() }
}

/**
 * Draw on a separate cleared cursor layer so pointer moves do not redraw candles.
 *
 * With `options.cursorY` set the crosshair follows the pointer freely on both axes (the readout and the time tag still
 * name the bar beside it). Without it the lines sit on the bar's centre and close, as in earlier versions.
 */
export function paintEngineCursor (
  ctx: CanvasRenderingContext2D,
  frame: EngineRenderFrame,
  x: number,
  options: EngineRenderOptions = {}
): void {
  const m = frame.model, g = m.geometry
  if (!ready(m) || !Number.isFinite(x) || x < g.left || x > g.right) return
  const free = options.cursorY !== undefined
  const index = nearestChartIndex(m, x), hit = frame.inspectBar !== undefined ? frame.inspectBar(x) : frame.inspect(x)
  // Free, the lines still follow the pointer over empty time past the last bar; only the bar-bound parts need a bar.
  if (index === null || (hit === null && !free)) return
  const p = palette(options)
  const indicator = frame.indicatorPane === true
  const bar = hit?.displayBar
  let px: number, py: number, displayed = NaN
  if (free) {
    px = x
    const y = options.cursorY, price = options.cursorPrice
    py = y !== null && y !== undefined && price !== null && price !== undefined && Number.isFinite(y) && Number.isFinite(price) && y >= g.top && y <= g.bottom ? y : NaN
    displayed = Number.isFinite(py) ? options.cursorPrice as number : NaN
  } else {
    if (bar === undefined) return
    const typical = typicalPrice(bar)
    displayed = options.chartType === 'hlc-area' ? Number.isFinite(typical) ? typical : bar.high / 3 + bar.low / 3 + bar.close / 3 : bar.close
    px = m.xPositions[index]; py = m.y(displayed)
    if (!Number.isFinite(px) || (!indicator && !Number.isFinite(py))) return
  }
  const digits = precision(options.pricePrecision ?? frame.pricePrecision ?? derivePrecision(frame.snapshot.bars))
  ctx.save()
  try {
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'
    ctx.strokeStyle = p.crosshair
    ctx.lineWidth = 1; ctx.setLineDash([3, 3])
    ctx.save()
    try {
      clipPlot(ctx, m)
      const cx = Math.round(px) + 0.5, cy = Math.round(py) + 0.5
      ctx.beginPath(); ctx.moveTo(cx, g.top); ctx.lineTo(cx, g.bottom)
      if (free ? Number.isFinite(py) : !indicator) { ctx.moveTo(g.left, cy); ctx.lineTo(g.right, cy) }
      ctx.stroke()
    } finally { ctx.restore() }
    ctx.setLineDash([]); ctx.font = p.font
    ctx.textAlign = 'left'; ctx.textBaseline = 'top'

    // Readout: names muted, values in ink, on the canvas colour.
    if (hit !== null && bar !== undefined && options.legend === false) {
      const parts: Array<[string, string]> = indicator
        ? m.plottedSeries.map(series => {
          // Visible points stay ordered even when warmup/null gaps were filtered.
          let lo = 0, hi = series.points.length
          while (lo < hi) { const mid = (lo + hi) >>> 1; if (series.points[mid].index < index) lo = mid + 1; else hi = mid }
          const point = series.points[lo]?.index === index ? series.points[lo] : undefined
          return [`${series.source.name ?? series.source.id} `, point === undefined ? '—' : formatFigureValue(frame.figureStyles?.get(series.source.id), point.value) ?? String(Number(point.value.toPrecision(6)))]
        })
        : [[hit.mode === 'heikin-ashi' ? 'HA O ' : 'O ', bar.open.toFixed(digits)], ['H ', bar.high.toFixed(digits)], ['L ', bar.low.toFixed(digits)], ['C ', bar.close.toFixed(digits)]]
      const gap = 10
      const width = Math.min(g.plotWidth, parts.reduce((sum, [name, value]) => sum + ctx.measureText(name).width + ctx.measureText(value).width + gap, 8))
      ctx.fillStyle = p.background; ctx.globalAlpha = 0.92
      ctx.fillRect(g.left, g.top, width, 20); ctx.globalAlpha = 1
      let cursor = g.left + 4
      for (const [name, value] of parts) {
        if (cursor > g.left + width) break
        ctx.fillStyle = p.text; ctx.fillText(name, cursor, g.top + 4); cursor += ctx.measureText(name).width
        ctx.fillStyle = p.ink; ctx.fillText(value, cursor, g.top + 4); cursor += ctx.measureText(value).width + gap
      }
    }

    // Tags are ink fills, so they never read as a market colour.
    ctx.textBaseline = 'middle'
    if (Number.isFinite(py) && (free || !indicator)) {
      const y = Math.round(py)
      const text = indicator ? formatFigureValue(paneFigure(frame), displayed) ?? String(Number(displayed.toPrecision(6))) : options.formatPrice?.(displayed, digits) ?? displayed.toFixed(digits)
      const strip = axisStrip(g)
      ctx.fillStyle = p.tagFill; ctx.fillRect(strip.from + 2, y - 9, Math.max(1, strip.width - 4), 18)
      ctx.fillStyle = p.tagText; ctx.textAlign = strip.align
      ctx.fillText(text, strip.textX, y, Math.max(1, strip.width - 10))
    }
    const at = hit !== null ? hit.timestamp : free ? futureTimeAt(m, frame.snapshot, x, options) : NaN
    if (options.showTimeAxis !== false && Number.isFinite(at)) {
      const time = timeLabel(timeFormat(options.timeZone ?? 'UTC'), at, options, 'crosshair')
      const timeWidth = Math.min(g.width - 8, ctx.measureText(time).width + 12)
      const timeX = timeLabelCentre(px, timeWidth, g.width, 2)
      const timeY = Math.min(g.height - 8, g.bottom + 18)
      ctx.fillStyle = p.tagFill; ctx.fillRect(Math.round(timeX - timeWidth / 2), Math.round(timeY) - 9, Math.round(timeWidth), 18)
      ctx.fillStyle = p.tagText; ctx.textAlign = 'center'
      ctx.fillText(time, timeX, Math.round(timeY), timeWidth - 8)
    }
  } finally { ctx.restore() }
}
