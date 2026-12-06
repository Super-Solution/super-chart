import React from 'react'
import { Circle, G, Line, Rect, Text } from 'react-native-svg'
import type { DrawingPoint, EngineFrame } from '@supersolutions/super-chart-core'
import { formatPrice } from './labels'
import type { ChartTheme } from './model'
import { lensSegment } from './precision'

export function PrecisionGuide ({ frame, point, theme, precision, locale, fontScale }: {
  frame: EngineFrame; point: DrawingPoint; theme: ChartTheme; precision: number; locale?: string; fontScale: number
}) {
  const g = frame.model.geometry
  const radius = Math.min(39, g.plotHeight / 3, g.plotWidth / 4)
  const cx = point.x < (g.left + g.right) / 2 ? g.right - radius - 4 : g.left + radius + 4
  const cy = Math.min(g.bottom - radius, Math.max(g.top + radius + 4, point.y - 54))
  const magnification = 2.2
  const candles = frame.model.plottedCandles.filter(b => Math.abs(b.x - point.x) <= radius / magnification + 5)
  const width = Math.max(2, Math.min(13, g.plotWidth / Math.max(1, frame.snapshot.viewport.i1 - frame.snapshot.viewport.i0) * 1.4))
  const y = (screen: number) => (screen - point.y) * magnification
  const ink = theme.accent
  const label = formatPrice(frame.panes[0].scale.value(point.y), precision, locale)
  const font = 11 * fontScale, labelHeight = font + 7
  const labelWidth = Math.min(g.plotWidth, Math.max(44, label.length * font * 0.66 + 12))
  const labelX = Math.min(g.right - labelWidth, Math.max(g.left, cx - labelWidth / 2))
  const labelY = cy + radius + 2 + labelHeight <= g.bottom ? cy + radius + 2 : Math.max(g.top, cy - radius - labelHeight - 2)
  return <G>
    <Line x1={point.x} x2={point.x} y1={g.top} y2={g.bottom} stroke={ink} strokeDasharray={[3, 3]} />
    <Line x1={g.left} x2={g.right} y1={point.y} y2={point.y} stroke={ink} strokeDasharray={[3, 3]} />
    <Circle cx={point.x} cy={point.y} r={3} fill={ink} />
    <Circle cx={cx} cy={cy} r={radius} fill={theme.background} />
    {candles.map(b => {
      const dx = (b.x - point.x) * magnification, x = cx + dx
      const color = b.c >= b.o ? theme.up : theme.down
      const wick = lensSegment(dx, y(b.wickTop), y(b.wickBottom), radius - 1, 0.5)
      const top = y(b.bodyTop)
      const body = lensSegment(dx, top, Math.max(top + 1, y(b.bodyBottom)), radius - 1, width / 2)
      return <G key={b.index}>
        {wick && <Line x1={x} x2={x} y1={cy + wick.from} y2={cy + wick.to} stroke={color} />}
        {body && <Rect x={x - width / 2} y={cy + body.from} width={width} height={body.to - body.from} fill={color} />}
      </G>
    })}
    <Circle cx={cx} cy={cy} r={radius} stroke={ink} fill="none" strokeWidth={1.5} />
    <Line x1={cx - 7} x2={cx + 7} y1={cy} y2={cy} stroke={ink} />
    <Line x1={cx} x2={cx} y1={cy - 7} y2={cy + 7} stroke={ink} />
    <Rect x={labelX} y={labelY} width={labelWidth} height={labelHeight} rx={5} fill={theme.background} stroke={ink} strokeWidth={0.75} />
    <Text x={labelX + labelWidth / 2} y={labelY + font + 2} textAnchor="middle" fontSize={font} fontWeight="600" fill={theme.text}>
      {label}
    </Text>
  </G>
}
