import React from 'react'
import { useWindowDimensions } from 'react-native'
import { formatPrice } from './labels'
import { Circle, Ellipse, G, Image, Path, Rect, Text } from 'react-native-svg'
import type { DrawingGeometry, DrawingPoint } from '@supersolutions/super-chart-core'

export function linePath (points: readonly DrawingPoint[]): string {
  return points.map((p, i) => (i === 0 ? 'M' : 'L') + p.x + ' ' + p.y).join(' ')
}

/** One SVG path for all the segments of a retained object. This bounds native nodes for grids and profiles. */
export function DrawingShape ({ geometry, selected, ink, surface, precision, locale }: {
  geometry: DrawingGeometry
  selected: boolean
  ink: string
  surface: string
  locale?: string
  precision: number
}): React.JSX.Element {
  const { fontScale } = useWindowDimensions()
  const style = geometry.style
  const color = style?.color ?? ink
  const fill = style?.fillColor ?? color
  const width = style?.width ?? 1.5
  const dash = style?.dash === 'dashed' ? [width * 4, width * 2] : style?.dash === 'dotted' ? [1, width * 2 + 2] : undefined
  const textColor = style?.textColor ?? color
  const segments: string[] = []
  const shapes: React.ReactNode[] = []
  const labels: React.ReactNode[] = []
  for (const [i, p] of geometry.primitives.entries()) {
    switch (p.kind) {
      case 'line':
        segments.push(linePath([p.from, p.to]))
        break
      case 'rect':
        shapes.push(<Rect key={i} x={p.from.x} y={p.from.y} width={p.to.x - p.from.x} height={p.to.y - p.from.y} fill={fill} fillOpacity={style?.fillOpacity ?? 0.12} />)
        break
      case 'polygon':
        shapes.push(<Path key={i} d={linePath(p.points) + ' Z'} fill={fill} fillOpacity={style?.fillOpacity ?? 0.12} />)
        break
      case 'ellipse':
        shapes.push(<Ellipse key={i} cx={p.center.x} cy={p.center.y} rx={p.radiusX} ry={p.radiusY} fill={fill} fillOpacity={style?.fillOpacity ?? 0.12} stroke={color} strokeWidth={width} strokeDasharray={dash} />)
        break
      case 'stroke':
        shapes.push(<Path key={i} d={linePath(p.points)} fill="none" stroke={color} strokeWidth={p.width} strokeOpacity={p.opacity} strokeLinecap="round" strokeLinejoin="round" />)
        break
      case 'image':
        shapes.push(<Image key={i} href={{ uri: p.source }} x={p.bounds.left} y={p.bounds.top} width={p.bounds.right - p.bounds.left} height={p.bounds.bottom - p.bounds.top} preserveAspectRatio="xMidYMid meet" />)
        break
      case 'text':
        labels.push(<Text key={i} x={p.position.x} y={p.position.y} fill={textColor} fontSize={10 * fontScale} textAnchor={p.align === 'right' ? 'end' : p.align === 'center' ? 'middle' : 'start'}>{p.price === undefined ? p.text : p.text + '  ' + formatPrice(p.price, precision, locale)}</Text>)
        break
      case 'label': {
        const lines = p.price === undefined ? p.lines : [formatPrice(p.price, precision, locale)]
        labels.push(<G key={i}>
          {p.boxed && <Rect x={p.bounds.left} y={p.bounds.top} width={p.bounds.right - p.bounds.left} height={Math.max(p.bounds.bottom - p.bounds.top, (8 + lines.length * 14) * fontScale)} rx={3} fill={surface} stroke={color} />}
          {lines.map((line, index) => <Text key={index} x={p.bounds.left + 4} y={p.bounds.top + (12 + index * 14) * fontScale} fontSize={11 * fontScale} fill={textColor}>{line}</Text>)}
        </G>)
        break
      }
    }
  }
  return <G>
    {shapes}
    {segments.length > 0 && <Path d={segments.join(' ')} fill="none" stroke={color} strokeWidth={width} strokeDasharray={dash} strokeLinecap="round" />}
    {labels}
    {selected && !geometry.locked && geometry.handles.map(h => <Circle key={h.anchorIndex} cx={h.point.x} cy={h.point.y} r={5} fill={surface} stroke={color} strokeWidth={2.5} />)}
  </G>
}
