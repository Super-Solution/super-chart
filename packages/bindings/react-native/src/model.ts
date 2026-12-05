import {
  clampContinuousViewport, defaultViewport, EngineIndicators, nearestBarIndex, openingBars, viewportSpan,
  type EngineIndicatorSpec, type FrameIndicator, type IndicatorDefinition, type MarketBar, type RealtimeViewSnapshot,
  type Timespan, type Viewport
} from '@supersolutions/super-chart-core'

export interface ChartTheme {
  background: string
  text: string
  muted: string
  grid: string
  up: string
  down: string
  accent: string
}

export const LIGHT_THEME: ChartTheme = {
  background: '#ffffff', text: '#201c30', muted: '#706b80', grid: '#e8e6ee',
  up: '#087b58', down: '#bf384b', accent: '#7054cf'
}
export const DARK_THEME: ChartTheme = {
  background: '#13121a', text: '#f5f3fb', muted: '#aaa5bb', grid: '#302c3c',
  up: '#54cd9e', down: '#ff8492', accent: '#b69aff'
}

export type NativeChartMode = 'candles' | 'heikin-ashi' | 'line'
export const CHART_LIMITS = { minBars: 10, maxBars: 480, rightPaddingBars: 2 }
export const DEFAULT_STUDIES: readonly EngineIndicatorSpec[] = [{ name: 'MA', params: [20] }, { name: 'EMA', params: [21] }]

/** Store a time anchor so prepending history does not move the reader away from the selected dates. */
export interface ViewAnchor { time: number; offset: number; span: number; following: boolean }

export function resolveWindow (bars: readonly MarketBar[], anchor: ViewAnchor | null, width: number): Viewport {
  if (!anchor) return defaultViewport(bars.length, openingBars(width), CHART_LIMITS)
  const start = anchor.following ? bars.length + CHART_LIMITS.rightPaddingBars - anchor.span
    : (nearestBarIndex(bars, anchor.time) ?? 0) + anchor.offset
  return clampContinuousViewport({ i0: start, i1: start + anchor.span - 1 }, bars.length, CHART_LIMITS)
}

export function windowAnchor (bars: readonly MarketBar[], viewport: Viewport): ViewAnchor | null {
  if (!bars.length) return null
  const index = Math.min(bars.length - 1, Math.floor(viewport.i0))
  return {
    time: bars[index].timestamp, offset: viewport.i0 - index, span: viewportSpan(viewport),
    following: viewport.i1 >= bars.length - 1 + CHART_LIMITS.rightPaddingBars - 0.01
  }
}

export function snapshotForWindow (bars: readonly MarketBar[], viewport: Viewport, mode: NativeChartMode): RealtimeViewSnapshot {
  const dataStart = Math.floor(viewport.i0)
  return {
    version: 0, viewport, dataStart, length: bars.length, hasMore: false,
    following: viewport.i1 >= bars.length - 1, mode: mode === 'heikin-ashi' ? mode : 'raw',
    bars: bars.slice(dataStart, Math.ceil(viewport.i1) + 1), latestBar: bars[bars.length - 1], ma20: [], ema21: []
  }
}

export function computeStudies (
  bars: readonly MarketBar[], specs: readonly EngineIndicatorSpec[], showVolume: boolean,
  definitions?: readonly IndicatorDefinition[]
): FrameIndicator[] {
  const engine = new EngineIndicators()
  for (const definition of definitions ?? []) engine.register(definition)
  for (const spec of specs) engine.add(spec)
  if (showVolume && !specs.some(spec => spec.name.toUpperCase() === 'VOL')) engine.add({ name: 'VOL', pane: 'overlay' })
  const instances = new Map(engine.list().map(item => [item.id, item]))
  return engine.compute(bars).map(item => ({
    ...item, pane: item.pane === 'separate' ? item.paneId ?? item.id : 'price', overlay: item.pane === 'overlay',
    label: [item.name, ...(instances.get(item.id)?.params ?? [])].join(' ')
  }))
}

export function periodTimespan (period: string): Timespan {
  const unit = period.trim().replace(/^[\d.\s]+/, '')
  if (unit === 'M' || /^mon/i.test(unit)) return 'month'
  if (/^[yY]/.test(unit)) return 'year'
  if (/^[wW]/.test(unit)) return 'week'
  if (/^[dD]/.test(unit)) return 'day'
  if (/^[hH]/.test(unit)) return 'hour'
  if (/^[sS]/.test(unit)) return 'second'
  return 'minute'
}
