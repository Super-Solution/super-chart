import React, { useId } from 'react'
import { Circle, ClipPath, Defs, G, Line, Rect, Text } from 'react-native-svg'
import type { DrawingPoint, EngineFrame } from '@supersolutions/super-chart-core'
import { formatPrice } from './labels'
import type { ChartTheme } from './model'

export function PrecisionGuide ({ frame, point, theme, precision, locale, fontScale }: {
  frame: EngineFrame; point: DrawingPoint; theme: ChartTheme; precision: number; locale?: string; fontScale: number
}) {
  const id = 'lens' + useId().replace(/[^a-z0-9]/gi, '')
  const g = frame.model.geometry
  const radius = Math.min(39, g.plotHeight / 3, g.plotWidth / 4)
  const cx = point.x < (g.left + g.right) / 2 ? g.right - radius - 4 : g.left + radius + 4
  const cy = Math.min(g.bottom - radius, Math.max(g.top + radius + 4, point.y - 54))
  const magnification = 2.2
  const candles = frame.model.plottedCandles.filter(b => Math.abs(b.x - point.x) <= radius / magnification + 5)
  const width = Math.max(2, Math.min(13, g.plotWidth / Math.max(1, frame.snapshot.viewport.i1 - frame.snapshot.viewport.i0) * 1.4))
  const y = (screen: number) => cy + (screen - point.y) * magnification
  const ink = theme.accent
  return <G>
    <Line x1={point.x} x2={point.x} y1={g.top} y2={g.bottom} stroke={ink} strokeDasharray={[3, 3]} />
    <Line x1={g.left} x2={g.right} y1={point.y} y2={point.y} stroke={ink} strokeDasharray={[3, 3]} />
    <Circle cx={point.x} cy={point.y} r={3} fill={ink} />
    <Defs><ClipPath id={id}><Circle cx={cx} cy={cy} r={radius} /></ClipPath></Defs>
    <Circle cx={cx} cy={cy} r={radius} fill={theme.background} />
    <G clipPath={'url(#' + id + ')'}>{candles.map(b => {
      const x = cx + (b.x - point.x) * magnification
      const color = b.c >= b.o ? theme.up : theme.down
      return <G key={b.index}><Line x1={x} x2={x} y1={y(b.wickTop)} y2={y(b.wickBottom)} stroke={color} />
        <Rect x={x - width / 2} y={y(b.bodyTop)} width={width} height={Math.max(1, (b.bodyBottom - b.bodyTop) * magnification)} fill={color} />
      </G>
    })}</G>
    <Circle cx={cx} cy={cy} r={radius} stroke={ink} fill="none" strokeWidth={1.5} />
    <Line x1={cx - 7} x2={cx + 7} y1={cy} y2={cy} stroke={ink} />
    <Line x1={cx} x2={cx} y1={cy - 7} y2={cy + 7} stroke={ink} />
    <Text x={cx} y={cy + radius * 0.73} textAnchor="middle" fontSize={10 * fontScale} stroke={theme.background} strokeWidth={2} fill={theme.text}>
      {formatPrice(frame.panes[0].scale.value(point.y), precision, locale)}
    </Text>
  </G>
}
