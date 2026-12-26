import * as React from 'react'
import {
  StyleSheet, Text, useColorScheme, useWindowDimensions, View,
  type AccessibilityActionEvent, type LayoutChangeEvent, type StyleProp, type ViewStyle
} from 'react-native'
import Animated, { useReducedMotion } from 'react-native-reanimated'
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg'
import {
  clampContinuousViewport, derivePrecision, normalizeBars, resolveMotion, toHeikinAshi, viewportSpan, zoomContinuousViewport,
  inspectDepthHeatmap, projectDepthHeatmap, type DepthHeatmapInspection,
  type DrawingPoint, type EngineFrame, type EngineIndicatorSpec, type IndicatorDefinition, type MarketBar, type MotionOptions,
  type PriceScaleOptions, type Timespan, type Viewport
} from '@supersolutions/super-chart-core'
import { DepthHeatmap, type NativeDepthHeatmap } from './DepthHeatmap'
import { bufferedFrame, dragPriceRange } from './camera'
import { useChartMotion } from './nativeMotion'
import { usePriceGlide, useViewportGlide } from './glide'
import { drawingSight, nearestOHLC } from './precision'
import { PrecisionGuide } from './PrecisionGuide'
import { formatPrice } from './labels'
import { useChartGestures, type InteractionMode } from './gestures'
import {
  CHART_LIMITS, createStudyComputer, DARK_THEME, DEFAULT_STUDIES, LIGHT_THEME, periodTimespan, resolveWindow,
  snapshotForWindow, windowAnchor, type ChartTheme, type NativeChartMode, type ViewAnchor
} from './model'
import { useNativeLayers, type NativeLayerProps } from './overlays'
import { ChartPlot, seriesColor } from './plot'

export interface SuperChartProps extends NativeLayerProps {
  /** Ascending or unordered OHLCV history. Timestamps are Unix milliseconds. Replace the array on updates. */
  bars: readonly MarketBar[]
  symbol: string
  period: string
  mode?: NativeChartMode
  indicators?: readonly EngineIndicatorSpec[]
  /** Optional technical catalog entries or consumer-defined indicators. */
  indicatorDefinitions?: readonly IndicatorDefinition[]
  showVolume?: boolean
  showLegend?: boolean
  priceScale?: PriceScaleOptions
  precision?: number
  locale?: string
  timeZone?: string
  symbolTimezone?: string
  timespan?: Timespan
  theme?: Partial<ChartTheme>
  interactionMode?: InteractionMode
  /**
   * Ease what moves: the automatic price range sliding to fit the bars, the zoom buttons and the return to the latest
   * bar. Default true; always off when the system asks for reduced motion. The glide after a flicked drag is separate
   * and always on.
   */
  animation?: boolean
  /** Time constants of those animations: zoomTau, 
avTau and priceTau (see core MotionOptions). */
  motion?: MotionOptions
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
  emptyLabel?: string
  testID?: string
  onInspect?: (bar: MarketBar | null) => void
  onChartPress?: (point: DrawingPoint, frame: EngineFrame) => void
  /** Host-supplied market depth drawn behind the candles using the shared, anchored heatmap projection. */
  depthHeatmap?: NativeDepthHeatmap
  /** A tap in the heatmap returns the selected cell and its neighbours, or null outside the grid. */
  onDepthHeatmapPress?: (cell: DepthHeatmapInspection | null) => void
  /** Draw SVG below the candles. Uses buffered coordinates, including the area just outside the viewport. */
  renderUnderlay?: (frame: EngineFrame) => React.ReactNode
  /** Add SVG content in plot coordinates, clipped to the price pane. */
  renderOverlay?: (frame: EngineFrame) => React.ReactNode
}

export interface SuperChartHandle {
  resetViewport: () => void
  zoom: (factor: number) => void
  finishPath: () => void
  clearInspection: () => void
}

const NativeSurface = React.forwardRef<SuperChartHandle, SuperChartProps>(function NativeSurface (props, ref) {
  const {
    period, symbol, indicators = DEFAULT_STUDIES, indicatorDefinitions, mode = 'candles', showVolume = true,
    showLegend = true, priceScale, onInspect, onChartPress, depthHeatmap, onDepthHeatmapPress, renderUnderlay, renderOverlay, locale, timeZone, symbolTimezone,
    interactionMode = 'chart', style, testID, animation = true
  } = props
  const reducedMotion = useReducedMotion()
  const animate = animation && !reducedMotion
  const { zoomTau, navTau, priceTau } = React.useMemo(() => resolveMotion(props.motion), [props.motion?.zoomTau, props.motion?.navTau, props.motion?.priceTau])
  const scheme = useColorScheme()
  const { fontScale } = useWindowDimensions()
  const theme = React.useMemo(() => ({ ...(scheme === 'dark' ? DARK_THEME : LIGHT_THEME), ...props.theme }), [scheme, props.theme])
  // Keep the image being moved stable across feed ticks. Holding these immutable inputs also
  // preserves the time anchor if older history is prepended before inertia finishes.
  type MarketInputs = Pick<SuperChartProps, 'bars' | 'markers' | 'annotations'>
  const committedInputs = React.useRef<MarketInputs>(props)
  React.useLayoutEffect(() => { committedInputs.current = props }, [props])
  const [heldInputs, holdInputs] = React.useState<MarketInputs | null>(null)
  const navigation = React.useCallback((active: boolean) => {
    if (!active) { holdInputs(null); return }
    const { bars, markers, annotations } = committedInputs.current
    holdInputs(previous => previous ?? { bars, markers, annotations })
  }, [])
  const market = heldInputs ?? props
  const { bars } = market
  const [size, setSize] = React.useState({ width: 0, height: 0 })
  const onLayout = React.useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    setSize(previous => previous.width === width && previous.height === height ? previous : { width, height })
  }, [])
  const raw = React.useMemo(() => normalizeBars(bars, 1).bars, [bars])
  const display = React.useMemo(() => mode === 'heikin-ashi' ? toHeikinAshi(raw) : raw, [raw, mode])
  const computeIndicators = React.useMemo(() => createStudyComputer(indicators, showVolume, indicatorDefinitions), [indicators, showVolume, indicatorDefinitions])
  const studies = React.useMemo(() => computeIndicators(raw), [computeIndicators, raw])
  const [anchor, setAnchor] = React.useState<ViewAnchor | null>(null)
  const viewport = React.useMemo(() => resolveWindow(raw, anchor, size.width - 62), [raw, anchor, size.width])
  const snapshot = React.useMemo(() => snapshotForWindow(display, viewport, mode), [display, viewport, mode])
  const requestedPrecision = typeof props.precision === 'number' && Number.isInteger(props.precision)
    ? Math.max(0, Math.min(12, props.precision)) : undefined
  const precision = React.useMemo(() => requestedPrecision ?? derivePrecision(snapshot.bars), [requestedPrecision, snapshot])
  const gutter = Math.min(size.width * 0.4, Math.max(53, 14 + 6.5 * fontScale * formatPrice(snapshot.bars[0]?.close ?? 0, precision, locale).length))
  const [manualRange, setManualRange] = React.useState<readonly [number, number] | null>(null)
  React.useEffect(() => setManualRange(null), [priceScale?.mode, priceScale?.range?.[0], priceScale?.range?.[1]])
  const layout = React.useMemo(() => ({ axisGutter: gutter, priceScale: manualRange ? { ...priceScale, range: manualRange } : priceScale }), [
    gutter, manualRange, priceScale?.mode, priceScale?.reversed, priceScale?.lockBarRatio, priceScale?.range?.[0], priceScale?.range?.[1]
  ])
  const frame = usePriceGlide(() => size.width >= 80 && size.height >= 60 && raw.length
    ? [snapshot, raw, studies, size.width, size.height, layout, undefined, raw]
    : null, [snapshot, raw, studies, size, layout], animate && heldInputs === null, priceTau, manualRange ?? undefined)
  const layerColors = React.useMemo(() => ({
    bull: theme.up, bear: theme.down, accent: theme.accent, neutral: theme.muted, surface: theme.background,
    ...props.layerColors
  }), [theme, props.layerColors])
  // While the price range is still sliding, draw only the plot: each step is a full redraw, and the strip three plot
  // widths wide is only needed once a finger is down (which stops the slide).
  const buffer = React.useMemo(() => frame && interactionMode !== 'none' && frame.moving !== true
    ? bufferedFrame(frame, size.width, size.height, raw, display, studies, layout)
    : { frame, extra: 0, width: size.width }, [frame, size, raw, display, studies, layout, interactionMode])
  const heat = React.useMemo(() => buffer.frame && depthHeatmap
    ? projectDepthHeatmap(buffer.frame, buffer.frame.drawingContext.bars, depthHeatmap.snapshots,
      { maxRows: 84, maxColumns: 180, ...depthHeatmap.options })
    : null, [buffer.frame, depthHeatmap])
  const heatUnderlay = React.useMemo(() => buffer.frame && (heat || renderUnderlay) ? <>
    {heat && <DepthHeatmap frame={heat} palette={depthHeatmap?.palette} />}
    {renderUnderlay?.(buffer.frame)}
  </> : null, [buffer.frame, depthHeatmap?.palette, heat, renderUnderlay])
  const layers = useNativeLayers(buffer.frame, { ...props, markers: market.markers, annotations: market.annotations, layerColors }, frame && buffer.extra ? {
    left: frame.model.geometry.left + buffer.extra, right: frame.model.geometry.right + buffer.extra, offsetX: -buffer.extra
  } : undefined)
  const widePoint = (p: DrawingPoint) => ({ x: p.x + buffer.extra, y: p.y })
  const hits = { ...layers, begin: (p: DrawingPoint) => layers.begin(widePoint(p)), move: (p: DrawingPoint) => layers.move(widePoint(p)),
    tap: (p: DrawingPoint) => layers.tap(widePoint(p)), end: (p: DrawingPoint) => layers.end(widePoint(p)) }
  const [sight, setSight] = React.useState<DrawingPoint | null>(null)
  const aim = (finger: DrawingPoint | null, lifted = false) => {
    if (!finger || !frame) { setSight(null); return null }
    const point = drawingSight(frame, finger, lifted)
    const magnet = props.drawingMagnet !== false && ((props.drawingTool && props.drawingTool !== 'brush' && props.drawingTool !== 'highlighter') || layers.editingHandle())
    const target = (magnet && nearestOHLC(frame, point)) || point
    setSight(target)
    return target
  }
  const [cursor, setCursor] = React.useState<number | null>(null)
  const cursorRef = React.useRef<number | null>(null)
  const inspect = React.useCallback((point: DrawingPoint | null) => {
    const next = point && frame ? (frame.inspectBar ?? frame.inspect)(point.x)?.displayBar ?? null : null
    const time = next?.timestamp ?? null
    if (cursorRef.current === time) return
    cursorRef.current = time
    setCursor(time)
    onInspect?.(next)
  }, [frame, onInspect])
  const setViewport = React.useCallback((next: Viewport) => { setAnchor(windowAnchor(raw, next)) }, [raw])
  const glide = useViewportGlide(setViewport)
  // Older history arriving shifts every index; a glide aimed at the old ones stops where it is.
  const firstTime = raw[0]?.timestamp
  React.useEffect(() => glide.stop, [firstTime, glide.stop])
  const changeViewport = React.useCallback((next: Viewport) => { glide.stop(); setViewport(next) }, [glide.stop, setViewport])
  const instantReset = React.useCallback(() => { glide.stop(); setAnchor(null); setManualRange(null); inspect(null) }, [glide.stop, inspect])
  const reset = () => {
    if (!animate) { instantReset(); return }
    setManualRange(null); inspect(null)
    glide.start(viewport, resolveWindow(raw, null, size.width - 62), navTau, () => setAnchor(null))
  }
  function zoom (factor: number) {
    inspect(null)
    const target = zoomContinuousViewport(viewport, raw.length, factor, 0.5, CHART_LIMITS)
    if (animate) glide.start(viewport, target, zoomTau, () => setViewport(target)); else changeViewport(target)
  }
  const press = (point: DrawingPoint, visible: EngineFrame) => {
    onChartPress?.(point, visible)
    if (heat && onDepthHeatmapPress) onDepthHeatmapPress(inspectDepthHeatmap(heat, point.x + buffer.extra, point.y))
  }
  const gesture = useChartGestures({ frame, mode: interactionMode, drawing: !!props.drawingTool, layers: hits, inspect, changeViewport, reset, onPress: depthHeatmap || onChartPress ? press : undefined, aim })
  const axisDrag = React.useRef<{ range: readonly [number, number], fraction: number, height: number } | null>(null)
  const motion = useChartMotion({ frame, mode: interactionMode, input: gesture, drawing: !!props.drawingTool, regions: layers.regions,
    extra: buffer.extra, stripWidth: buffer.width, commit: changeViewport, navigation,
    axisStart: y => {
      if (!frame) return
      const g = frame.model.geometry, scale = frame.panes[0].scale
      const fraction = (y - g.top) / g.plotHeight
      axisDrag.current = { range: [scale.min, scale.max], fraction: priceScale?.reversed ? fraction : 1 - fraction, height: g.plotHeight }
    },
    axisMove: dy => {
      const drag = axisDrag.current
      if (drag) setManualRange(dragPriceRange(drag.range, drag.fraction, dy, drag.height, priceScale?.mode))
    },
    axisTap: () => setManualRange(null)
  })
  const previousMode = React.useRef({ mode, interactionMode, tool: props.drawingTool })
  React.useLayoutEffect(() => {
    const previous = previousMode.current
    if (previous.mode !== mode || previous.interactionMode !== interactionMode || previous.tool !== props.drawingTool) {
      motion.stop()
      gesture.cancel()
      previousMode.current = { mode, interactionMode, tool: props.drawingTool }
    }
  }, [mode, interactionMode, props.drawingTool, motion.stop, gesture])
  React.useImperativeHandle(ref, () => ({ resetViewport: () => { motion.stop(); reset() }, zoom: factor => { motion.stop(); zoom(factor) },
    finishPath: layers.finishPath, clearInspection: () => inspect(null) }))
  const inspectCallback = React.useRef(onInspect)
  inspectCallback.current = onInspect
  React.useEffect(() => () => {
    gesture.cancel()
    if (cursorRef.current !== null) inspectCallback.current?.(null)
  }, [gesture])
  const clipPrefix = 'nativeChart' + React.useId().replace(/[^a-z0-9]/gi, '')
  const timespan = props.timespan ?? periodTimespan(period)
  const selected = frame && cursor !== null ? frame.snapshot.bars.find(b => b.timestamp === cursor) : undefined
  const cross = selected && frame ? frame.project(selected.timestamp, selected.close) : null
  const selectedDate = React.useMemo(() => {
    if (!selected || !Number.isFinite(new Date(selected.timestamp).getTime())) return ''
    const daily = ['day', 'week', 'month', 'year'].includes(timespan)
    try {
      return new Intl.DateTimeFormat(locale, {
        month: 'short', day: 'numeric', year: daily ? 'numeric' : undefined, hour: daily ? undefined : '2-digit',
        minute: daily ? undefined : '2-digit', timeZone: (daily ? symbolTimezone : timeZone) ?? 'UTC'
      }).format(selected.timestamp)
    } catch { return new Date(selected.timestamp).toISOString().slice(0, daily ? 10 : 16) }
  }, [selected, timespan, locale, symbolTimezone, timeZone])
  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    motion.stop()
    const action = event.nativeEvent.actionName
    if (action === 'activate') { reset(); return }
    if (action !== 'increment' && action !== 'decrement') return
    const delta = Math.max(1, Math.round(viewportSpan(viewport) / 3)) * (action === 'increment' ? 1 : -1)
    changeViewport(clampContinuousViewport({ i0: viewport.i0 + delta, i1: viewport.i1 + delta }, raw.length, CHART_LIMITS))
  }
  const legend = frame?.legend?.filter(entry => !entry.overlay) ?? []
  const latestBar = display[display.length - 1]
  const accessibilityValue = selected ? selectedDate + ', ' + formatPrice(selected.close, precision, locale) : latestBar && formatPrice(latestBar.close, precision, locale)
  return <GestureHandlerRootView style={[styles.surface, { backgroundColor: theme.background }, style]} onLayout={onLayout} testID={testID}>
    {frame && buffer.frame ? <>
      <View pointerEvents="none" style={[styles.plotWindow, { width: frame.model.geometry.right, height: size.height }]}>
        {/* A hardware layer: moving or scaling the strip reuses its GPU texture instead of drawing and uploading the SVG bitmap again. */}
        <Animated.View renderToHardwareTextureAndroid style={[styles.strip, { left: -buffer.extra, width: buffer.width, height: size.height }, motion.animatedStyle]}>
          <Svg width={buffer.width} height={size.height} accessible={false}>
            <ChartPlot part="plot" frame={buffer.frame} theme={theme} mode={mode} precision={precision} timespan={timespan}
              locale={locale} timeZone={timeZone} symbolTimezone={symbolTimezone} clipPrefix={clipPrefix} underlay={heatUnderlay} />
            <G clipPath={'url(#' + clipPrefix + 'pane0)'}>{layers.nodes}
              {renderOverlay && <G translateX={buffer.extra}>{renderOverlay(frame)}</G>}
            </G>
          </Svg>
          {layers.photos}
        </Animated.View>
      </View>
      <Svg width={size.width} height={size.height} accessible={false} pointerEvents="none">
        <ChartPlot part="axis" frame={frame} theme={theme} mode={mode} precision={precision} timespan={timespan}
          locale={locale} timeZone={timeZone} symbolTimezone={symbolTimezone} clipPrefix={clipPrefix + 'axis'} />
        {selected && cross && <G>
          <Line x1={cross.x} x2={cross.x} y1={frame.model.geometry.top}
            y2={size.height - 28} stroke={theme.muted} strokeDasharray={[3, 3]} />
          <Line x1={frame.model.geometry.left} x2={frame.model.geometry.right} y1={cross.y} y2={cross.y}
            stroke={theme.muted} strokeDasharray={[3, 3]} />
          <Rect x={cross.x - 3} y={cross.y - 3} width={6} height={6} rx={3} fill={theme.accent} />
          <SvgText x={frame.model.geometry.right + 3} y={cross.y - 5} fill={theme.text} fontSize={10 * fontScale}>
            {formatPrice(selected.close, precision, locale)}
          </SvgText>
        </G>}
        {sight && <PrecisionGuide point={sight} frame={frame} theme={theme} precision={precision} locale={locale} fontScale={fontScale} />}
      </Svg>
      {(showLegend || selected) && <View pointerEvents="none" style={[styles.legend, { backgroundColor: theme.background, maxWidth: size.width - gutter - 12 }]}>
        <Text numberOfLines={1} style={[styles.title, { color: theme.text }]}>{selected ? selectedDate : symbol + '  ·  ' + period}</Text>
        {selected
          ? <Text numberOfLines={2} style={[styles.values, { color: theme.text }]}>
            {'O ' + formatPrice(selected.open, precision, locale) + '   H ' + formatPrice(selected.high, precision, locale) + '   L ' + formatPrice(selected.low, precision, locale) + '   C ' + formatPrice(selected.close, precision, locale)}
          </Text>
          : legend.length > 0 && <Text numberOfLines={1} style={[styles.values, { color: theme.muted }]}>
            {legend.slice(0, 3).map((entry, i) => <Text key={entry.id} style={{ color: seriesColor(frame.panes[0], entry.seriesIds[0], theme) }}>
              {(i ? '   ' : '') + entry.label}
            </Text>)}{legend.length > 3 ? '   +' + (legend.length - 3) : ''}
          </Text>}
      </View>}
      <GestureDetector gesture={motion.gesture}><View collapsable={false} style={StyleSheet.absoluteFill} pointerEvents={interactionMode === 'none' ? 'none' : 'box-only'}
        accessible accessibilityRole={interactionMode === 'none' ? 'image' : 'adjustable'}
        accessibilityLabel={props.accessibilityLabel ?? symbol + ', ' + period}
        accessibilityValue={{ text: accessibilityValue }} accessibilityActions={interactionMode === 'none' ? [] : [
          { name: 'increment' }, { name: 'decrement' }, { name: 'activate' }
        ]} onAccessibilityAction={onAccessibilityAction} /></GestureDetector>
      {layers.controls}
    </> : !raw.length && <Text style={{ color: theme.muted }}>{props.emptyLabel ?? 'No chart data'}</Text>}
  </GestureHandlerRootView>
})

/** Changing the instrument or aggregation starts a fresh viewport and dismisses transient interaction state. */
export const SuperChart = React.forwardRef<SuperChartHandle, SuperChartProps>(function SuperChart (props, ref) {
  return <NativeSurface key={JSON.stringify([props.symbol, props.period])} ref={ref} {...props} />
})

const styles = StyleSheet.create({
  surface: { flex: 1, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  plotWindow: { position: 'absolute', top: 0, left: 0, overflow: 'hidden' },
  strip: { position: 'absolute', top: 0 },
  legend: { position: 'absolute', top: 3, left: 8, paddingHorizontal: 3, paddingVertical: 1, borderRadius: 3 },
  title: { fontSize: 11, fontWeight: '600' },
  values: { fontSize: 10, fontVariant: ['tabular-nums'] }
})
