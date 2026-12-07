// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { openingBarsForWidth, viewportSpan } from './viewport'
import { RealtimeSeries } from './realtimeSeries'
import { RealtimeView } from './realtimeView'
import type { MarketBar } from './types'

function viewOf (options: { count?: number } = {}): RealtimeView {
  const bars: MarketBar[] = Array.from({ length: 500 }, (_, i) => ({ timestamp: 1_700_000_000_000 + i * 60_000, open: 100, high: 101, low: 99, close: 100, volume: 1 }))
  const series = new RealtimeSeries()
  series.applyNewData(bars)
  return new RealtimeView(series, { continuous: true, ...options })
}

const spanOf = (view: RealtimeView): number => Math.round(viewportSpan(view.getSnapshot().viewport))

describe('the opening bar count follows the plot width', () => {
  it('is about eight pixels a bar, between 60 and 400 bars', () => {
    expect(openingBarsForWidth(1200)).toBe(150)
    expect(openingBarsForWidth(1850)).toBe(231)
    expect(openingBarsForWidth(200)).toBe(60)
    expect(openingBarsForWidth(6000)).toBe(400)
    expect(openingBarsForWidth(0)).toBe(160)
    expect(openingBarsForWidth(Number.NaN)).toBe(160)
  })

  it('re-opens a view that still follows the newest candle, with no history entry, and becomes the reset target', () => {
    const view = viewOf()
    expect(spanOf(view)).toBe(160)
    view.setOpeningCount(231)
    expect(spanOf(view)).toBe(231)
    expect(view.undoNavigation()).toBe(false)
    view.zoom(2)
    view.resetViewport()
    expect(spanOf(view)).toBe(231)
  })

  it('leaves a view the reader already moved where it is, but still changes the reset target', () => {
    const view = viewOf()
    view.setViewport({ i0: 100, i1: 150 })
    view.setOpeningCount(231)
    expect(view.getSnapshot().viewport).toEqual({ i0: 100, i1: 150 })
    view.resetViewport()
    expect(spanOf(view)).toBe(231)
  })
})
