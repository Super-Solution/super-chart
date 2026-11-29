// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * Paints many rectangles of one style. A single path of hundreds of rectangles is rasterised with the general polygon
 * filler, whose cost grows faster than the number of rectangles: 800 bars take about 80 ms on a software canvas (a
 * machine without hardware acceleration, a remote desktop, a low-end laptop) where 800 `fillRect` calls take under 1 ms.
 * So filled rectangles go one by one, unless neighbours overlap (then a translucent colour would stack, and the union
 * has to be one path). Strokes are cheap either way and stay one path.
 */
export interface RectPainter { add: (x: number, y: number, width: number, height: number) => void, end: () => void }

/** Distance between the first and the last of a sorted list of positions, per step; `Infinity` for fewer than two. */
export function meanSpacing (positions: ReadonlyArray<number>): number {
  return positions.length < 2 ? Infinity : (positions[positions.length - 1] - positions[0]) / (positions.length - 1)
}

export function rectPainter (ctx: CanvasRenderingContext2D, mode: 'fill' | 'stroke', width: number, spacing: number): RectPainter {
  const separate = mode === 'fill' && width <= spacing + 0.01
  if (separate) return { add: (x, y, w, h) => { ctx.fillRect(x, y, w, h) }, end: () => {} }
  ctx.beginPath()
  if (mode === 'stroke') return { add: (x, y, w, h) => { ctx.rect(x, y, w, h) }, end: () => { ctx.stroke() } }
  // Overlapping neighbours (a zoomed-out chart, under a pixel apiece) still go through a path, but in short runs: the
  // filler's cost grows faster than the run length, so 5,000 bars in one path took about 200 ms a frame on a software
  // canvas and the same bars in runs of 64 take a few. Only the neighbours at a run's edge are composited twice.
  let count = 0
  return {
    add: (x, y, w, h) => {
      ctx.rect(x, y, w, h)
      if (++count === RUN) { ctx.fill(); ctx.beginPath(); count = 0 }
    },
    end: () => { if (count > 0) ctx.fill() }
  }
}

const RUN = 64
