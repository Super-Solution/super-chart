import * as React from 'react'
import {
  StyleSheet, Text, useColorScheme, View,
  type AccessibilityActionEvent, type LayoutChangeEvent, type StyleProp, type ViewStyle
} from 'react-native'
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg'
import {
  buildEngineFrame, clampContinuousViewport, derivePrecision, normalizeBars, toHeikinAshi, viewportSpan, zoomContinuousViewport,
  type DrawingPoint, type EngineFrame, type EngineIndicatorSpec, type IndicatorDefinition, type MarketBar,
  type PriceScaleOptions, type Timespan, type Viewport
} from '@supersolutions/super-chart-core'
import { useChartGestures, type InteractionMode } from './gestures'
import {
  CHART_LIMITS, computeStudies, DARK_THEME, DEFAULT_STUDIES, LIGHT_THEME, periodTimespan, resolveWindow,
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
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
  emptyLabel?: string
  testID?: string
  onInspect?: (bar: MarketBar | null) => void
  onChartPress?: (point: DrawingPoint, frame: EngineFrame) => void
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
    bars, period, symbol, indicators = DEFAULT_STUDIES, indicatorDefinitions, mode = 'candles', showVolume = true,
    showLegend = true, priceScale, onInspect, onChartPress, renderOverlay, locale, timeZone, symbolTimezone,
    interactionMode = 'chart', style, testID
  } = props
  const scheme = useColorScheme()
  const theme = React.useMemo(() => ({ ...(scheme === 'dark' ? DARK_THEME : LIGHT_THEME), ...props.theme }), [scheme, props.theme])
  const [size, setSize] = React.useState({ width: 0, height: 0 })
  const onLayout = React.useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    setSize(previous => previous.width === width && previous.height === height ? previous : { width, height })
  }, [])
  const raw = React.useMemo(() => normalizeBars(bars, 1).bars, [bars])
  const display = React.useMemo(() => mode === 'heikin-ashi' ? toHeikinAshi(raw) : raw, [raw, mode])
  const studies = React.useMemo(() => computeStudies(raw, indicators, showVolume, indicatorDefinitions),
    [raw, indicators, showVolume, indicatorDefinitions])
  const [anchor, setAnchor] = React.useState<ViewAnchor | null>(null)
  const viewport = React.useMemo(() => resolveWindow(raw, anchor, size.width - 62), [raw, anchor, size.width])
  const snapshot = React.useMemo(() => snapshotForWindow(display, viewport, mode), [display, viewport, mode])
  const requestedPrecision = typeof props.precision === 'number' && Number.isInteger(props.precision)
    ? Math.max(0, Math.min(12, props.precision)) : undefined
  const precision = React.useMemo(() => requestedPrecision ?? derivePrecision(snapshot.bars), [requestedPrecision, snapshot])
  const gutter = Math.min(size.width * 0.4, Math.max(53, 14 + 6.5 * (snapshot.bars[0]?.close.toFixed(precision).length ?? 6)))
  const layout = React.useMemo(() => ({ axisGutter: gutter, priceScale }), [
    gutter, priceScale?.mode, priceScale?.reversed, priceScale?.lockBarRatio, priceScale?.range?.[0], priceScale?.range?.[1]
  ])
  const frame = React.useMemo(() => size.width >= 80 && size.height >= 60 && raw.length
    ? buildEngineFrame(snapshot, raw, studies, size.width, size.height, layout, undefined, raw)
    : null, [snapshot, raw, studies, size, layout])
  const layerColors = React.useMemo(() => ({
    bull: theme.up, bear: theme.down, accent: theme.accent, neutral: theme.muted, surface: theme.background,
    ...props.layerColors
  }), [theme, props.layerColors])
  const layers = useNativeLayers(frame, { ...props, layerColors })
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
  const reset = React.useCallback(() => { setAnchor(null); inspect(null) }, [inspect])
  const changeViewport = React.useCallback((next: Viewport) => { setAnchor(windowAnchor(raw, next)) }, [raw])
  function zoom (factor: number) { inspect(null); changeViewport(zoomContinuousViewport(viewport, raw.length, factor, 0.5, CHART_LIMITS)) }
  React.useImperativeHandle(ref, () => ({ resetViewport: reset, zoom, finishPath: layers.finishPath, clearInspection: () => inspect(null) }))
  const gesture = useChartGestures({ frame, mode: interactionMode, drawing: !!props.drawingTool, layers, inspect, changeViewport, reset, onPress: onChartPress })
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
    const action = event.nativeEvent.actionName
    if (action === 'activate') { reset(); return }
    if (action !== 'increment' && action !== 'decrement') return
    const delta = Math.max(1, Math.round(viewportSpan(viewport) / 3)) * (action === 'increment' ? 1 : -1)
    changeViewport(clampContinuousViewport({ i0: viewport.i0 + delta, i1: viewport.i1 + delta }, raw.length, CHART_LIMITS))
  }
  const legend = frame?.legend?.filter(entry => !entry.overlay) ?? []
  const latestBar = display[display.length - 1]
  const accessibilityValue = selected ? selectedDate + ', ' + selected.close.toFixed(precision) : latestBar?.close.toFixed(precision)
  return <View style={[styles.surface, { backgroundColor: theme.background }, style]} onLayout={onLayout} testID={testID}>
    {frame ? <>
      <Svg width={size.width} height={size.height} accessible={false} pointerEvents="none">
        <ChartPlot frame={frame} theme={theme} mode={mode} precision={precision} timespan={timespan}
          locale={locale} timeZone={timeZone} symbolTimezone={symbolTimezone} clipPrefix={clipPrefix} />
        <G clipPath={'url(#' + clipPrefix + 'pane0)'}>{layers.nodes}{renderOverlay?.(frame)}</G>
        {selected && cross && <G>
          <Line x1={cross.x} x2={cross.x} y1={frame.model.geometry.top}
            y2={size.height - 28} stroke={theme.muted} strokeDasharray={[3, 3]} />
          <Line x1={frame.model.geometry.left} x2={frame.model.geometry.right} y1={cross.y} y2={cross.y}
            stroke={theme.muted} strokeDasharray={[3, 3]} />
          <Rect x={cross.x - 3} y={cross.y - 3} width={6} height={6} rx={3} fill={theme.accent} />
          <SvgText x={frame.model.geometry.right + 3} y={cross.y - 5} fill={theme.text} fontSize={10}>
            {selected.close.toFixed(precision)}
          </SvgText>
        </G>}
      </Svg>
      {(showLegend || selected) && <View pointerEvents="none" style={[styles.legend, { backgroundColor: theme.background, maxWidth: size.width - gutter - 12 }]}>
        <Text numberOfLines={1} style={[styles.title, { color: theme.text }]}>{selected ? selectedDate : symbol + '  ·  ' + period}</Text>
        {selected
          ? <Text numberOfLines={2} style={[styles.values, { color: theme.text }]}>
            {'O ' + selected.open.toFixed(precision) + '   H ' + selected.high.toFixed(precision) + '   L ' + selected.low.toFixed(precision) + '   C ' + selected.close.toFixed(precision)}
          </Text>
          : legend.length > 0 && <Text numberOfLines={1} style={[styles.values, { color: theme.muted }]}>
            {legend.slice(0, 3).map((entry, i) => <Text key={entry.id} style={{ color: seriesColor(frame.panes[0], entry.seriesIds[0], theme) }}>
              {(i ? '   ' : '') + entry.label}
            </Text>)}{legend.length > 3 ? '   +' + (legend.length - 3) : ''}
          </Text>}
      </View>}
      <View style={StyleSheet.absoluteFill} pointerEvents={interactionMode === 'none' ? 'none' : 'box-only'}
        accessible accessibilityRole={interactionMode === 'none' ? 'image' : 'adjustable'}
        accessibilityLabel={props.accessibilityLabel ?? symbol + ', ' + period}
        accessibilityValue={{ text: accessibilityValue }} accessibilityActions={interactionMode === 'none' ? [] : [
          { name: 'increment' }, { name: 'decrement' }, { name: 'activate' }
        ]} onAccessibilityAction={onAccessibilityAction} {...gesture.handlers} />
    </> : !raw.length && <Text style={{ color: theme.muted }}>{props.emptyLabel ?? 'No chart data'}</Text>}
  </View>
})

/** Changing the instrument or aggregation starts a fresh viewport and dismisses transient interaction state. */
export const SuperChart = React.forwardRef<SuperChartHandle, SuperChartProps>(function SuperChart (props, ref) {
  return <NativeSurface key={JSON.stringify([props.symbol, props.period])} ref={ref} {...props} />
})

const styles = StyleSheet.create({
  surface: { flex: 1, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  legend: { position: 'absolute', top: 3, left: 8, paddingHorizontal: 3, paddingVertical: 1, borderRadius: 3 },
  title: { fontSize: 11, fontWeight: '600' },
  values: { fontSize: 10, fontVariant: ['tabular-nums'] }
})
