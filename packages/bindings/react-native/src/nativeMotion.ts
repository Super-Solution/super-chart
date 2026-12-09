import * as React from 'react'
import { GestureStateManager, useManualGesture } from 'react-native-gesture-handler'
import { cancelAnimation, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDecay } from 'react-native-reanimated'
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets'
import { clampContinuousViewport, type DrawingPoint, type EngineFrame, type Viewport } from '@supersolutions/super-chart-core'
import { CHART_LIMITS } from './model'
import { mayEditAt, type drawingRegions } from './precision'
import { bufferTranslation, panStartAt } from './camera'
import type { ChartTouchEvent, createChartGestures, InteractionMode } from './gestures'

type Input = ReturnType<typeof createChartGestures>
type Phase = 'idle' | 'pending' | 'pan' | 'fling' | 'special' | 'axis' | 'pinch' | 'ignore'
interface Options {
  frame: EngineFrame | null
  input: Input
  mode: InteractionMode
  drawing: boolean
  regions: ReturnType<typeof drawingRegions>
  extra: number
  /** Width of the drawn strip (the plot plus one plot width each side), for scaling it about a finger midpoint. */
  stripWidth: number
  commit: (viewport: Viewport) => void
  navigation?: (active: boolean) => void
  axisStart: (y: number) => void
  axisMove: (dy: number) => void
  axisTap: () => void
}

function inputEvent (points: DrawingPoint[], changed: DrawingPoint, shift: number): ChartTouchEvent {
  const convert = (p: DrawingPoint) => ({ locationX: p.x + shift, locationY: p.y })
  return { nativeEvent: { ...convert(changed), touches: points.map(convert), changedTouches: [convert(changed)] } }
}

/** Native pointer arbitration and camera. Only editing, inspection, scale changes and buffer refills enter JS. */
export function useChartMotion (options: Options) {
  const latest = React.useRef(options)
  latest.current = options
  const frame = options.frame
  const start = frame?.snapshot.viewport.i0 ?? 0
  const span = frame ? Math.max(1, frame.snapshot.viewport.i1 - start) : 1
  const width = frame?.model.geometry.plotWidth ?? 1
  const right = frame?.model.geometry.right ?? 0, bottom = frame?.model.geometry.bottom ?? 0
  const pitch = width / span
  const maxStart = frame ? clampContinuousViewport({ i0: frame.snapshot.length, i1: frame.snapshot.length + span }, frame.snapshot.length, CHART_LIMITS).i0 : 0
  const { mode, drawing, regions, extra, stripWidth } = options
  const camera = useSharedValue(start), base = useSharedValue(start)
  const phase = useSharedValue<Phase>('idle'), refilling = useSharedValue(false)
  const downX = useSharedValue(0), downY = useSharedValue(0), origin = useSharedValue(start)
  const lastX = useSharedValue(0), sampleTime = useSharedValue(0), velocity = useSharedValue(0)
  const downTime = useSharedValue(0), finger = useSharedValue(0), claimed = useSharedValue(0)
  const moved = useSharedValue(false), lastAxisTap = useSharedValue(-1000)
  // Pinch on the UI thread: the drawn strip is scaled about the finger midpoint every frame, and JS redraws it only
  // now and then (and once on release). landed* is the scale and midpoint the strip on screen was drawn for.
  const pinchStart = useSharedValue(1), pinchScale = useSharedValue(1), pinchMid = useSharedValue(0)
  const landedScale = useSharedValue(1), landedMid = useSharedValue(0), pinchCommitted = useSharedValue(0), pinchBusy = useSharedValue(false)
  const pendingPinch = React.useRef<{ scale: number, mid: number } | null>(null)

  React.useLayoutEffect(() => {
    scheduleOnUI((rendered: number) => {
      'worklet'
      base.value = rendered
      refilling.value = false
      if (phase.value !== 'pan' && phase.value !== 'fling' && phase.value !== 'pending') camera.value = rendered
    }, start)
  }, [start, span, width, base, camera, phase, refilling])
  // A redraw asked for by the pinch has landed: from now on the scale on screen is measured from it.
  React.useLayoutEffect(() => {
    const landed = pendingPinch.current
    if (landed === null) return
    pendingPinch.current = null
    landedScale.value = landed.scale
    landedMid.value = landed.mid
    pinchBusy.value = false
  }, [frame, landedScale, landedMid, pinchBusy])
  const commitStart = React.useCallback((left: number) => {
    const opt = latest.current, view = opt.frame?.snapshot.viewport
    if (view) opt.commit({ i0: left, i1: left + view.i1 - view.i0 })
  }, [])
  const dispatch = React.useCallback((step: 'start' | 'move' | 'end', points: DrawingPoint[], changed: DrawingPoint, left: number, id: number) => {
    const { input, frame } = latest.current
    if (!frame) return
    const view = frame.snapshot.viewport
    const dx = (left - view.i0) * frame.model.geometry.plotWidth / Math.max(1, view.i1 - view.i0)
    const event = inputEvent(points, changed, dx)
    if (step === 'start') {
      if (points.length >= 2) {
        input.pinchAt(points[0], points[1], { i0: left, i1: left + view.i1 - view.i0 }); return
      }
      input.handlers.onTouchStart(event)
      if (latest.current.regions.length && !latest.current.drawing) {
        const capture = input.captured()
        scheduleOnUI((session: number, value: number) => {
          'worklet'
          if (finger.value === session && claimed.value === -1) claimed.value = value
        }, id, capture ? 1 : 0)
      }
    } else if (step === 'move') input.handlers.onTouchMove(event)
    else input.handlers.onTouchEnd(event)
  }, [finger, claimed])
  const nativePan = React.useCallback(() => {
    latest.current.navigation?.(true)
    latest.current.input.nativePan()
  }, [])
  const finishPan = React.useCallback((left: number) => {
    // Commit against the held history first; resume with the newest props in the same RN turn.
    commitStart(left)
    latest.current.navigation?.(false)
  }, [commitStart])
  const cancel = React.useCallback(() => latest.current.input.cancel(), [])
  const pinchDraw = React.useCallback((points: DrawingPoint[], scale: number, mid: number, left: number, id: number, final: boolean) => {
    if (final) latest.current.navigation?.(true)
    pendingPinch.current = { scale, mid }
    dispatch('move', points, points[0], left, id)
    if (final) { dispatch('end', [], points[0], left, id); latest.current.navigation?.(false) }
  }, [dispatch])
  const pinchBegin = React.useCallback(() => { latest.current.navigation?.(true) }, [])
  const axis = React.useCallback((stage: 'start' | 'move' | 'reset', v: number) => {
    if (stage === 'start') latest.current.axisStart(v)
    else if (stage === 'move') latest.current.axisMove(v)
    else latest.current.axisTap()
  }, [])

  useAnimatedReaction(() => ({ left: camera.value, rendered: base.value, phase: phase.value }), state => {
    'worklet'
    if ((state.phase === 'pan' || state.phase === 'fling') && !refilling.value && Math.abs(state.left - state.rendered) > span * 0.55) {
      refilling.value = true
      scheduleOnRN(commitStart, state.left)
    }
  }, [span])
  const animatedStyle = useAnimatedStyle(() => {
    'worklet'
    const pan = bufferTranslation(start, camera.value, pitch, extra)
    const ratio = pinchScale.value / landedScale.value
    if (ratio === 1 && pinchMid.value === landedMid.value) return { transform: [{ translateX: pan }, { scaleX: 1 }] }
    // x' = mid + (x - landedMid) * ratio, written as a translation and a scale about the strip's centre.
    const centre = -extra + stripWidth / 2
    return { transform: [{ translateX: ratio * pan + pinchMid.value - centre - ratio * (landedMid.value - centre) }, { scaleX: ratio }] }
  }, [start, pitch, extra, stripWidth])

  const gesture = useManualGesture({
    enabled: !!frame && mode !== 'none', shouldCancelWhenOutside: false,
    onTouchesDown: e => {
      'worklet'
      const p = e.changedTouches[0]
      if (!p) return
      if (e.allTouches.length > 1) {
        if (phase.value === 'pan' || phase.value === 'fling') {
          cancelAnimation(camera)
          scheduleOnRN(finishPan, camera.value)
        }
        phase.value = 'pinch'
        const a = e.allTouches[0], b = e.allTouches[1]
        const mid = (a.x + b.x) / 2
        pinchStart.value = Math.max(2, Math.hypot(a.x - b.x, a.y - b.y))
        pinchScale.value = 1; landedScale.value = 1; pinchMid.value = mid; landedMid.value = mid
        pinchCommitted.value = performance.now(); pinchBusy.value = false
        scheduleOnRN(pinchBegin)
        GestureStateManager.activate(e.handlerTag)
        scheduleOnRN(dispatch, 'start', e.allTouches.map(t => ({ x: t.x, y: t.y })), { x: p.x, y: p.y }, camera.value, finger.value)
        return
      }
      if (phase.value === 'fling') {
        cancelAnimation(camera)
        scheduleOnRN(finishPan, camera.value)
      }
      finger.value++
      downX.value = lastX.value = p.x
      downY.value = p.y
      origin.value = camera.value
      downTime.value = sampleTime.value = performance.now()
      velocity.value = 0
      moved.value = false
      claimed.value = drawing ? 1 : mayEditAt(regions, p.x + extra + (camera.value - start) * pitch, p.y) ? -1 : 0
      if (p.x >= right && p.y <= bottom) {
        phase.value = 'axis'
        scheduleOnRN(axis, 'start', p.y)
      } else {
        phase.value = 'pending'
        scheduleOnRN(dispatch, 'start', [{ x: p.x, y: p.y }], { x: p.x, y: p.y }, origin.value, finger.value)
      }
    },
    onTouchesMove: e => {
      'worklet'
      const p = e.allTouches[0]
      if (!p || phase.value === 'ignore' || phase.value === 'idle') return
      const dx = p.x - downX.value, dy = p.y - downY.value
      if (phase.value === 'pinch') {
        if (e.allTouches.length < 2) return
        const a = e.allTouches[0], b = e.allTouches[1]
        const bars = span + 1
        const scale = Math.max(bars / CHART_LIMITS.maxBars, Math.min(bars / CHART_LIMITS.minBars, Math.hypot(a.x - b.x, a.y - b.y) / pinchStart.value))
        pinchScale.value = scale
        pinchMid.value = (a.x + b.x) / 2
        // Redraw at most every 120 ms, and only once the picture has been stretched or squeezed noticeably.
        const now = performance.now()
        if (!pinchBusy.value && now - pinchCommitted.value > 120 && Math.abs(Math.log(scale / landedScale.value)) > 0.12) {
          pinchBusy.value = true
          pinchCommitted.value = now
          scheduleOnRN(pinchDraw, e.allTouches.map(t => ({ x: t.x, y: t.y })), scale, pinchMid.value, base.value, finger.value, false)
        }
        return
      }
      const now = performance.now()
      if (phase.value === 'axis') {
        if (Math.abs(dy) < 4 && !moved.value) return
        moved.value = true
        GestureStateManager.activate(e.handlerTag)
        if (now - sampleTime.value >= 32) { sampleTime.value = now; scheduleOnRN(axis, 'move', dy) }
        return
      }
      if (phase.value === 'pending') {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 5) return
        if (claimed.value < 0) {
          if (now - downTime.value < 80) return
          claimed.value = 0
        }
        if (claimed.value || now - downTime.value >= 360) phase.value = 'special'
        else if (mode === 'scroll' && Math.abs(dy) > Math.abs(dx)) {
          phase.value = 'ignore'
          scheduleOnRN(cancel)
          GestureStateManager.fail(e.handlerTag)
          return
        } else {
          phase.value = 'pan'
          scheduleOnRN(nativePan)
        }
        GestureStateManager.activate(e.handlerTag)
      }
      if (phase.value === 'special') {
        scheduleOnRN(dispatch, 'move', [{ x: p.x, y: p.y }], { x: p.x, y: p.y }, origin.value, finger.value)
      } else if (phase.value === 'pan') {
        const interval = Math.max(1, now - sampleTime.value)
        const speed = (p.x - lastX.value) * 1000 / interval
        velocity.value = moved.value ? 0.35 * velocity.value + 0.65 * speed : speed
        sampleTime.value = now
        lastX.value = p.x
        moved.value = true
        camera.value = panStartAt(origin.value, dx, pitch, maxStart)
      }
    },
    onTouchesUp: e => {
      'worklet'
      const p = e.changedTouches[0]
      if (!p) return
      const remaining = e.allTouches.filter(t => !e.changedTouches.some(c => c.id === t.id))
      const previous = phase.value
      if (previous === 'pinch') {
        // One redraw for where the fingers ended; the rest of the touch (a finger still down) is ignored.
        const all = e.allTouches.length >= 2 ? e.allTouches : [p, ...remaining]
        const points = all.slice(0, 2).map(t => ({ x: t.x, y: t.y }))
        if (points.length < 2) points.push({ x: p.x, y: p.y })
        pinchBusy.value = true
        scheduleOnRN(pinchDraw, points, pinchScale.value, pinchMid.value, base.value, finger.value, true)
        if (remaining.length) { phase.value = 'ignore'; return }
      } else if (previous === 'axis') {
        if (moved.value) scheduleOnRN(axis, 'move', p.y - downY.value)
        else {
          const now = performance.now()
          if (now - lastAxisTap.value < 320) { scheduleOnRN(axis, 'reset', 0); lastAxisTap.value = -1000 }
          else lastAxisTap.value = now
        }
      } else if (previous === 'pan') {
        const v = performance.now() - sampleTime.value < 90 ? velocity.value : 0
        if (Math.abs(v) > 100 && maxStart > 0) {
          phase.value = 'fling'
          camera.value = withDecay({ velocity: -v, velocityFactor: 1 / pitch, deceleration: 0.995, clamp: [0, maxStart] }, finished => {
            'worklet'
            if (finished) { phase.value = 'idle'; scheduleOnRN(finishPan, camera.value) }
          })
        } else scheduleOnRN(finishPan, camera.value)
      } else if (previous === 'pending' || previous === 'special') {
        scheduleOnRN(dispatch, 'end', [], { x: p.x, y: p.y }, origin.value, finger.value)
      }
      if (phase.value !== 'fling') phase.value = 'idle'
      if (previous !== 'ignore') { GestureStateManager.activate(e.handlerTag); GestureStateManager.deactivate(e.handlerTag) }
    },
    onTouchesCancel: () => {
      'worklet'
      if (phase.value === 'pan' || phase.value === 'fling') { cancelAnimation(camera); scheduleOnRN(finishPan, camera.value) }
      phase.value = 'idle'
      scheduleOnRN(cancel)
    },
    onFinalize: e => {
      'worklet'
      if (!e.canceled || phase.value === 'idle') return
      if (phase.value === 'pan' || phase.value === 'fling') { cancelAnimation(camera); scheduleOnRN(finishPan, camera.value) }
      phase.value = 'idle'
      scheduleOnRN(cancel)
    }
  })
  React.useEffect(() => () => { cancelAnimation(camera); cancel() }, [camera, cancel])
  const stop = React.useCallback(() => {
    latest.current.navigation?.(false)
    scheduleOnUI(() => {
      'worklet'
      cancelAnimation(camera)
      phase.value = 'idle'
      camera.value = base.value
    })
  }, [camera, phase, base])
  return { gesture, animatedStyle, stop }
}
