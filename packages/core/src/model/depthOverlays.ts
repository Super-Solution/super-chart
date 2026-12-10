// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Market-depth overlays that the host feeds with its own data: an order-book heatmap and a liquidation map.
 *
 * Super Chart does not fetch, store or invent this data. Order-book depth and liquidation levels come from exchanges
 * (or an aggregator) under the host's own terms, so the chart only defines the shape it accepts and draws it. Both
 * projections are pure: they read the frame and the data and return plain numbers a canvas (or anything else) can draw.
 * Bad input is reported in `status`, never drawn as if it were fine.
 */
import type { EngineFrame } from './frame'
import type { MarketOverlayRect } from './marketOverlays'
import type { MarketBar } from '../types'

/** One resting-liquidity level of an order book: price and the size resting there (any consistent unit). */
export type DepthLevel = readonly [price: number, size: number]
/** The order book at one moment. Bids and asks go in the same list; the heatmap does not tell them apart. */
export interface DepthSnapshot { readonly timestamp: number, readonly levels: readonly DepthLevel[] }

export type DepthOverlayStatus = 'off' | 'ready' | 'empty' | 'invalid-data'

export interface DepthHeatmapOptions {
  /** How size becomes brightness. `sqrt` (default) keeps thin liquidity visible next to walls; `linear` is literal. */
  intensity?: 'linear' | 'sqrt' | 'log'
  /** Share of the non-empty cells that may be brighter than full brightness, from 0.5 to 1. 0.98 means the top 2% saturate. @default 0.98 */
  clip?: number
  /** Most price rows, from 1 to 400. Rows are about 4 px tall and never fewer than 1 px. @default 120 */
  maxRows?: number
  /** Most time columns, from 1 to 1000. @default 300 */
  maxColumns?: number
  /** Snapshots older than this (milliseconds) are not carried forward into later columns. Default: carried until replaced. */
  maxAgeMs?: number
  /**
   * Cells smaller than this (in the snapshots' size unit) are not drawn. Default: none. Together with `ceiling` this is
   * an explicit intensity window; unlike `clip` it does not move with the data on screen, so two charts, or two moments,
   * can be compared on one scale.
   */
  floor?: number
  /** The size that reads as full brightness. Default: the `clip` share of the non-empty cells. When given, `clip` is not used. Must exceed `floor`. */
  ceiling?: number
}

export interface DepthHeatmapFrame {
  readonly bounds: Readonly<{ left: number, right: number, top: number, bottom: number }>
  readonly columns: number
  readonly rows: number
  /** Row-major, row 0 at the top. 0 = nothing resting there, 1 = the clipped maximum. Length is `rows * columns`. */
  readonly intensity: Float32Array
  /** The size that reads as full brightness (after clipping). 0 when `status` is not `ready`. */
  readonly saturationSize: number
  /** Largest single cell, before clipping. */
  readonly peakSize: number
  /** Number of snapshots that fed at least one cell. */
  readonly snapshotsUsed: number
  /** The size of each cell in the snapshots' own unit (same layout as `intensity`), after `floor` and before clipping. Length is `rows * columns`. */
  readonly sizes: Float32Array
  /** Start time (ms) of each column, then the end time of the last: length `columns + 1`. Empty when `status` is not `ready`. */
  readonly columnTimes: Float64Array
  /** Price band of each row, row 0 at the top: lower and upper bound. Length `rows`. */
  readonly rowLow: Float64Array
  readonly rowHigh: Float64Array
  /**
   * Where the grid sits on the plot, in the same pixel space as `bounds`. The grid is anchored to the data (to bar
   * indexes and to round prices), not to the window, so it extends up to one cell past each edge of the plot and a cell
   * keeps its size and place in the data while the chart is panned or scaled. `columnEdges` has `columns + 1` x
   * positions, `rowEdges` has `rows + 1` y positions (top first).
   */
  readonly columnEdges: Float64Array
  readonly rowEdges: Float64Array
  readonly status: DepthOverlayStatus
}

/** Aggregated sorted levels of one snapshot, so a cell's total is two binary searches. Cached per snapshot object. */
interface Ladder { prices: Float64Array, running: Float64Array }
const ladders = new WeakMap<readonly DepthLevel[], Ladder | null>()

function ladderOf (levels: readonly DepthLevel[]): Ladder | null {
  const cached = ladders.get(levels)
  if (cached !== undefined) return cached
  let valid = true
  for (const level of levels) {
    if (!Array.isArray(level) || level.length < 2 || !Number.isFinite(level[0]) || !Number.isFinite(level[1]) || level[1] < 0) { valid = false; break }
  }
  let result: Ladder | null = null
  if (valid) {
    const sorted = [...levels].sort((a, b) => a[0] - b[0])
    const prices = new Float64Array(sorted.length), running = new Float64Array(sorted.length + 1)
    for (let i = 0; i < sorted.length; i++) { prices[i] = sorted[i][0]; running[i + 1] = running[i] + sorted[i][1] }
    result = { prices, running }
  }
  ladders.set(levels, result)
  return result
}
/** First index whose price is at least `price`. */
function lowerBound (prices: Float64Array, price: number): number {
  let lo = 0, hi = prices.length
  while (lo < hi) { const mid = (lo + hi) >> 1; if (prices[mid] < price) lo = mid + 1; else hi = mid }
  return lo
}
/** Total size of the levels with `low <= price < high`. Neighbouring rows share an edge, so no level counts twice. */
function sizeBetween (ladder: Ladder, low: number, high: number): number {
  const from = lowerBound(ladder.prices, low), to = lowerBound(ladder.prices, high)
  return to > from ? ladder.running[to] - ladder.running[from] : 0
}

function integerIn (value: number, min: number, max: number, label: string): number {
  if (!Number.isInteger(value) || value < min || value > max) throw new RangeError(`${label} must be an integer from ${min} to ${max}`)
  return value
}

function emptyHeatmap (bounds: DepthHeatmapFrame['bounds'], status: DepthOverlayStatus): DepthHeatmapFrame {
  const none = new Float32Array(0), noTimes = new Float64Array(0)
  return Object.freeze({ bounds, columns: 0, rows: 0, intensity: none, saturationSize: 0, peakSize: 0, snapshotsUsed: 0, sizes: none, columnTimes: noTimes, rowLow: noTimes, rowHigh: noTimes, columnEdges: noTimes, rowEdges: noTimes, status })
}

/** The smallest round number (1, 2 or 5 times a power of ten) that is at least `value`. */
function roundUp (value: number, mantissas: readonly number[] = [1, 2, 5, 10]): number {
  if (!(value > 0) || !Number.isFinite(value)) return 1
  const power = Math.pow(10, Math.floor(Math.log10(value)))
  for (const m of mantissas) if (m * power >= value * (1 - 1e-12)) return m * power
  return 10 * power
}
/** Row steps: finer than 1-2-5, so a row stays between 4 and about 6.5 px tall. */
const ROW_STEPS = [1, 1.25, 1.6, 2, 2.5, 3.2, 4, 5, 6.5, 8, 10] as const

/** Snapshots checked and sampled per column: more would only repeat the same shape at a growing cost. */
const SAMPLES_PER_COLUMN = 4
/** Non-empty cells looked at to find the clipping size; a sample is enough for a percentile. */
const CLIP_SAMPLE = 4096

/**
 * Order-book heatmap. The plot is cut into time columns (one per bar, or a round number of bars when bars are narrower
 * than 3 px) and price rows (4 px or taller, a round price step; on a logarithmic scale a round ratio). Both are anchored
 * to the data, not to the window: column edges fall on multiples of the bar count and row edges on multiples of the
 * step, so panning or scaling the chart moves the cells but never re-cuts them (a window-fitted grid re-bins on every
 * frame and the blocks shimmer). The step changes only when the zoom crosses a round number. A cell holds the most
 * liquidity that rested in its price band at any of up to four snapshots inside the column; a column with no snapshot
 * of its own carries the last earlier snapshot forward (up to `maxAgeMs`). Columns after the last bar stay empty.
 *
 * Snapshots must be in ascending time order and must not be changed after they are passed in (the sorted form of each is
 * cached against its `levels` array; replace the snapshot instead of editing it). A malformed level in a snapshot that
 * would be drawn (non-finite price, negative or non-finite size) makes the status `invalid-data` and draws nothing.
 */
export function projectDepthHeatmap (frame: EngineFrame, rawBars: readonly MarketBar[], snapshots: readonly DepthSnapshot[], options: DepthHeatmapOptions = {}): DepthHeatmapFrame {
  const g = frame.model.geometry
  const bounds = Object.freeze({ left: g.left, right: g.right, top: g.top, bottom: g.bottom })
  const intensity = options.intensity ?? 'sqrt'
  if (intensity !== 'linear' && intensity !== 'sqrt' && intensity !== 'log') throw new RangeError("Heatmap intensity must be 'linear', 'sqrt' or 'log'")
  const clip = options.clip ?? 0.98
  if (!Number.isFinite(clip) || clip < 0.5 || clip > 1) throw new RangeError('Heatmap clip must be from 0.5 to 1')
  const maxRows = integerIn(options.maxRows ?? 120, 1, 400, 'Heatmap rows')
  const maxColumns = integerIn(options.maxColumns ?? 300, 1, 1000, 'Heatmap columns')
  const floor = options.floor ?? 0
  if (!Number.isFinite(floor) || floor < 0) throw new RangeError('Heatmap floor must be a finite size of 0 or more')
  if (options.ceiling !== undefined && !(Number.isFinite(options.ceiling) && options.ceiling > floor)) throw new RangeError('Heatmap ceiling must be a finite size above the floor')
  if (options.maxAgeMs !== undefined && !(Number.isFinite(options.maxAgeMs) && options.maxAgeMs > 0)) throw new RangeError('Heatmap maxAgeMs must be a positive finite number of milliseconds')
  if (rawBars.length === 0 || snapshots.length === 0 || !(g.right > g.left) || !(g.bottom > g.top)) return emptyHeatmap(bounds, 'empty')
  const view = frame.snapshot.viewport, span = view.i1 - view.i0
  if (!(span > 0)) return emptyHeatmap(bounds, 'empty')
  for (let i = 0; i < snapshots.length; i++) {
    if (!Number.isFinite(snapshots[i].timestamp) || (i > 0 && snapshots[i].timestamp < snapshots[i - 1].timestamp)) return emptyHeatmap(bounds, 'invalid-data')
  }
  const scale = frame.panes[0]?.scale
  if (scale === undefined) return emptyHeatmap(bounds, 'empty')
  // Columns: whole multiples of `stride` bars, so a column always holds the same bars wherever the window is.
  const width = g.right - g.left, height = g.bottom - g.top
  const columnLimit = Math.max(1, Math.min(maxColumns, Math.floor(g.plotWidth / 3)))
  let stride = 1
  const countFor = (step: number): number => Math.ceil(view.i1 / step) - Math.floor(view.i0 / step)
  while (countFor(stride) > columnLimit) stride = roundUp(stride + 1)
  const firstColumn = Math.floor(view.i0 / stride)
  const columns = countFor(stride)
  // Time of a (fractional) bar index; past the last bar the final bar's length is repeated.
  const last = rawBars.length - 1
  const stepAfter = last > 0 ? rawBars[last].timestamp - rawBars[last - 1].timestamp : 60_000
  const timeAt = (index: number): number => {
    if (index <= 0) return rawBars[0].timestamp + index * (rawBars.length > 1 ? rawBars[1].timestamp - rawBars[0].timestamp : stepAfter)
    if (index >= last) return rawBars[last].timestamp + (index - last) * stepAfter
    const left = Math.floor(index), a = rawBars[left].timestamp, b = rawBars[left + 1].timestamp
    return a + (b - a) * (index - left)
  }
  const columnEdges = new Float64Array(columns + 1), columnTimes = new Float64Array(columns + 1)
  for (let c = 0; c <= columns; c++) {
    const index = (firstColumn + c) * stride
    columnEdges[c] = g.left + (index - view.i0) / span * width
    columnTimes[c] = timeAt(index)
  }
  // Rows: price bands cut at multiples of a round step (a round ratio on a log scale), counted from the pixel height.
  const rowLimit = Math.max(1, Math.min(maxRows, Math.floor(height / 4)))
  const pa = scale.value(g.top), pb = scale.value(g.bottom)
  if (!Number.isFinite(pa) || !Number.isFinite(pb)) return emptyHeatmap(bounds, 'empty')
  const hi = Math.max(pa, pb), lo = Math.min(pa, pb)
  if (!(hi > lo)) return emptyHeatmap(bounds, 'empty')
  // A scale whose middle price is not in the middle of the plot is logarithmic: cut it in ratios.
  const geometric = lo > 0 && Math.abs((scale.y((lo + hi) / 2) - g.top) / height - 0.5) > 0.01
  const a0 = geometric ? Math.log(lo) : lo, a1 = geometric ? Math.log(hi) : hi
  const toPrice = (k: number, unit: number): number => geometric ? Math.exp(k * unit) : k * unit
  let unit = roundUp((a1 - a0) / rowLimit, ROW_STEPS)
  const rowCountFor = (u: number): number => Math.ceil(a1 / u) - Math.floor(a0 / u)
  while (rowCountFor(unit) > rowLimit) unit = roundUp(unit * 1.0001, ROW_STEPS)
  const kHigh = Math.ceil(a1 / unit), kLow = Math.floor(a0 / unit)
  const rows = kHigh - kLow
  const reversed = scale.y(toPrice(kHigh, unit)) > scale.y(toPrice(kLow, unit))
  const bandLow = new Float64Array(rows), bandHigh = new Float64Array(rows), rowEdges = new Float64Array(rows + 1)
  for (let r = 0; r < rows; r++) {
    const k = reversed ? kLow + 1 + r : kHigh - r // the band between edges k - 1 and k
    bandLow[r] = toPrice(k - 1, unit); bandHigh[r] = toPrice(k, unit)
    if (!Number.isFinite(bandLow[r]) || !Number.isFinite(bandHigh[r])) return emptyHeatmap(bounds, 'empty')
    rowEdges[r] = scale.y(reversed ? bandLow[r] : bandHigh[r])
  }
  rowEdges[rows] = scale.y(reversed ? bandHigh[rows - 1] : bandLow[rows - 1])
  const cellCount = rows * columns
  const cells = new Float32Array(cellCount)
  const lastDataTime = timeAt(last + 1)
  // Index of the first snapshot strictly after `time`.
  const after = (time: number): number => {
    let lo = 0, hi = snapshots.length
    while (lo < hi) { const mid = (lo + hi) >> 1; if (snapshots[mid].timestamp <= time) lo = mid + 1; else hi = mid }
    return lo
  }
  const used = new Set<number>()
  let peak = 0
  for (let c = 0; c < columns; c++) {
    const startTime = columnTimes[c], endTime = columnTimes[c + 1]
    if (startTime >= lastDataTime || endTime <= rawBars[0].timestamp) continue
    const from = after(startTime), to = after(endTime) // snapshots inside (start, end]
    const picks: number[] = []
    if (to > from) {
      const count = Math.min(SAMPLES_PER_COLUMN, to - from)
      for (let k = 0; k < count; k++) picks.push(count === 1 ? to - 1 : from + Math.round(k * (to - from - 1) / (count - 1)))
    } else if (from > 0) {
      // Nothing inside the column: the last earlier snapshot still stands, unless it is too old to trust.
      const carried = from - 1
      if (options.maxAgeMs === undefined || endTime - snapshots[carried].timestamp <= options.maxAgeMs) picks.push(carried)
    }
    for (const pick of picks) {
      const ladder = ladderOf(snapshots[pick].levels)
      if (ladder === null) return emptyHeatmap(bounds, 'invalid-data')
      used.add(pick)
      for (let r = 0; r < rows; r++) {
        const size = sizeBetween(ladder, bandLow[r], bandHigh[r])
        const at = r * columns + c
        if (size > cells[at]) { cells[at] = size; if (size > peak) peak = size }
      }
    }
  }
  // The floor hides small cells; the peak is then the largest cell that is still drawn.
  if (floor > 0) {
    peak = 0
    for (let i = 0; i < cells.length; i++) { if (cells[i] < floor) cells[i] = 0; else if (cells[i] > peak) peak = cells[i] }
  }
  if (!(peak > 0)) return emptyHeatmap(bounds, 'empty')
  // Full brightness is `ceiling` when the host gave one; otherwise the brightest `1 - clip` of the non-empty cells
  // saturate, so one huge wall does not wash the rest out.
  let saturation: number
  if (options.ceiling !== undefined) saturation = options.ceiling
  else {
    const filled: number[] = []
    const stride = Math.max(1, Math.floor(cells.length / CLIP_SAMPLE))
    for (let i = 0; i < cells.length; i += stride) if (cells[i] > 0) filled.push(cells[i])
    filled.sort((a, b) => a - b)
    saturation = filled.length === 0 ? peak : Math.max(filled[Math.min(filled.length - 1, Math.floor(clip * filled.length))], Number.MIN_VALUE)
  }
  const out = new Float32Array(cells.length)
  const shape = (ratio: number): number => intensity === 'linear' ? ratio : intensity === 'sqrt' ? Math.sqrt(ratio) : Math.log1p(ratio * 99) / Math.log(100)
  for (let i = 0; i < cells.length; i++) if (cells[i] > 0) out[i] = shape(Math.min(1, cells[i] / saturation))
  const rowLow = new Float64Array(rows), rowHigh = new Float64Array(rows)
  for (let r = 0; r < rows; r++) { rowLow[r] = bandLow[r]; rowHigh[r] = bandHigh[r] }
  return Object.freeze({ bounds, columns, rows, intensity: out, saturationSize: saturation, peakSize: peak, snapshotsUsed: used.size, sizes: cells, columnTimes, rowLow, rowHigh, columnEdges, rowEdges, status: 'ready' as const })
}

export interface DepthHeatmapCell {
  readonly column: number
  readonly row: number
  /** Size in this cell; 0 when nothing (or less than the floor) rests there. */
  readonly size: number
  readonly priceLow: number
  readonly priceHigh: number
  readonly timeStart: number
  readonly timeEnd: number
}
export interface DepthHeatmapInspection extends DepthHeatmapCell {
  /**
   * The cells around this one: `(2 * radius + 1)` rows of `(2 * radius + 1)` cells, earlier columns to the left and
   * higher prices at the top; a position outside the plot is `null`. The middle one is this cell.
   */
  readonly neighbourhood: ReadonlyArray<ReadonlyArray<DepthHeatmapCell | null>>
  /** Sum of the sizes in `neighbourhood`. */
  readonly neighbourhoodTotal: number
}

/**
 * Reads the heatmap at a plot position (the same pixel space as `frame.bounds`), for a tooltip or a magnifier. Pure: it
 * only reads the projected frame, so it costs nothing per paint and agrees exactly with what is drawn. Returns null
 * outside the plot or when the heatmap is not `ready`.
 */
export function inspectDepthHeatmap (frame: DepthHeatmapFrame, x: number, y: number, radius = 1): DepthHeatmapInspection | null {
  if (frame.status !== 'ready' || !Number.isFinite(x) || !Number.isFinite(y)) return null
  if (!Number.isInteger(radius) || radius < 0 || radius > 10) throw new RangeError('Inspection radius must be an integer from 0 to 10')
  const { bounds, columns, rows, columnEdges, rowEdges } = frame
  if (x < bounds.left || x >= bounds.right || y < bounds.top || y >= bounds.bottom) return null
  // The grid is anchored to the data, so find the cell by its own edges.
  const find = (edges: Float64Array, at: number, count: number): number => {
    let lo = 0, hi = count - 1
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (edges[mid] <= at) lo = mid; else hi = mid - 1 }
    return lo
  }
  const column = find(columnEdges, x, columns)
  const row = find(rowEdges, y, rows)
  const cellAt = (c: number, r: number): DepthHeatmapCell | null => {
    if (c < 0 || c >= columns || r < 0 || r >= rows) return null
    return Object.freeze({ column: c, row: r, size: frame.sizes[r * columns + c], priceLow: frame.rowLow[r], priceHigh: frame.rowHigh[r], timeStart: frame.columnTimes[c], timeEnd: frame.columnTimes[c + 1] })
  }
  const around: Array<ReadonlyArray<DepthHeatmapCell | null>> = []
  let total = 0
  for (let r = row - radius; r <= row + radius; r++) {
    const line: Array<DepthHeatmapCell | null> = []
    for (let c = column - radius; c <= column + radius; c++) { const cell = cellAt(c, r); line.push(cell); if (cell !== null) total += cell.size }
    around.push(Object.freeze(line))
  }
  const centre = cellAt(column, row) as DepthHeatmapCell
  return Object.freeze({ ...centre, neighbourhood: Object.freeze(around), neighbourhoodTotal: total })
}

export interface DepthWallOptions {
  /** The price that splits the walls into those above and those below it. Default: the middle of the plot's price range. */
  reference?: number
  /** Most walls to return on each side, from 1 to 20. @default 4 */
  count?: number
  /** Cells smaller than this are not walls. Default: none. */
  minSize?: number
}
export interface DepthWall {
  readonly side: 'above' | 'below'
  readonly priceLow: number
  readonly priceHigh: number
  /** Middle of the row's price band. */
  readonly price: number
  readonly size: number
  /** `(price - reference) / reference`; positive above the reference. */
  readonly distance: number
}

/**
 * The largest cells of the newest column that holds anything, nearest-largest first on each side of `reference`: the
 * "key levels" of a liquidation heatmap, or the largest walls of an order book. A wall is a cell of the projected grid,
 * so its price is as coarse as the rows (zoom in for finer prices). Pure and deterministic; equal sizes keep the
 * price nearer the reference first.
 */
export function findDepthWalls (frame: DepthHeatmapFrame, options: DepthWallOptions = {}): readonly DepthWall[] {
  if (frame.status !== 'ready') return Object.freeze([])
  const count = integerIn(options.count ?? 4, 1, 20, 'Wall count')
  const minSize = options.minSize ?? 0
  if (!Number.isFinite(minSize) || minSize < 0) throw new RangeError('Wall minimum size must be a finite size of 0 or more')
  const { columns, rows } = frame
  let column = columns - 1
  while (column >= 0) {
    let any = false
    for (let r = 0; r < rows && !any; r++) any = frame.sizes[r * columns + column] > 0
    if (any) break
    column--
  }
  if (column < 0) return Object.freeze([])
  const reference = options.reference ?? (frame.rowLow[rows - 1] + frame.rowHigh[0]) / 2
  if (!Number.isFinite(reference) || !(reference > 0)) throw new RangeError('Wall reference must be a positive price')
  const above: DepthWall[] = [], below: DepthWall[] = []
  for (let r = 0; r < rows; r++) {
    const size = frame.sizes[r * columns + column]
    if (!(size > 0) || size < minSize) continue
    const price = (frame.rowLow[r] + frame.rowHigh[r]) / 2
    const wall: DepthWall = Object.freeze({ side: price >= reference ? 'above' : 'below', priceLow: frame.rowLow[r], priceHigh: frame.rowHigh[r], price, size, distance: (price - reference) / reference })
    ;(wall.side === 'above' ? above : below).push(wall)
  }
  const rank = (a: DepthWall, b: DepthWall): number => b.size - a.size || Math.abs(a.distance) - Math.abs(b.distance)
  return Object.freeze([...above.sort(rank).slice(0, count), ...below.sort(rank).slice(0, count)])
}

// ---------------------------------------------------------------------------------------------------------------------

/** Estimated liquidations that trigger when price reaches `price`: long positions closing (sells) and short positions closing (buys). */
export interface LiquidationLevel { readonly price: number, readonly long?: number, readonly short?: number }

export interface LiquidationMapOptions {
  /**
   * `false` (default): the estimated size at each price. `true`: the running total moving away from the last close, so a row
   * shows everything that would be liquidated if price travelled there (longs below the close, shorts above it).
   */
  cumulative?: boolean
  /** Most price rows, from 1 to 400; rows are about 4 px tall. @default 120 */
  maxRows?: number
  /** Fraction of plot width taken by the largest bar. @default 0.25 */
  widthFraction?: number
}

export interface LiquidationRow {
  readonly priceLow: number
  readonly priceHigh: number
  readonly long: number
  readonly short: number
  /** Bars grow left from the right edge of the plot; the short bar sits to the left of the long bar. Null when nothing there. */
  readonly longRect: MarketOverlayRect | null
  readonly shortRect: MarketOverlayRect | null
}
export interface LiquidationMapFrame {
  readonly bounds: Readonly<{ left: number, right: number, top: number, bottom: number }>
  readonly rows: readonly LiquidationRow[]
  /** The largest long + short of any row: the value that fills `widthFraction` of the plot. */
  readonly peak: number
  /** Last close, the point the cumulative view counts away from. */
  readonly referencePrice: number | null
  readonly referenceY: number | null
  readonly status: DepthOverlayStatus
}

/**
 * Liquidation map. Price rows (about 4 px tall, following the price scale) each sum the levels inside their band. In the
 * cumulative view longs are summed downward from the last close and shorts upward, and a level on the wrong side of the
 * close (a long above it) counts for nothing: it has already been triggered. Negative or non-finite sizes or prices make
 * the status `invalid-data`.
 */
export function projectLiquidationMap (frame: EngineFrame, rawBars: readonly MarketBar[], levels: readonly LiquidationLevel[], options: LiquidationMapOptions = {}): LiquidationMapFrame {
  const g = frame.model.geometry
  const bounds = Object.freeze({ left: g.left, right: g.right, top: g.top, bottom: g.bottom })
  const none = (status: DepthOverlayStatus): LiquidationMapFrame => Object.freeze({ bounds, rows: Object.freeze([]), peak: 0, referencePrice: null, referenceY: null, status })
  const maxRows = integerIn(options.maxRows ?? 120, 1, 400, 'Liquidation map rows')
  const widthFraction = options.widthFraction ?? 0.25
  if (!Number.isFinite(widthFraction) || widthFraction < 0 || widthFraction > 1) throw new RangeError('Liquidation map width must be between 0 and 1')
  if (levels.length === 0 || rawBars.length === 0 || !(g.right > g.left) || !(g.bottom > g.top)) return none('empty')
  const scale = frame.panes[0]?.scale
  if (scale === undefined) return none('empty')
  for (const level of levels) {
    const long = level.long ?? 0, short = level.short ?? 0
    if (!Number.isFinite(level.price) || !Number.isFinite(long) || !Number.isFinite(short) || long < 0 || short < 0) return none('invalid-data')
  }
  const reference = rawBars[rawBars.length - 1].close
  const cumulative = options.cumulative === true
  const rows = Math.max(1, Math.min(maxRows, Math.floor((g.bottom - g.top) / 4)))
  const rowHeight = (g.bottom - g.top) / rows
  const low = new Float64Array(rows), high = new Float64Array(rows), long = new Float64Array(rows), short = new Float64Array(rows)
  for (let r = 0; r < rows; r++) {
    const a = scale.value(g.top + r * rowHeight), b = scale.value(g.top + (r + 1) * rowHeight)
    low[r] = Math.min(a, b); high[r] = Math.max(a, b)
    if (!Number.isFinite(low[r]) || !Number.isFinite(high[r])) return none('empty')
  }
  const sorted = [...levels].sort((a, b) => a.price - b.price)
  // Levels above or below the visible rows still count in the cumulative view, so it starts from all of them.
  const prices = sorted.map(level => level.price)
  const find = (price: number): number => { let lo = 0, hi = prices.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (prices[mid] < price) lo = mid + 1; else hi = mid } return lo }
  if (!cumulative) {
    for (let r = 0; r < rows; r++) {
      for (let i = find(low[r]); i < sorted.length && sorted[i].price < high[r]; i++) { long[r] += sorted[i].long ?? 0; short[r] += sorted[i].short ?? 0 }
    }
  } else {
    // Long total at or below a price p (down from the close) and short total at or above it, from running sums over the sorted levels.
    const longRun = new Float64Array(sorted.length + 1), shortRun = new Float64Array(sorted.length + 1)
    for (let i = 0; i < sorted.length; i++) { longRun[i + 1] = longRun[i] + (sorted[i].long ?? 0); shortRun[i + 1] = shortRun[i] + (sorted[i].short ?? 0) }
    const closeAt = find(reference)
    for (let r = 0; r < rows; r++) {
      // Row's far edge from the close: longs count from the close down to the row's lower edge; shorts up to its upper edge.
      if (low[r] < reference) long[r] = longRun[closeAt] - longRun[Math.min(closeAt, find(low[r]))]
      if (high[r] > reference) short[r] = shortRun[Math.min(sorted.length, find(high[r]))] - shortRun[Math.min(closeAt, sorted.length)]
    }
  }
  let peak = 0
  for (let r = 0; r < rows; r++) peak = Math.max(peak, long[r] + short[r])
  if (!(peak > 0)) return none('empty')
  const projected: LiquidationRow[] = []
  const width = g.plotWidth * widthFraction
  for (let r = 0; r < rows; r++) {
    const top = g.top + r * rowHeight, height = Math.max(1, rowHeight - 0.5)
    const longWidth = long[r] / peak * width, shortWidth = short[r] / peak * width
    projected.push(Object.freeze({
      priceLow: low[r],
      priceHigh: high[r],
      long: long[r],
      short: short[r],
      longRect: longWidth > 0 ? Object.freeze({ x: g.right - longWidth, y: top, width: longWidth, height }) : null,
      shortRect: shortWidth > 0 ? Object.freeze({ x: g.right - longWidth - shortWidth, y: top, width: shortWidth, height }) : null
    }))
  }
  const referenceY = scale.y(reference)
  return Object.freeze({ bounds, rows: Object.freeze(projected), peak, referencePrice: reference, referenceY: Number.isFinite(referenceY) && referenceY >= g.top && referenceY <= g.bottom ? referenceY : null, status: 'ready' as const })
}
