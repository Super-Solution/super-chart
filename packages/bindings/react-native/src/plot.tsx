import * as React from 'react'
import { useWindowDimensions } from 'react-native'
import { formatScaleLabel } from './labels'
import { ClipPath, Defs, G, Line, Path, Rect, Text } from 'react-native-svg'
import {
  timeAxisTicks, type EngineFrame, type EnginePane, type FinancialChartModel, type Timespan
} from '@supersolutions/super-chart-core'
import type { ChartTheme, NativeChartMode } from './model'

const px = (value: number): string => String(Math.round(value * 100) / 100)
const swatches = ['#438be0', '#d79036', '#b467cf', '#45a8a3', '#e07b78']

export function seriesColor (pane: EnginePane, id: string, theme: ChartTheme): string {
  const index = pane.frame.model.plottedSeries.findIndex(series => series.source.id === id)
  return pane.frame.figureStyles?.get(id)?.color ?? (index < 0 ? theme.accent : swatches[index % swatches.length])
}

function linePath (points: ReadonlyArray<{ x: number; y: number; index: number }>): string {
  let previous = -2
  return points.map(point => {
    const command = point.index === previous + 1 ? 'L' : 'M'
    previous = point.index
    return command + px(point.x) + ' ' + px(point.y)
  }).join('')
}

function bodyWidth (model: FinancialChartModel): number {
  const step = model.xPositions.length > 1 ? Math.abs(model.xPositions[1] - model.xPositions[0]) : 7
  return Math.max(0.75, Math.min(25, step * 0.68))
}

function Candles ({ model, mode, theme }: { model: FinancialChartModel; mode: NativeChartMode; theme: ChartTheme }) {
  if (mode === 'line') {
    const points = model.plottedCandles.map(bar => ({ x: bar.x, y: model.y(bar.c), index: bar.index }))
    return <Path d={linePath(points)} fill="none" stroke={theme.accent} strokeWidth={1.8} />
  }
  const bodies = ['', ''], wicks = ['', '']
  const width = bodyWidth(model)
  for (const bar of model.plottedCandles) {
    const side = bar.c >= bar.o ? 0 : 1
    wicks[side] += 'M' + px(bar.x) + ' ' + px(bar.wickTop) + 'V' + px(bar.wickBottom)
    bodies[side] += 'M' + px(bar.x - width / 2) + ' ' + px(bar.bodyTop) + 'h' + px(width) + 'v' +
      px(Math.max(1, bar.bodyBottom - bar.bodyTop)) + 'h-' + px(width) + 'Z'
  }
  return <>{[theme.up, theme.down].map((color, side) => <G key={side}>
    <Path d={wicks[side]} stroke={color} strokeWidth={1} fill="none" />
    <Path d={bodies[side]} fill={color} />
  </G>)}</>
}

function Series ({ pane, theme, behind }: { pane: EnginePane; theme: ChartTheme; behind: boolean }) {
  const { model, figureStyles, snapshot } = pane.frame
  const width = bodyWidth(model)
  return <>{model.plottedSeries.filter(({ source }) => (source.type === 'bar') === behind).map(({ source, points, zeroY }) => {
    const style = figureStyles?.get(source.id)
    const color = seriesColor(pane, source.id, theme)
    if (source.type === 'scatter') {
      const circles = points.map(p => 'M' + px(p.x) + ' ' + px(p.y) + 'h0.05').join('')
      return <Path key={source.id} d={circles} stroke={color} strokeLinecap="round" strokeWidth={3} fill="none" />
    }
    if (source.type !== 'bar') return <Path key={source.id} d={linePath(points)} fill="none" stroke={color}
      strokeWidth={style?.lineWidth ?? 1.5} strokeDasharray={style?.dash ? Array.from(style.dash) : undefined} />
    const buckets = new Map<string, string>()
    const baseline = zeroY ?? model.y(style?.base ?? 0)
    if (!Number.isFinite(baseline)) return null
    points.forEach((point, i) => {
      const previous = points[i - 1]?.value ?? point.value
      const bar = snapshot.bars[point.index]
      let stroke = color
      if (style?.byChange) stroke = point.value >= previous ? theme.up : theme.down
      else if (style?.momentum) stroke = point.value >= 0 ? theme.up : theme.down
      else if (style?.key === 'volume' && bar) stroke = bar.close >= bar.open ? theme.up : theme.down
      const muted = style?.momentum && ((point.value >= 0) !== (point.value >= previous))
      const bucket = stroke + (muted ? '|muted' : '')
      buckets.set(bucket, (buckets.get(bucket) ?? '') + 'M' + px(point.x) + ' ' + px(baseline) + 'V' + px(point.y))
    })
    return <G key={source.id} opacity={source.overlay ? 0.4 : 0.85}>{Array.from(buckets, ([key, path]) => <Path key={key}
      d={path} stroke={key.split('|')[0]} opacity={key.endsWith('|muted') ? 0.52 : 1} strokeWidth={width} fill="none" />)}</G>
  })}</>
}

/** Fill only adjacent, paired samples. Diverging cloud colours meet at the interpolated intersection. */
function Bands ({ pane, theme }: { pane: EnginePane; theme: ChartTheme }) {
  const series = pane.frame.model.plottedSeries
  return <>{series.flatMap(item => {
    const style = pane.frame.figureStyles?.get(item.source.id)
    if (!style?.fillTo) return []
    const owner = JSON.parse(item.source.id)[0] as string
    const other = series.find(s => s.source.id === JSON.stringify([owner, style.fillTo]))
    if (!other) return []
    const byIndex = new Map(other.points.map(point => [point.index, point]))
    const paths = ['', '']
    const colors = style.fillColors ?? [seriesColor(pane, item.source.id, theme), seriesColor(pane, item.source.id, theme)]
    const vertex = (x: number, y: number) => px(x) + ' ' + px(y)
    for (let i = 1; i < item.points.length; i++) {
      const a = item.points[i - 1], b = item.points[i]
      if (b.index !== a.index + 1) continue
      const c = byIndex.get(a.index), d = byIndex.get(b.index)
      if (!c || !d) continue
      const before = a.y - c.y, after = b.y - d.y
      const side = (before || after) > 0 ? 1 : 0
      const start = 'M' + vertex(a.x, a.y), end = 'L' + vertex(b.x, b.y) + 'L' + vertex(b.x, d.y)
      if (before * after < 0) {
        const t = before / (before - after)
        const cross = vertex(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)
        paths[side] += start + 'L' + cross + 'L' + vertex(a.x, c.y) + 'Z'
        paths[1 - side] += 'M' + cross + end + 'Z'
      } else paths[side] += start + end + 'L' + vertex(a.x, c.y) + 'Z'
    }
    return paths.map((path, side) => <Path key={item.source.id + side} d={path} fill={colors[side]} fillOpacity={0.1} />)
  })}</>
}

export interface PlotProps {
  part?: 'plot' | 'axis'
  frame: EngineFrame
  mode: NativeChartMode
  theme: ChartTheme
  precision: number
  timespan: Timespan
  locale?: string
  timeZone?: string
  symbolTimezone?: string
  clipPrefix: string
  underlay?: React.ReactNode
}

export const ChartPlot = React.memo(function ChartPlot ({
  frame, mode, theme, precision, timespan, locale, timeZone, symbolTimezone, clipPrefix, part, underlay
}: PlotProps) {
  const { fontScale } = useWindowDimensions()
  const chart = part !== 'axis', axis = part !== 'plot'
  const { geometry, xPositions } = frame.model
  const ticks = timeAxisTicks(frame.snapshot.bars.map(bar => bar.timestamp), xPositions, {
    minSpacing: 55 * fontScale, left: geometry.left, right: geometry.right, timeZone, symbolTimezone, timespan, locale
  })
  const latest = frame.snapshot.latestBar
  return <>{frame.panes.map((pane, i) => {
    const { model } = pane.frame
    const g = model.geometry
    const clip = clipPrefix + 'pane' + i
    const primary = pane.id === 'price'
    const lastY = primary && latest ? pane.scale.y(latest.close) : NaN
    const showLast = lastY >= g.top && lastY <= g.bottom
    const lastColor = latest && latest.close < latest.open ? theme.down : theme.up
    const lastTag = latest ? formatScaleLabel(pane.scale.label(latest.close, precision), locale) : ''
    let prevLabelY = -Infinity
    return <G key={pane.id} translateY={pane.top}>
      <Defs><ClipPath id={clip}><Rect x={g.left} y={g.top} width={g.plotWidth} height={g.plotHeight} /></ClipPath></Defs>
      {model.yTicks.slice().sort((a, b) => pane.scale.y(a) - pane.scale.y(b)).map(value => {
        const y = pane.scale.y(value)
        if (!Number.isFinite(y) || y < g.top || y > g.bottom || y - prevLabelY < 22 * fontScale) return null
        prevLabelY = y
        return <G key={value}>
          {chart && <Line x1={g.left} x2={g.right} y1={y} y2={y} stroke={theme.grid} strokeWidth={0.7} />}
          {axis && (!showLast || Math.abs(y - lastY) > 15 * fontScale) && <Text x={g.right + 4} y={y + 3.5 * fontScale} fontSize={10 * fontScale} fill={theme.muted}>
            {formatScaleLabel(pane.scale.label(value, primary ? precision : 2), locale)}
          </Text>}
        </G>
      })}
      {chart && <G clipPath={'url(#' + clip + ')'}>
        {primary && underlay}
        <Bands pane={pane} theme={theme} />
        {(pane.frame.levels ?? []).map(value => <Line key={value} x1={g.left} x2={g.right} y1={model.y(value)}
          y2={model.y(value)} stroke={theme.muted} strokeDasharray={[3, 4]} strokeWidth={0.7} />)}
        <Series pane={pane} theme={theme} behind />
        {primary && <Candles model={model} theme={theme} mode={mode} />}
        <Series pane={pane} theme={theme} behind={false} />
        {showLast && <Line x1={g.left} x2={g.right} y1={lastY} y2={lastY} stroke={lastColor} strokeDasharray={[2, 4]} />}
      </G>}
      {axis && showLast && <G>
        <Rect x={g.right} y={lastY - 9 * fontScale} width={g.width - g.right} height={18 * fontScale} rx={3} fill={theme.background} />
        <Rect x={g.right} y={lastY - 9 * fontScale} width={g.width - g.right} height={18 * fontScale} rx={3} fill={lastColor} opacity={0.16} />
        <Text x={g.right + 4} y={lastY + 3.5 * fontScale} fontSize={10.5 * fontScale} fontWeight="bold" fill={lastColor}>{lastTag}</Text>
      </G>}
      {axis && pane.frame.title && <Text x={g.left + 3} y={14 * fontScale} fill={theme.muted} fontSize={10 * fontScale}>{pane.frame.title}</Text>}
      {chart && i === frame.panes.length - 1 && ticks.map(tick => {
        const x = xPositions[tick.index]
        const align = x < g.left + 20 ? 'start' : x > g.right - 20 ? 'end' : 'middle'
        return <Text key={tick.index} x={x} y={Math.min(pane.height - 5, g.bottom + 17 * fontScale)} textAnchor={align}
          fill={theme.muted} fontSize={10 * fontScale}>{tick.label}</Text>
      })}
    </G>
  })}</>
})
