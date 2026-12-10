// SPDX-License-Identifier: GPL-3.0-or-later
import {
  projectDepthHeatmap, projectLiquidationMap,
  type DepthHeatmapFrame, type DepthHeatmapOptions, type DepthSnapshot, type LiquidationLevel, type LiquidationMapFrame, type LiquidationMapOptions
} from '@supersolutions/super-chart-core'
import type { EngineLayer } from './layer'
import { colors, CANVAS_LABEL_FONT, type ThemeName } from './tokens'

/**
 * Order-book heatmap and liquidation map as engine layers. They draw data the host passes in (`setSnapshots`, `setLevels`);
 * Super Chart fetches nothing. After new data, call `chart.requestPaint()`: the layer recomputes on the next paint.
 * Layers paint above the candles, so both are translucent.
 */

/** A colour ramp from faint to strong: two to sixteen `[red, green, blue]` stops, each channel 0 to 255. */
export type HeatmapRamp = ReadonlyArray<readonly [number, number, number]>
export type HeatmapPaletteName = 'viridis' | 'magma' | 'ice' | 'lava'

export interface DepthOverlayRenderOptions {
  /** Picks the default colours for labels and the liquidation bars. */
  theme?: ThemeName
  up?: string
  down?: string
  /** Heatmap colours: a named ramp, or your own stops. Viridis (the default) keeps its order of brightness for the common forms of colour-vision deficiency. */
  palette?: HeatmapPaletteName | HeatmapRamp
  /** Blend neighbouring cells (a smooth surface) instead of drawing each as a block. @default false */
  smooth?: boolean
}

const RAMPS: Readonly<Record<HeatmapPaletteName, HeatmapRamp>> = {
  viridis: [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]],
  magma: [[0, 0, 4], [81, 18, 124], [183, 55, 121], [252, 137, 97], [252, 253, 191]],
  ice: [[7, 20, 60], [30, 80, 160], [60, 150, 220], [150, 215, 245], [245, 252, 255]],
  lava: [[20, 0, 0], [120, 10, 10], [220, 70, 20], [250, 170, 30], [255, 250, 200]]
}
const lookups = new Map<string, Uint8ClampedArray>()

/** 256 colours from the ramp; faint cells stay faint so the candles underneath remain readable, strong cells reach about 80 % opacity. */
function lookupFor (palette: DepthOverlayRenderOptions['palette']): Uint8ClampedArray {
  const choice = palette ?? 'viridis'
  let ramp: HeatmapRamp
  if (typeof choice === 'string') {
    if (!Object.prototype.hasOwnProperty.call(RAMPS, choice)) throw new RangeError(`Heatmap palette must be one of ${Object.keys(RAMPS).join(', ')}, or a list of colour stops`)
    ramp = RAMPS[choice]
  } else {
    if (!Array.isArray(choice) || choice.length < 2 || choice.length > 16 || choice.some(stop => !Array.isArray(stop) || stop.length !== 3 || stop.some(v => !Number.isFinite(v) || v < 0 || v > 255))) {
      throw new RangeError('Heatmap palette stops must be 2 to 16 colours of [red, green, blue] from 0 to 255')
    }
    ramp = choice
  }
  const key = typeof choice === 'string' ? choice : JSON.stringify(choice)
  const cached = lookups.get(key)
  if (cached !== undefined) return cached
  const table = new Uint8ClampedArray(256 * 4)
  for (let i = 0; i < 256; i++) {
    const position = i / 255 * (ramp.length - 1), k = Math.min(ramp.length - 2, Math.floor(position)), f = position - k
    for (let c = 0; c < 3; c++) table[i * 4 + c] = ramp[k][c] + (ramp[k + 1][c] - ramp[k][c]) * f
    table[i * 4 + 3] = i === 0 ? 0 : Math.min(204, 20 + i * 0.75)
  }
  if (lookups.size >= 16) lookups.clear()
  lookups.set(key, table)
  return table
}

function note (context: CanvasRenderingContext2D, text: string, bounds: DepthHeatmapFrame['bounds'], theme: ThemeName | undefined): void {
  context.save()
  try {
    context.font = CANVAS_LABEL_FONT; context.textAlign = 'left'; context.textBaseline = 'bottom'; context.fillStyle = colors(theme).inkMuted
    context.fillText(text, bounds.left + 6, bounds.bottom - 6, Math.max(1, bounds.right - bounds.left - 12))
  } finally { context.restore() }
}

/** The heatmap is drawn as a small image (one pixel per cell) scaled up over the grid's own place, so a frame costs one draw call. */
function paintHeatmap (context: CanvasRenderingContext2D, frame: DepthHeatmapFrame, lookup: Uint8ClampedArray, smooth: boolean): void {
  const { bounds, columns, rows, intensity, columnEdges, rowEdges } = frame
  const canvas = context.canvas as HTMLCanvasElement | undefined
  const doc = canvas?.ownerDocument
  if (doc === undefined || columns === 0 || rows === 0) return
  const image = doc.createElement('canvas')
  image.width = columns; image.height = rows
  const target = image.getContext('2d')
  if (target === null) return
  const pixels = target.createImageData(columns, rows)
  for (let i = 0; i < intensity.length; i++) {
    const level = Math.max(0, Math.min(255, Math.round(intensity[i] * 255)))
    pixels.data.set(lookup.subarray(level * 4, level * 4 + 4), i * 4)
  }
  target.putImageData(pixels, 0, 0)
  context.save()
  try {
    context.beginPath(); context.rect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top); context.clip()
    context.imageSmoothingEnabled = smooth
    // The grid is anchored to the data and reaches past the plot's edges: draw it where its own edges are (the clip trims it).
    context.drawImage(image, columnEdges[0], rowEdges[0], columnEdges[columns] - columnEdges[0], rowEdges[rows] - rowEdges[0])
  } finally { context.restore() }
}

export function createDepthHeatmapLayer (
  options: DepthHeatmapOptions = {}, render: DepthOverlayRenderOptions = {}
): EngineLayer & { setSnapshots: (snapshots: readonly DepthSnapshot[]) => void, getSnapshot: () => DepthHeatmapFrame | null } {
  const settings = { ...options }
  const lookup = lookupFor(render.palette) // checked now, so a bad palette fails at creation and not in the middle of a paint
  let snapshots: readonly DepthSnapshot[] = []
  let revision = 0, computedFor: { frame: unknown, revision: number } | null = null
  let latest: { frame: Parameters<EngineLayer['update']>[0], bars: Parameters<EngineLayer['update']>[1] } | null = null
  let projected: DepthHeatmapFrame | null = null
  const project = (): DepthHeatmapFrame | null => {
    if (latest === null) return null
    if (computedFor === null || computedFor.frame !== latest.frame || computedFor.revision !== revision) {
      projected = projectDepthHeatmap(latest.frame, latest.bars, snapshots, settings)
      computedFor = { frame: latest.frame, revision }
    }
    return projected
  }
  return {
    setSnapshots: next => { snapshots = next; revision++ },
    update: (frame, bars) => { latest = { frame, bars } },
    paint: context => {
      const result = project()
      if (result === null) return
      if (result.status === 'ready') paintHeatmap(context, result, lookup, render.smooth === true)
      else if (result.status === 'invalid-data') note(context, 'Depth data invalid: not drawn', result.bounds, render.theme)
    },
    getSnapshot: () => project(),
    dispose: () => { latest = null; projected = null; computedFor = null; snapshots = [] }
  }
}

function paintLiquidations (context: CanvasRenderingContext2D, frame: LiquidationMapFrame, render: DepthOverlayRenderOptions): void {
  const theme = colors(render.theme), bounds = frame.bounds
  const longColor = render.down ?? theme.down, shortColor = render.up ?? theme.up
  context.save()
  try {
    context.beginPath(); context.rect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top); context.clip()
    context.globalAlpha = 0.6
    context.fillStyle = longColor
    for (const row of frame.rows) if (row.longRect !== null) context.fillRect(row.longRect.x, row.longRect.y, row.longRect.width, row.longRect.height)
    context.fillStyle = shortColor
    for (const row of frame.rows) if (row.shortRect !== null) context.fillRect(row.shortRect.x, row.shortRect.y, row.shortRect.width, row.shortRect.height)
    context.globalAlpha = 1
    if (frame.referenceY !== null) {
      context.strokeStyle = theme.inkMuted; context.lineWidth = 1; context.setLineDash([2, 4])
      context.beginPath(); context.moveTo(bounds.left, Math.round(frame.referenceY) + 0.5); context.lineTo(bounds.right, Math.round(frame.referenceY) + 0.5); context.stroke()
      context.setLineDash([])
    }
    context.font = CANVAS_LABEL_FONT; context.textAlign = 'right'; context.textBaseline = 'top'
    context.fillStyle = shortColor; context.fillText('Short liquidations', bounds.right - 6, bounds.top + 6)
    context.fillStyle = longColor; context.fillText('Long liquidations', bounds.right - 6, bounds.top + 22)
  } finally { context.restore() }
}

export function createLiquidationMapLayer (
  options: LiquidationMapOptions = {}, render: DepthOverlayRenderOptions = {}
): EngineLayer & { setLevels: (levels: readonly LiquidationLevel[]) => void, getSnapshot: () => LiquidationMapFrame | null } {
  const settings = { ...options }
  let levels: readonly LiquidationLevel[] = []
  let revision = 0, computedFor: { frame: unknown, revision: number } | null = null
  let latest: { frame: Parameters<EngineLayer['update']>[0], bars: Parameters<EngineLayer['update']>[1] } | null = null
  let projected: LiquidationMapFrame | null = null
  const project = (): LiquidationMapFrame | null => {
    if (latest === null) return null
    if (computedFor === null || computedFor.frame !== latest.frame || computedFor.revision !== revision) {
      projected = projectLiquidationMap(latest.frame, latest.bars, levels, settings)
      computedFor = { frame: latest.frame, revision }
    }
    return projected
  }
  return {
    setLevels: next => { levels = next; revision++ },
    update: (frame, bars) => { latest = { frame, bars } },
    paint: context => {
      const result = project()
      if (result === null) return
      if (result.status === 'ready') paintLiquidations(context, result, render)
      else if (result.status === 'invalid-data') note(context, 'Liquidation data invalid: not drawn', result.bounds, render.theme)
    },
    getSnapshot: () => project(),
    dispose: () => { latest = null; projected = null; computedFor = null; levels = [] }
  }
}
