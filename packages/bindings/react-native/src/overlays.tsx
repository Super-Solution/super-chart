import React, { useEffect, useId, useMemo, useState } from 'react'
import { Image as NativeImage, Text as NativeText, View, useWindowDimensions } from 'react-native'
import { Circle, ClipPath, Defs, G, Line, Path, Rect, Text } from 'react-native-svg'
import type { AnnotationFigure, AnnotationTone, DrawingBounds, DrawingPoint, EngineFrame } from '@supersolutions/super-chart-core'
import { useDrawingInteraction, type NativeDrawingProps } from './drawings'
import { linePath } from './drawingShapes'
import { AvatarCache } from './avatars'
import { LayerControls } from './LayerControls'
import { indexMarkers, markerBucketSpan, visibleMarkerClusters } from './markerBuckets'
import { annotationPosition, contains, hitsAnnotation, layoutAnnotationLabels, projectAnnotation, type MarkerCluster, type NativeAnnotation, type NativeChartMarker } from './overlaysModel'

export type { NativeAnnotation, NativeChartMarker } from './overlaysModel'
export type { NativeDrawingProps } from './drawings'

export interface NativeLayerProps extends NativeDrawingProps {
  readonly locale?: string
  readonly precision?: number
  readonly interactionMode?: 'chart' | 'scroll' | 'none'
  readonly annotations?: readonly NativeAnnotation[]
  readonly markers?: readonly NativeChartMarker[]
  readonly onAnnotationPress?: (annotation: NativeAnnotation) => void
  readonly onMarkerPress?: (markers: readonly NativeChartMarker[]) => void
  /** Match the host's red-up/green-up convention and chart surface in both color schemes. */
  readonly layerColors?: Partial<Record<AnnotationTone | 'surface', string>>
}
const avatars = new AvatarCache()
const EMPTY_ANNOTATIONS: readonly NativeAnnotation[] = []
const EMPTY_MARKERS: readonly NativeChartMarker[] = []
const DEFAULT_COLORS = { accent: '#8468ef', bull: '#008b72', bear: '#d34f66', neutral: '#858398', surface: '#ffffff' }

function Figure ({ figure: f, color, palette, scale }: { figure: AnnotationFigure, color: string, palette: typeof DEFAULT_COLORS, scale: number }): React.JSX.Element {
  const ink = f.color ?? ('tone' in f && f.tone ? palette[f.tone] : color)
  if (f.type === 'text') {
    const chars = Array.from(f.text)
    const label = chars.length > 26 ? chars.slice(0, 25).join('') + '…' : f.text
    return <Text x={f.x} y={f.y} fontSize={10 * scale} fontWeight="600" fill={ink} textAnchor={f.align === 'center' ? 'middle' : f.align === 'right' ? 'end' : 'start'}>{label}</Text>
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
  if (f.type === 'rect') return <Rect x={f.x} y={f.y} width={f.width} height={f.height} fill={ink} fillOpacity={f.fillOpacity ?? 0} stroke={stroke} strokeDasharray={dash} strokeWidth={f.strokeWidth ?? 1} />
  return <Path d={linePath(f.points) + (f.closed ? ' Z' : '')} fill={ink} fillOpacity={f.fillOpacity ?? 0} stroke={stroke} strokeWidth={f.width ?? 1.5} strokeDasharray={dash} />
}

function badgeOf (cluster: MarkerCluster, scale: number) {
  const count = cluster.members.length
  const text = count > 99 ? '99+' : String(count)
  return { text, width: Math.max(13, text.length * 5.8 + 5) * scale }
}

function Bubble ({ cluster, surface, accent, scale }: { cluster: MarkerCluster, surface: string, accent: string, scale: number }) {
  const representative = cluster.representative
  const { x, y, anchor } = cluster, color = representative.color ?? accent
  const count = cluster.members.length
  const { text: badge, width: badgeWidth } = badgeOf(cluster, scale)
  const initials = Array.from(representative.label.trim())[0]?.toLocaleUpperCase() ?? '•'
  return <G>
    <Line x1={anchor.x} y1={anchor.y} x2={x} y2={y} stroke={color} strokeOpacity={0.65} />
    <Circle cx={anchor.x} cy={anchor.y} r={2} fill={color} />
    <Circle cx={x} cy={y} r={12.5} fill={surface} stroke={color} strokeWidth={2} />
    <Text x={x} y={y + 4 * scale} textAnchor="middle" fontSize={11 * scale} fontWeight="700" fill={color}>{initials}</Text>
    {/* A portrait is a native image above the SVG (see `photos`), so its badge goes there too. */}
    {count > 1 && !representative.avatarUri && <G>
      <Rect x={x + 3} y={y - 5 - 13 * scale} width={badgeWidth} height={13 * scale} rx={6} fill={color} stroke={surface} strokeWidth={1} />
      <Text x={x + 3 + badgeWidth / 2} y={y - 5 - 3.4 * scale} fill={surface} fontSize={8 * scale} textAnchor="middle" fontWeight="700">{badge}</Text>
    </G>}
  </G>
}

/** Optional native SVG layers. Picking runs only after the chart has distinguished a tap from a pan/pinch. */
export function useNativeLayers (frame: EngineFrame | null, props: NativeLayerProps, window?: { left: number, right: number, offsetX: number }) {
  const { fontScale: scale } = useWindowDimensions()
  const [choices, choose] = useState<readonly NativeAnnotation[] | null>(null)
  const id = 'sc' + useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const palette = useMemo(() => ({ ...DEFAULT_COLORS, ...props.layerColors }), [props.layerColors])
  const annotations = props.annotations ?? EMPTY_ANNOTATIONS, markers = props.markers ?? EMPTY_MARKERS
  const bounds = frame?.model.geometry
  const visible = useMemo<DrawingBounds | undefined>(() => bounds && ({
    left: window?.left ?? bounds.left, right: window?.right ?? bounds.right, top: bounds.top, bottom: bounds.bottom
  }), [bounds, window?.left, window?.right])
  const wide = window !== undefined
  const layout = useMemo(() => {
    if (!frame || !visible) return { painted: [], visible: [], hidden: [] }
    const project = (clip: DrawingBounds) => annotations.flatMap(a => projectAnnotation(frame, a, palette, props.locale, clip, props.precision) ?? [])
    const inView = layoutAnnotationLabels(project(visible), visible, scale)
    if (!wide) return { ...inView, painted: inView.visible }
    // Edge captions belong to the visible viewport. Prepaint the geometry to either side for UI-thread panning.
    const byId = new Map(inView.visible.map(a => [a.spec.key, a.figures.filter(f => f.type === 'text')]))
    const painted = project(frame.model.geometry).map(a => ({ ...a, figures: [...a.figures.filter(f => f.type !== 'text'), ...(byId.get(a.spec.key) ?? [])] }))
    return { ...inView, painted }
  }, [frame, visible, annotations, palette, props.locale, props.precision, scale, wide])
  const span = frame ? markerBucketSpan(frame) : 1, bars = frame?.drawingContext.bars
  const buckets = useMemo(() => indexMarkers(bars ?? [], markers, span), [bars, markers, span])
  const { clusters, buffered } = useMemo(() => {
    if (!frame || !visible) return { clusters: [], buffered: [] }
    const clusters = visibleMarkerClusters(frame, buckets, span, visible)
    if (!wide) return { clusters, buffered: clusters }
    const visibleBySlot = new Map(clusters.map(c => [c.slot, c]))
    const buffered = visibleMarkerClusters(frame, buckets, span).map(c => visibleBySlot.get(c.slot) ?? c)
    return { clusters, buffered }
  }, [frame, visible, buckets, span, wide])
  useEffect(() => {
    for (const c of buffered) if (c.representative.avatarUri) avatars.warm(c.representative.avatarUri, uri => NativeImage.prefetch(uri))
  }, [buffered])
  const focus = useMemo(() => visible ? layout.visible.flatMap(entry => {
    const point = annotationPosition(entry, visible)
    return point ? [{ entry, point }] : []
  }) : [], [layout, visible])
  const drawing = useDrawingInteraction(frame, props, palette.accent, palette.surface)
  function tap (point: DrawingPoint): boolean {
    if (!bounds || !contains(bounds, point)) return false
    if (props.drawingTool) return drawing.tap(point)
    if (props.onMarkerPress) {
      const cluster = clusters.find(c => Math.hypot(c.x - point.x, c.y - point.y) <= 24)
      if (cluster) { props.onMarkerPress(cluster.members); return true }
    }
    if (drawing.tap(point)) return true
    const hits = layout.visible.filter(entry => hitsAnnotation(entry, point, scale)).map(a => a.spec)
    if (hits.length > 1) { choose(hits); return true }
    if (hits.length === 1 && props.onAnnotationPress) { props.onAnnotationPress(hits[0]); return true }
    return false
  }
  const annotationNodes = useMemo(() => layout.painted.map(({ spec, figures, color }) => <G key={spec.key}>
    {figures.map((f, i) => <Figure key={i} figure={f} color={color} palette={palette} scale={scale} />)}
  </G>), [layout, palette, scale])
  const bubbleNodes = useMemo(() => buffered.map(c => <Bubble key={c.slot} cluster={c} surface={palette.surface} accent={palette.accent} scale={scale} />), [buffered, palette, scale])
  // Portraits are native images, not SVG images: react-native-svg decodes an SVG image again every time it redraws,
  // which on Android is every new frame of data. A native image is decoded once and composited.
  const photos = useMemo(() => bounds ? buffered.filter(c => c.representative.avatarUri && c.y - 11 >= bounds.top && c.y + 11 <= bounds.bottom).map(c => {
    const color = c.representative.color ?? palette.accent, badge = badgeOf(c, scale)
    return <React.Fragment key={c.slot}>
      <NativeImage source={{ uri: c.representative.avatarUri }} resizeMode="cover" fadeDuration={0}
        style={{ position: 'absolute', left: c.x - 11, top: c.y - 11, width: 22, height: 22, borderRadius: 11 }} />
      {c.members.length > 1 && <View style={{ position: 'absolute', left: c.x + 3, top: c.y - 5 - 13 * scale, width: badge.width, height: 13 * scale,
        borderRadius: 6, backgroundColor: color, borderColor: palette.surface, borderWidth: 1, alignItems: 'center', justifyContent: 'center' }}>
        <NativeText allowFontScaling={false} style={{ color: palette.surface, fontSize: 8 * scale, fontWeight: '700' }}>{badge.text}</NativeText>
      </View>}
    </React.Fragment>
  }) : null, [buffered, bounds, palette, scale])
  const controls = visible && props.interactionMode !== 'none' && (clusters.length > 0 || focus.length > 0) && <LayerControls
    bounds={visible} offsetX={window?.offsetX ?? 0} clusters={clusters} annotations={focus}
    hidden={layout.hidden} choices={choices} choose={choose} locale={props.locale} precision={props.precision ?? frame?.pricePrecision ?? 2}
    ink={palette.accent} surface={palette.surface} onMarkerPress={props.onMarkerPress} onAnnotationPress={props.onAnnotationPress} />
  return { ...drawing, tap, controls, photos, nodes: bounds && <G>
    <Defs><ClipPath id={id}><Rect x={bounds.left} y={bounds.top} width={bounds.right - bounds.left} height={bounds.bottom - bounds.top} /></ClipPath></Defs>
    <G clipPath={'url(#' + id + ')'}>{annotationNodes}{drawing.nodes}{bubbleNodes}</G>
  </G> }
}
