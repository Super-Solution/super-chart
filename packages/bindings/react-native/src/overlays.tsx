import React, { useId, useMemo } from 'react'
import { Circle, ClipPath, Defs, G, Image, Line, Path, Rect, Text } from 'react-native-svg'
import type { AnnotationFigure, AnnotationTone, DrawingPoint, EngineFrame } from '@supersolutions/super-chart-core'
import { useDrawingInteraction, type NativeDrawingProps } from './drawings'
import { linePath } from './drawingShapes'
import { clusterMarkers, contains, hitsAnnotation, layoutAnnotationLabels, projectAnnotation, type MarkerCluster, type NativeAnnotation, type NativeChartMarker } from './overlaysModel'

export type { NativeAnnotation, NativeChartMarker } from './overlaysModel'
export type { NativeDrawingProps } from './drawings'

export interface NativeLayerProps extends NativeDrawingProps {
  readonly annotations?: readonly NativeAnnotation[]
  readonly markers?: readonly NativeChartMarker[]
  readonly onAnnotationPress?: (annotation: NativeAnnotation) => void
  readonly onMarkerPress?: (markers: readonly NativeChartMarker[]) => void
  /** Match the host's red-up/green-up convention and chart surface in both color schemes. */
  readonly layerColors?: Partial<Record<AnnotationTone | 'surface', string>>
}
const EMPTY_ANNOTATIONS: readonly NativeAnnotation[] = []
const EMPTY_MARKERS: readonly NativeChartMarker[] = []
const DEFAULT_COLORS = { accent: '#8468ef', bull: '#008b72', bear: '#d34f66', neutral: '#858398', surface: '#ffffff' }

function Figure ({ figure: f, color, palette }: { figure: AnnotationFigure, color: string, palette: typeof DEFAULT_COLORS }): React.JSX.Element {
  const ink = f.color ?? ('tone' in f && f.tone ? palette[f.tone] : color)
  if (f.type === 'text') {
    const chars = Array.from(f.text)
    const label = chars.length > 26 ? chars.slice(0, 25).join('') + '…' : f.text
    return <Text x={f.x} y={f.y} fontSize={10} fontWeight="600" fill={ink} textAnchor={f.align === 'center' ? 'middle' : f.align === 'right' ? 'end' : 'start'}>{label}</Text>
  }
  if (f.type === 'marker') {
    const r = f.size ?? 5
    if (f.shape === 'circle') return <Circle cx={f.x} cy={f.y} r={r} fill={ink} />
    // The native templates also support explicit up/down event markers.
    const triangle = f.shape === 'triangle-up' || f.shape === 'triangle-down'
    const direction = f.shape === 'triangle-down' ? -1 : 1
    const d = triangle
      ? linePath([{ x: f.x, y: f.y - direction * r }, { x: f.x + r, y: f.y + direction * r }, { x: f.x - r, y: f.y + direction * r }]) + ' Z'
      : 'M' + f.x + ' ' + (f.y - r) + 'l' + r + ' ' + r + 'l-' + r + ' ' + r + 'l-' + r + ' -' + r + 'Z'
    return <Path d={d} fill={ink} />
  }
  const dash = f.dash === 'solid' ? undefined : [...(f.dash ?? [4, 3])]
  if (f.type === 'line') return <Line x1={f.from.x} y1={f.from.y} x2={f.to.x} y2={f.to.y} stroke={ink} strokeWidth={f.width ?? 1.5} strokeDasharray={dash} />
  const stroke = f.stroke === false ? 'none' : ink
  if (f.type === 'rect') return <Rect x={f.x} y={f.y} width={f.width} height={f.height} fill={ink} fillOpacity={f.fillOpacity ?? 0} stroke={stroke} strokeDasharray={dash} strokeWidth={1} />
  return <Path d={linePath(f.points) + (f.closed ? ' Z' : '')} fill={ink} fillOpacity={f.fillOpacity ?? 0} stroke={stroke} strokeWidth={f.width ?? 1.5} strokeDasharray={dash} />
}

function Bubble ({ cluster, prefix, surface, accent }: { cluster: MarkerCluster, prefix: string, surface: string, accent: string }) {
  const representative = cluster.representative
  const { x, y, anchor } = cluster, color = representative.color ?? accent
  const clip = prefix + '-avatar-' + cluster.slot
  const count = cluster.members.length
  const badge = count > 99 ? '99+' : String(count)
  const initials = Array.from(representative.label.trim())[0]?.toLocaleUpperCase() ?? '•'
  return <G>
    <Line x1={anchor.x} y1={anchor.y} x2={x} y2={y} stroke={color} strokeOpacity={0.65} />
    <Circle cx={anchor.x} cy={anchor.y} r={2} fill={color} />
    <Circle cx={x} cy={y} r={12.5} fill={surface} stroke={color} strokeWidth={2} />
    <Text x={x} y={y + 4} textAnchor="middle" fontSize={11} fontWeight="700" fill={color}>{initials}</Text>
    {representative.avatarUri && <G>
      <Defs><ClipPath id={clip}><Circle cx={x} cy={y} r={11} /></ClipPath></Defs>
      <Image href={{ uri: representative.avatarUri }} x={x - 11} y={y - 11} width={22} height={22} preserveAspectRatio="xMidYMid slice" clipPath={'url(#' + clip + ')'} />
    </G>}
    {count > 1 && <G>
      <Rect x={x + 3} y={y - 18} width={Math.max(13, badge.length * 5.8 + 5)} height={13} rx={6} fill={color} stroke={surface} strokeWidth={1} />
      <Text x={x + 3 + Math.max(13, badge.length * 5.8 + 5) / 2} y={y - 8.4} fill={surface} fontSize={8} textAnchor="middle" fontWeight="700">{badge}</Text>
    </G>}
  </G>
}

/** Optional native SVG layers. Picking runs only after the chart has distinguished a tap from a pan/pinch. */
export function useNativeLayers (frame: EngineFrame | null, props: NativeLayerProps) {
  const id = 'sc' + useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const palette = useMemo(() => ({ ...DEFAULT_COLORS, ...props.layerColors }), [props.layerColors])
  const annotations = props.annotations ?? EMPTY_ANNOTATIONS, markers = props.markers ?? EMPTY_MARKERS
  const projected = useMemo(() => frame
    ? layoutAnnotationLabels(annotations.flatMap(a => projectAnnotation(frame, a, palette) ?? []), frame.model.geometry)
    : [], [frame, annotations, palette])
  const clusters = useMemo(() => frame ? clusterMarkers(frame, markers) : [], [frame, markers])
  const drawing = useDrawingInteraction(frame, props, palette.accent, palette.surface)
  const bounds = frame?.model.geometry
  function tap (point: DrawingPoint): boolean {
    if (!bounds || !contains(bounds, point)) return false
    if (props.drawingTool) return drawing.tap(point)
    if (props.onMarkerPress) {
      const cluster = clusters.find(c => Math.hypot(c.x - point.x, c.y - point.y) <= 24)
      if (cluster) { props.onMarkerPress(cluster.members); return true }
    }
    if (drawing.tap(point)) return true
    if (props.onAnnotationPress) {
      for (let i = projected.length - 1; i >= 0; i--) {
        if (hitsAnnotation(projected[i], point)) { props.onAnnotationPress(projected[i].spec); return true }
      }
    }
    return false
  }
  const annotationNodes = useMemo(() => projected.map(({ spec, figures, color }) => <G key={spec.key}>
    {figures.map((f, i) => <Figure key={i} figure={f} color={color} palette={palette} />)}
  </G>), [projected, palette])
  const bubbleNodes = useMemo(() => clusters.map(c => <Bubble key={c.slot} cluster={c} prefix={id} surface={palette.surface} accent={palette.accent} />), [clusters, id, palette])
  return { ...drawing, tap, nodes: bounds && <G>
    <Defs><ClipPath id={id}><Rect x={bounds.left} y={bounds.top} width={bounds.right - bounds.left} height={bounds.bottom - bounds.top} /></ClipPath></Defs>
    <G clipPath={'url(#' + id + ')'}>{annotationNodes}{drawing.nodes}{bubbleNodes}</G>
  </G> }
}
