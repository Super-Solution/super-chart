// SPDX-License-Identifier: GPL-3.0-or-later
import type { EngineChart } from './chart'

/** What `linkCharts` needs from a chart: an `EngineChart`, or `workspace.chart`. */
export type LinkableChart = Pick<EngineChart, 'onCrosshair' | 'setSyncedCrosshair' | 'onVisibleTimeRange' | 'setVisibleTimeRange'>

export interface LinkChartsOptions {
  /** The crosshair follows the pointer across the charts, at the same time. Default true. */
  readonly crosshair?: boolean
  /** Panning or zooming one chart shows the same time on the others. Default true. */
  readonly range?: boolean
}

/**
 * Makes charts follow each other, as the panes of a multi-chart layout do. Times are matched, not bar positions, so charts
 * of different markets or intervals line up. Returns a function that unlinks them. Arranging the charts on the page is the
 * host's; call it again with the new list when a chart is added or removed.
 */
export function linkCharts (charts: readonly LinkableChart[], options: LinkChartsOptions = {}): () => void {
  const linked = [...new Set(charts)], release: Array<() => void> = []
  const others = (source: LinkableChart, act: (chart: LinkableChart) => void): void => {
    // A chart already disposed throws; the rest still follow.
    for (const chart of linked) if (chart !== source) { try { act(chart) } catch { /* disposed */ } }
  }
  for (const source of linked) {
    if (options.crosshair !== false) release.push(source.onCrosshair(timestamp => { others(source, chart => { chart.setSyncedCrosshair(timestamp) }) }))
    if (options.range !== false) release.push(source.onVisibleTimeRange(({ from, to }) => { others(source, chart => { chart.setVisibleTimeRange(from, to) }) }))
  }
  return () => {
    for (const stop of release.splice(0)) stop()
    if (options.crosshair !== false) for (const chart of linked) { try { chart.setSyncedCrosshair(null) } catch { /* disposed */ } }
  }
}
