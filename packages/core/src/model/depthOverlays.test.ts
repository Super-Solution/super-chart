// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { RealtimeSeries } from '../realtimeSeries'
import { RealtimeView } from '../realtimeView'
import { buildEngineFrame } from './frame'
import { findDepthWalls, inspectDepthHeatmap, projectDepthHeatmap, projectLiquidationMap, type DepthSnapshot } from './depthOverlays'
import type { MarketBar } from '../types'

const MINUTE = 60_000, T0 = Date.UTC(2026, 0, 5)
/** 60 one-minute bars wandering between 100 and 107; the last close is 105. */
function bars (): MarketBar[] {
  return Array.from({ length: 60 }, (_, i) => {
    const wave = i % 5
    return { timestamp: T0 + i * MINUTE, open: 100 + wave, high: 100 + wave + 3, low: 100 + wave - 0.5, close: 100 + wave + 1, volume: 10 }
  })
}
function frameOf (list: MarketBar[] = bars(), height = 420): ReturnType<typeof buildEngineFrame> {
  const series = new RealtimeSeries({ referenceIndicators: false })
  series.applyNewData(list.map(bar => ({ ...bar })), false)
  const view = new RealtimeView(series, { count: list.length, continuous: true })
  return buildEngineFrame(view.getSnapshot(), series.getDataList(), [], 900, height, {}, undefined, series.version)
}
/** Same bars, but showing bars i0..i1 (the viewport a pan or a zoom leaves behind). */
function frameShowing (i0: number, i1: number, list: MarketBar[] = bars(), height = 420): ReturnType<typeof buildEngineFrame> {
  const series = new RealtimeSeries({ referenceIndicators: false })
  series.applyNewData(list.map(bar => ({ ...bar })), false)
  const view = new RealtimeView(series, { count: list.length, continuous: true })
  view.setViewport({ i0, i1 })
  return buildEngineFrame(view.getSnapshot(), series.getDataList(), [], 900, height, {}, undefined, series.version)
}
/** Row of the frame's price band that contains `price` for a heatmap or map with `rows` rows. */
function rowOf (frame: ReturnType<typeof buildEngineFrame>, rows: number, price: number): number {
  const g = frame.model.geometry
  return Math.min(rows - 1, Math.max(0, Math.floor((frame.panes[0].scale.y(price) - g.top) / ((g.bottom - g.top) / rows))))
}
/** Row of a heatmap whose price band holds `price`: the grid is anchored to round prices, not fitted to the window. */
function bandOf (out: ReturnType<typeof projectDepthHeatmap>, price: number): number {
  for (let r = 0; r < out.rows; r++) if (out.rowLow[r] <= price && price < out.rowHigh[r]) return r
  throw new Error(`no row holds ${price}`)
}
const snap = (minute: number, levels: Array<[number, number]>): DepthSnapshot => ({ timestamp: T0 + minute * MINUTE, levels })

describe('order-book heatmap', () => {
  it('lights the price band that holds a wall, in the columns where it rests', () => {
    const frame = frameOf(), list = bars()
    const out = projectDepthHeatmap(frame, list, [snap(0, [[103.5, 1000], [101, 5], [106, 5]])])
    expect(out.status).toBe('ready')
    expect(out.rows * out.columns).toBe(out.intensity.length)
    expect(out.peakSize).toBe(1000)
    const wall = bandOf(out, 103.5), thin = bandOf(out, 101)
    for (const c of [0, Math.floor(out.columns / 2), out.columns - 1]) {
      expect(out.intensity[wall * out.columns + c]).toBeGreaterThan(out.intensity[thin * out.columns + c])
      expect(out.intensity[thin * out.columns + c]).toBeGreaterThan(0)
    }
    // Far from any level nothing is lit.
    expect(out.intensity[bandOf(out, 104.9) * out.columns]).toBe(0)
  })

  it('counts each level in exactly one row: linear brightness at the clip limit adds up to the book', () => {
    const frame = frameOf(), list = bars()
    const levels: Array<[number, number]> = Array.from({ length: 40 }, (_, i) => [100.2 + i * 0.13, 1 + (i % 4)])
    const out = projectDepthHeatmap(frame, list, [snap(0, levels)], { intensity: 'linear', clip: 1 })
    expect(out.status).toBe('ready')
    let total = 0
    for (let r = 0; r < out.rows; r++) total += out.intensity[r * out.columns] * out.saturationSize
    const inRange = levels.filter(([price]) => price >= out.rowLow[out.rows - 1] && price < out.rowHigh[0]).reduce((sum, [, size]) => sum + size, 0)
    expect(total).toBeCloseTo(inRange, 6)
  })

  it('carries the last snapshot forward, up to maxAgeMs, and takes the strongest of several inside a column', () => {
    const frame = frameOf(), list = bars()
    const first = snap(0, [[103.5, 100]])
    const carried = projectDepthHeatmap(frame, list, [first], { intensity: 'linear', clip: 1 })
    const row = bandOf(carried, 103.5)
    expect(carried.intensity[row * carried.columns + carried.columns - 1]).toBe(1)
    const stale = projectDepthHeatmap(frame, list, [first], { maxAgeMs: 5 * MINUTE })
    expect(stale.intensity[row * stale.columns]).toBeGreaterThan(0)
    expect(stale.intensity[row * stale.columns + stale.columns - 1]).toBe(0)
    // Two snapshots in the same minute: the cell keeps the larger.
    const two = projectDepthHeatmap(frame, list, [snap(0, [[103.5, 10]]), { timestamp: T0 + 20 * MINUTE + 10, levels: [[103.5, 40]] }, { timestamp: T0 + 20 * MINUTE + 20, levels: [[103.5, 20]] }], { intensity: 'linear', clip: 1 })
    expect(two.peakSize).toBe(40)
  })

  it('reports empty input as empty and bad input as invalid, and never draws the bad input', () => {
    const frame = frameOf(), list = bars()
    expect(projectDepthHeatmap(frame, list, []).status).toBe('empty')
    expect(projectDepthHeatmap(frame, list, [snap(0, [])]).status).toBe('empty')
    expect(projectDepthHeatmap(frame, list, [snap(5, [[103, 1]]), snap(1, [[103, 1]])]).status).toBe('invalid-data')
    expect(projectDepthHeatmap(frame, list, [snap(0, [[103, -1]])]).status).toBe('invalid-data')
    expect(projectDepthHeatmap(frame, list, [snap(0, [[NaN, 1]])]).status).toBe('invalid-data')
    expect(projectDepthHeatmap(frame, list, [{ timestamp: NaN, levels: [[103, 1]] }]).status).toBe('invalid-data')
    // Snapshots entirely after the data light nothing.
    expect(projectDepthHeatmap(frame, list, [snap(500, [[103, 5]])]).status).toBe('empty')
  })

  it('refuses unknown options visibly', () => {
    const frame = frameOf(), list = bars(), data = [snap(0, [[103, 1]])]
    expect(() => projectDepthHeatmap(frame, list, data, { intensity: 'cubic' as never })).toThrow(RangeError)
    expect(() => projectDepthHeatmap(frame, list, data, { clip: 0.2 })).toThrow(RangeError)
    expect(() => projectDepthHeatmap(frame, list, data, { maxRows: 0 })).toThrow(RangeError)
    expect(() => projectDepthHeatmap(frame, list, data, { maxColumns: 1.5 })).toThrow(RangeError)
    expect(() => projectDepthHeatmap(frame, list, data, { maxAgeMs: -1 })).toThrow(RangeError)
  })

  it('stays bounded on a large book and a long history of snapshots', () => {
    const frame = frameOf(), list = bars()
    const snapshots: DepthSnapshot[] = Array.from({ length: 30_000 }, (_, i) => ({ timestamp: T0 + i * 100, levels: Array.from({ length: 200 }, (_, k) => [100 + k * 0.04, 1 + ((i + k) % 9)] as [number, number]) }))
    const started = performance.now()
    const out = projectDepthHeatmap(frame, list, snapshots)
    expect(out.status).toBe('ready')
    expect(out.columns).toBeLessThanOrEqual(300)
    expect(out.rows).toBeLessThanOrEqual(120)
    // Not a timing assertion on a fast machine, only a guard against work that grows with the number of snapshots.
    expect(performance.now() - started).toBeLessThan(2000)
  })
})

describe('heatmap grid stays on the data while the chart moves', () => {
  const book = Array.from({ length: 60 }, (_, m) => snap(m, [[101 + (m % 7) * 0.8, 100 + m], [103.5, 400], [106, 50 + m]]))
  /** Every lit cell as `time|low|high` -> size, so frames of different windows can be compared cell by cell. */
  function cellsOf (out: ReturnType<typeof projectDepthHeatmap>): Map<string, number> {
    const map = new Map<string, number>()
    for (let r = 0; r < out.rows; r++) for (let c = 0; c < out.columns; c++) {
      const size = out.sizes[r * out.columns + c]
      if (size > 0) map.set(`${out.columnTimes[c]}|${out.rowLow[r].toFixed(6)}|${out.rowHigh[r].toFixed(6)}`, size)
    }
    return map
  }

  it('a pan of a fraction of a bar keeps every cell it still shows: same bars, same price band, same size', () => {
    const list = bars()
    const a = projectDepthHeatmap(frameShowing(5, 55, list), list, book, { intensity: 'linear' })
    const b = projectDepthHeatmap(frameShowing(5.37, 55.37, list), list, book, { intensity: 'linear' })
    expect(a.status).toBe('ready')
    expect(b.status).toBe('ready')
    const inA = cellsOf(a), inB = cellsOf(b)
    let shared = 0
    for (const [key, size] of inB) {
      if (!inA.has(key)) continue
      shared++
      expect(size).toBe(inA.get(key))
    }
    // Nearly every cell is still the same cell; only the ones the window gained or lost differ.
    expect(shared).toBeGreaterThan(inB.size * 0.8)
    // Cell width in pixels does not change with the pan either.
    const width = (o: typeof a, c: number): number => o.columnEdges[c + 1] - o.columnEdges[c]
    expect(width(b, 3)).toBeCloseTo(width(a, 3), 6)
  })

  it('a pan changes no row edge in data terms: the price bands are the same ladder', () => {
    const list = bars()
    const a = projectDepthHeatmap(frameShowing(5, 55, list), list, book)
    const b = projectDepthHeatmap(frameShowing(9, 59, list), list, book)
    const bands = (o: typeof a): Set<string> => new Set(Array.from({ length: o.rows }, (_, r) => `${o.rowLow[r].toFixed(6)}|${o.rowHigh[r].toFixed(6)}`))
    const inA = bands(a)
    let same = 0
    for (const band of bands(b)) if (inA.has(band)) same++
    expect(same).toBeGreaterThan(a.rows * 0.8)
  })

  it('row edges are monotonic and rows stay a few pixels tall, columns on whole round bar strides', () => {
    const list = bars()
    const out = projectDepthHeatmap(frameShowing(0, 59, list), list, book)
    for (let r = 0; r < out.rows; r++) {
      const h = Math.abs(out.rowEdges[r + 1] - out.rowEdges[r])
      expect(h).toBeGreaterThanOrEqual(3.9)
      expect(h).toBeLessThanOrEqual(7)
    }
    for (let c = 0; c < out.columns; c++) expect(out.columnEdges[c + 1]).toBeGreaterThan(out.columnEdges[c])
  })
})

describe('heatmap intensity window', () => {
  it('hides cells under the floor and lets the ceiling set full brightness, independent of the data on screen', () => {
    const frame = frameOf(), list = bars()
    const book = [snap(0, [[103.5, 1000], [101, 50], [106, 5]])]
    const out = projectDepthHeatmap(frame, list, book, { intensity: 'linear', floor: 10, ceiling: 100 })
    expect(out.status).toBe('ready')
    expect(out.saturationSize).toBe(100)
    const wall = bandOf(out, 103.5), mid = bandOf(out, 101), thin = bandOf(out, 106)
    expect(out.intensity[wall * out.columns]).toBe(1)
    expect(out.intensity[mid * out.columns]).toBeCloseTo(0.5, 6)
    expect(out.intensity[thin * out.columns]).toBe(0)
    expect(out.sizes[thin * out.columns]).toBe(0)
    // The same window on a book with a bigger wall gives the same brightness for the same size.
    const bigger = projectDepthHeatmap(frame, list, [snap(0, [[103.5, 9000], [101, 50]])], { intensity: 'linear', floor: 10, ceiling: 100 })
    expect(bigger.intensity[bandOf(bigger, 101) * bigger.columns]).toBeCloseTo(0.5, 6)
  })

  it('refuses a floor or ceiling that makes no sense', () => {
    const frame = frameOf(), list = bars(), book = [snap(0, [[103.5, 10]])]
    for (const options of [{ floor: -1 }, { floor: Number.NaN }, { ceiling: 0 }, { floor: 10, ceiling: 10 }, { floor: 10, ceiling: 5 }, { ceiling: Number.POSITIVE_INFINITY }]) {
      expect(() => projectDepthHeatmap(frame, list, book, options)).toThrow(RangeError)
    }
  })
})

describe('inspecting the heatmap', () => {
  const book = [snap(0, [[103.5, 1000], [101, 50], [101.5, 20]])]
  it('reads the cell under a position and agrees with the projected sizes', () => {
    const frame = frameOf(), list = bars()
    const out = projectDepthHeatmap(frame, list, book, { intensity: 'linear' })
    const row = bandOf(out, 103.5)
    const x = (out.columnEdges[10] + out.columnEdges[11]) / 2, y = (out.rowEdges[row] + out.rowEdges[row + 1]) / 2
    const cell = inspectDepthHeatmap(out, x, y, 1)
    expect(cell).not.toBeNull()
    expect(cell?.column).toBe(10)
    expect(cell?.row).toBe(row)
    expect(cell?.size).toBe(out.sizes[row * out.columns + 10])
    expect(cell?.size).toBe(1000)
    expect(cell?.priceLow).toBeLessThanOrEqual(103.5)
    expect(cell?.priceHigh).toBeGreaterThan(103.5)
    expect(cell?.timeEnd).toBeGreaterThan(cell?.timeStart ?? Infinity)
    expect(cell?.neighbourhood.length).toBe(3)
    expect(cell?.neighbourhood[1][1]?.size).toBe(1000)
    expect(cell?.neighbourhoodTotal).toBeGreaterThanOrEqual(1000)
  })

  it('returns null outside the plot, null cells at the edges, and refuses a bad radius', () => {
    const out = projectDepthHeatmap(frameOf(), bars(), book)
    const { left, top } = out.bounds
    expect(inspectDepthHeatmap(out, left - 1, top + 1)).toBeNull()
    expect(inspectDepthHeatmap(out, Number.NaN, top + 1)).toBeNull()
    const corner = inspectDepthHeatmap(out, left + 0.1, top + 0.1, 2)
    expect(corner?.neighbourhood.length).toBe(5)
    expect(corner?.neighbourhood[0][0]).toBeNull()
    expect(corner?.neighbourhood[2][2]?.column).toBe(0)
    expect(() => inspectDepthHeatmap(out, left + 1, top + 1, 11)).toThrow(RangeError)
    expect(() => inspectDepthHeatmap(out, left + 1, top + 1, 0.5)).toThrow(RangeError)
    expect(inspectDepthHeatmap(projectDepthHeatmap(frameOf(), bars(), []), left + 1, top + 1)).toBeNull()
  })
})

describe('depth walls', () => {
  it('ranks the largest cells of the newest column on each side of the reference', () => {
    const frame = frameOf(), list = bars()
    const out = projectDepthHeatmap(frame, list, [snap(0, [[104.5, 300], [106, 800], [102, 500], [100.8, 100]])], { intensity: 'linear' })
    const walls = findDepthWalls(out, { reference: 103.5, count: 2 })
    expect(walls.map(w => w.side)).toEqual(['above', 'above', 'below', 'below'])
    expect(walls.map(w => w.size)).toEqual([800, 300, 500, 100])
    expect(walls[0].distance).toBeGreaterThan(0)
    expect(walls[2].distance).toBeLessThan(0)
    expect(walls[0].price).toBeGreaterThan(walls[0].priceLow - 1e-9)
    expect(walls[0].price).toBeLessThan(walls[0].priceHigh + 1e-9)
    expect(findDepthWalls(out, { reference: 103.5, count: 1, minSize: 400 }).map(w => w.size)).toEqual([800, 500])
  })

  it('uses the newest column that holds anything, and is empty when there is nothing or the heatmap is not ready', () => {
    const frame = frameOf(), list = bars()
    // Snapshot rests only up to minute 30, so later columns are empty; the walls come from the last non-empty column.
    const stale = projectDepthHeatmap(frame, list, [snap(0, [[103.5, 70]])], { intensity: 'linear', maxAgeMs: 30 * MINUTE })
    expect(findDepthWalls(stale, { reference: 103.5 }).map(w => w.size)).toEqual([70])
    expect(findDepthWalls(projectDepthHeatmap(frame, list, []))).toEqual([])
    expect(() => findDepthWalls(stale, { count: 0 })).toThrow(RangeError)
    expect(() => findDepthWalls(stale, { reference: -5 })).toThrow(RangeError)
    expect(() => findDepthWalls(stale, { minSize: -1 })).toThrow(RangeError)
  })
})

describe('very small charts and short histories', () => {
  it('draw something sensible, or nothing, and never throw', () => {
    for (const height of [60, 120]) {
      const frame = frameOf(bars(), height), list = bars()
      const heat = projectDepthHeatmap(frame, list, [snap(0, [[103.5, 10], [101, 5]])])
      expect(['ready', 'empty']).toContain(heat.status)
      if (heat.status === 'ready') expect(heat.rows).toBeGreaterThanOrEqual(1)
      const map = projectLiquidationMap(frame, list, [{ price: 103, long: 1 }, { price: 106, short: 2 }])
      expect(['ready', 'empty']).toContain(map.status)
    }
    // One bar only.
    const one = bars().slice(0, 1), frame = frameOf(one)
    expect(() => projectDepthHeatmap(frame, one, [snap(0, [[100, 1]])])).not.toThrow()
    expect(() => projectLiquidationMap(frame, one, [{ price: 100, long: 1 }])).not.toThrow()
  })
})

describe('liquidation map', () => {
  it('sums the levels in each row and sizes the bars against the largest row', () => {
    const frame = frameOf(), list = bars()
    const out = projectLiquidationMap(frame, list, [{ price: 101, long: 5 }, { price: 101.01, long: 3 }, { price: 106, short: 8 }, { price: 103, long: 2, short: 2 }])
    expect(out.status).toBe('ready')
    const at = (price: number): typeof out.rows[number] => out.rows[rowOf(frame, out.rows.length, price)]
    expect(at(101).long).toBe(8)
    expect(at(106).short).toBe(8)
    expect(at(103).long + at(103).short).toBe(4)
    expect(out.peak).toBe(8)
    // The biggest row fills widthFraction of the plot, hanging from the right edge; shorts sit left of longs.
    const g = frame.model.geometry
    expect(at(101).longRect?.width).toBeCloseTo(g.plotWidth * 0.25, 6)
    expect((at(101).longRect?.x ?? 0) + (at(101).longRect?.width ?? 0)).toBeCloseTo(g.right, 6)
    expect(at(103).shortRect?.x).toBeCloseTo(g.right - (at(103).longRect?.width ?? 0) - (at(103).shortRect?.width ?? 0), 6)
    expect(at(104.8).longRect).toBeNull()
  })

  it('cumulative view counts away from the last close, and ignores levels already triggered', () => {
    const frame = frameOf(), list = bars() // last close is 105
    const levels = [
      { price: 104, long: 3 }, { price: 103, long: 4 }, { price: 102, long: 5 },
      { price: 106, short: 2 }, { price: 107, short: 6 },
      { price: 106.5, long: 99 }, // a long above the close: already triggered
      { price: 100.5, short: 77 } // a short below the close: already triggered
    ]
    const out = projectLiquidationMap(frame, list, levels, { cumulative: true })
    expect(out.status).toBe('ready')
    expect(out.referencePrice).toBe(105)
    const at = (price: number): typeof out.rows[number] => out.rows[rowOf(frame, out.rows.length, price)]
    expect(at(104).long).toBe(3) // from the close down to this row's lower edge: only the 104 level
    expect(at(102).long).toBe(12) // 104 + 103 + 102
    expect(at(102).short).toBe(0)
    expect(at(106).short).toBe(2)
    expect(at(107).short).toBe(8) // 106 + 107
    expect(at(107).long).toBe(0)
    // Cumulative totals only ever grow away from the close.
    const below = out.rows.filter(row => row.priceHigh <= 105).map(row => row.long)
    for (let i = 1; i < below.length; i++) expect(below[i]).toBeGreaterThanOrEqual(below[i - 1])
    const above = out.rows.filter(row => row.priceLow >= 105).map(row => row.short)
    for (let i = 1; i < above.length; i++) expect(above[i]).toBeLessThanOrEqual(above[i - 1])
  })

  it('reports empty and invalid input as such, and refuses bad options', () => {
    const frame = frameOf(), list = bars()
    expect(projectLiquidationMap(frame, list, []).status).toBe('empty')
    expect(projectLiquidationMap(frame, list, [{ price: 103 }]).status).toBe('empty')
    expect(projectLiquidationMap(frame, list, [{ price: 103, long: -1 }]).status).toBe('invalid-data')
    expect(projectLiquidationMap(frame, list, [{ price: NaN, long: 1 }]).status).toBe('invalid-data')
    expect(projectLiquidationMap(frame, list, [{ price: 103, short: Infinity }]).status).toBe('invalid-data')
    expect(() => projectLiquidationMap(frame, list, [{ price: 103, long: 1 }], { maxRows: 500 })).toThrow(RangeError)
    expect(() => projectLiquidationMap(frame, list, [{ price: 103, long: 1 }], { widthFraction: 2 })).toThrow(RangeError)
  })
})
