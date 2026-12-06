import * as React from 'react'
import {
  clampContinuousViewport, viewportSpan, zoomContinuousViewport, type DrawingPoint, type EngineFrame, type Viewport
} from '@supersolutions/super-chart-core'
import { CHART_LIMITS } from './model'

export type InteractionMode = 'chart' | 'scroll' | 'none'
type Layers = {
  begin: (point: DrawingPoint) => boolean
  cancel: () => void
  end: (point: DrawingPoint) => void
  finishPath: () => void
  move: (point: DrawingPoint) => void
  tap: (point: DrawingPoint) => boolean
}
interface Options {
  frame: EngineFrame | null
  mode: InteractionMode
  drawing: boolean
  layers: Layers
  inspect: (point: DrawingPoint | null) => void
  changeViewport: (viewport: Viewport) => void
  reset: () => void
  aim?: (point: DrawingPoint | null, lifted?: boolean) => DrawingPoint | null
  onPress?: (point: DrawingPoint, frame: EngineFrame) => void
}
interface Contact {
  kind: 'pending' | 'pan' | 'pinch' | 'aim' | 'inspect' | 'layer' | 'ignore'
  start: DrawingPoint
  view: Viewport
  distance: number
}
type Touch = { locationX: number; locationY: number }
export interface ChartTouchEvent { readonly nativeEvent: Touch & { readonly touches: readonly Touch[]; readonly changedTouches: readonly Touch[] } }
const pointOf = (e: Touch): DrawingPoint => ({ x: e.locationX, y: e.locationY })
const distance = (a: DrawingPoint, b: DrawingPoint) => Math.hypot(a.x - b.x, a.y - b.y)
const midpoint = (a: DrawingPoint, b: DrawingPoint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/** One full-size native hit surface supplies plot-local coordinates for every finger. */
export function useChartGestures (options: Options) {
  const latest = React.useRef(options)
  latest.current = options
  return React.useMemo(() => createChartGestures(() => latest.current), [])
}

/** Gesture state belongs to a single mounted surface. Events always read the latest frame and layer callbacks. */
export function createChartGestures (options: () => Options) {
  let contact: Contact | null = null
  let hold: ReturnType<typeof setTimeout> | null = null
  let lastTap: { time: number; point: DrawingPoint } | null = null
  function clearHold () {
    if (hold !== null) clearTimeout(hold)
    hold = null
  }
  function cancel () {
    clearHold()
    if (contact?.kind === 'layer') options().layers.cancel()
    options().aim?.(null)
    contact = null
  }
  function pinch (a: DrawingPoint, b: DrawingPoint, view?: Viewport) {
    const { frame, layers, inspect } = options()
    if (!frame) return
    clearHold()
    options().aim?.(null)
    if (contact?.kind === 'layer') layers.cancel()
    const start = midpoint(a, b)
    inspect(null)
    contact = { kind: 'pinch', start, distance: Math.max(2, distance(a, b)), view: view ?? frame.snapshot.viewport }
  }
  function start (e: ChartTouchEvent) {
    const { frame, layers, mode, drawing } = options()
    if (!frame || mode === 'none') return
    const { touches } = e.nativeEvent
    if (touches.length > 1) {
      if (contact?.kind !== 'pinch') pinch(pointOf(touches[0]), pointOf(touches[1]))
      return
    }
    if (contact) return
    const point = pointOf(touches[0] ?? e.nativeEvent)
    const capturing = layers.begin(point)
    contact = { kind: capturing ? 'layer' : 'pending', start: point, view: frame.snapshot.viewport, distance: 0 }
    clearHold()
    if (drawing || capturing) options().aim?.(point, false)
    if (!capturing) hold = setTimeout(() => {
      if (contact?.kind !== 'pending') return
      if (drawing && options().aim) { contact.kind = 'aim'; options().aim?.(point, true) }
      else { contact.kind = 'inspect'; options().inspect(point) }
    }, 360)
  }
  function move (e: ChartTouchEvent) {
    const { frame, mode, layers, inspect, changeViewport } = options()
    if (!frame || mode === 'none') return
    const { touches } = e.nativeEvent
    if (!touches.length) return
    const first = pointOf(touches[0])
    if (!contact) start(e)
    if (touches.length >= 2 && contact?.kind !== 'pinch') pinch(first, pointOf(touches[1]))
    const session = contact
    if (!session || session.kind === 'ignore') return
    const { geometry } = frame.model
    const length = frame.snapshot.length
    if (session.kind === 'pinch') {
      if (touches.length < 2) return
      const second = pointOf(touches[1]), mid = midpoint(first, second)
      const zoomed = zoomContinuousViewport(session.view, length, distance(first, second) / session.distance,
        (session.start.x - geometry.left) / geometry.plotWidth, CHART_LIMITS)
      const delta = (session.start.x - mid.x) * (viewportSpan(zoomed) - 1) / geometry.plotWidth
      changeViewport(clampContinuousViewport({ i0: zoomed.i0 + delta, i1: zoomed.i1 + delta }, length, CHART_LIMITS))
      return
    }
    if (session.kind === 'layer') { layers.move(options().aim?.(first, false) ?? first); return }
    if (session.kind === 'aim') { options().aim?.(first, true); return }
    if (session.kind === 'inspect') { inspect(first); return }
    if (session.kind === 'pending') {
      const dx = Math.abs(first.x - session.start.x), dy = Math.abs(first.y - session.start.y)
      if (Math.max(dx, dy) < 5) return
      clearHold()
      if (options().drawing && options().aim) { session.kind = 'aim'; options().aim?.(first, true); return }
      if (mode === 'scroll' && dy > dx) { session.kind = 'ignore'; return }
      session.kind = 'pan'
      inspect(null)
    }
    const delta = (session.start.x - first.x) * (viewportSpan(session.view) - 1) / geometry.plotWidth
    changeViewport(clampContinuousViewport({ i0: session.view.i0 + delta, i1: session.view.i1 + delta }, length, CHART_LIMITS))
  }
  function end (e: ChartTouchEvent) {
    const { frame, layers, inspect, onPress, reset, drawing } = options()
    const session = contact
    if (!session || !frame) { cancel(); return }
    clearHold()
    if (e.nativeEvent.touches.length) {
      if (session.kind === 'pinch') session.kind = 'ignore'
      return
    }
    contact = null
    const point = pointOf(e.nativeEvent.changedTouches[0] ?? e.nativeEvent)
    if (session.kind === 'layer') { layers.end(options().aim?.(point, false) ?? point); options().aim?.(null); return }
    if (session.kind === 'aim') { layers.tap(options().aim?.(point, true) ?? point); options().aim?.(null); return }
    if (drawing) options().aim?.(null)
    if (session.kind !== 'pending' || distance(point, session.start) > 10) return
    const previous = lastTap
    if (!drawing && previous && Date.now() - previous.time < 280 && distance(previous.point, point) < 20) {
      lastTap = null
      reset()
      return
    }
    if (layers.tap(point)) { lastTap = null; return }
    lastTap = { time: Date.now(), point }
    inspect(null)
    onPress?.(point, frame)
  }
  function wantsDrag (e: ChartTouchEvent) {
    if (options().mode === 'none' || !options().frame) return false
    if (options().mode === 'chart' || e.nativeEvent.touches.length > 1) return true
    if (!contact || contact.kind === 'ignore') return false
    if (contact.kind === 'inspect' || contact.kind === 'layer') return true
    const p = pointOf(e.nativeEvent), origin = contact.start
    return Math.abs(p.x - origin.x) > Math.max(5, Math.abs(p.y - origin.y))
  }
  return {
    cancel,
    pinchAt: pinch,
    captured: () => contact?.kind === 'layer',
    nativePan: () => { cancel(); options().inspect(null) },
    handlers: {
      onStartShouldSetResponder: (e: ChartTouchEvent) => options().frame !== null &&
        (options().mode === 'chart' || (options().mode === 'scroll' && (options().drawing || e.nativeEvent.touches.length > 1))),
      onMoveShouldSetResponder: wantsDrag,
      onResponderTerminationRequest: () => options().mode === 'scroll' &&
        (!contact || contact.kind === 'pending' || contact.kind === 'ignore'),
      onResponderTerminate: cancel, onTouchCancel: cancel,
      onTouchStart: start, onTouchMove: move, onTouchEnd: end
    }
  }
}
