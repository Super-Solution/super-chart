import * as React from 'react'
import { approach, approachShare, buildEngineFrame, viewportSpan, type EngineFrame, type ScaleEnvelopes, type Viewport } from '@supersolutions/super-chart-core'

type FrameArgs = Parameters<typeof buildEngineFrame>

/**
 * The automatic price range eases toward what its bars need, as on the web chart (core `ScaleHold`). Each frame is built
 * from the ranges the last committed frame drew; while one is still sliding, the next animation frame builds again.
 * `animate` false (also while a finger is down or a fling coasts): the range still holds steady across small moves but
 * lands at once; the next slide starts from where it landed.
 */
export function usePriceGlide (build: () => FrameArgs | null, deps: React.DependencyList, animate: boolean, tau: number, manual: readonly [number, number] | undefined): EngineFrame | null {
  const committed = React.useRef<{ held: ScaleEnvelopes, shown: ScaleEnvelopes, time: number }>({ held: new Map(), shown: new Map(), time: 0 })
  const [tick, setTick] = React.useState(0)
  const frame = React.useMemo(() => {
    const args = build()
    if (args === null) return null
    const state = committed.current, now = performance.now()
    // After a rest the first step counts as one 60 Hz frame, as on the web chart.
    const dt = state.time > 0 && now - state.time < 100 ? Math.max(1, now - state.time) : 1000 / 60
    const shown = new Map(state.shown)
    // A range the hand set is where the automatic one starts from once it is let go.
    if (manual !== undefined) shown.set('price', manual)
    args[8] = { held: state.held, ...(animate ? { shown, dt, tau } : {}) }
    return buildEngineFrame(...args)
  }, [...deps, tick, animate, tau, manual?.[0], manual?.[1]])
  React.useLayoutEffect(() => {
    if (frame === null) return
    // Without animation what is drawn is the fitted range itself, so a slide that starts later starts from it.
    committed.current = { held: frame.envelopes, shown: frame.shown ?? frame.envelopes, time: frame.moving === true ? performance.now() : 0 }
    if (frame.moving !== true) return
    const id = requestAnimationFrame(() => setTick(value => value + 1))
    return () => cancelAnimationFrame(id)
  }, [frame])
  return frame
}

/**
 * Zoom buttons and the return to the latest bar glide to their viewport instead of jumping. The span moves on a log
 * scale (a zoom in and out of the same factor feel alike) and the centre with it. Anything else that sets the viewport
 * (a drag, a pinch) stops the glide first.
 */
export function useViewportGlide (apply: (viewport: Viewport) => void) {
  const glide = React.useRef<{ id: number, last: number, current: Viewport } | null>(null)
  const applyRef = React.useRef(apply)
  applyRef.current = apply
  const stop = React.useCallback(() => {
    if (glide.current !== null) cancelAnimationFrame(glide.current.id)
    glide.current = null
  }, [])
  React.useEffect(() => stop, [stop])
  const start = React.useCallback((from: Viewport, target: Viewport, tau: number, land: () => void) => {
    stop()
    const state = { id: 0, last: performance.now(), current: from }
    const step = (time: number) => {
      if (glide.current !== state) return
      const dt = Math.min(100, Math.max(1, time - state.last))
      state.last = time
      const span = viewportSpan(state.current), goal = viewportSpan(target)
      const share = approachShare(dt, tau)
      const nextSpan = span * Math.exp(Math.log(goal / span) * share)
      const centre = approach((state.current.i0 + state.current.i1) / 2, (target.i0 + target.i1) / 2, dt, tau)
      const next = { i0: centre - (nextSpan - 1) / 2, i1: centre + (nextSpan - 1) / 2 }
      if (Math.abs(next.i0 - target.i0) < 0.02 && Math.abs(next.i1 - target.i1) < 0.02) { glide.current = null; land(); return }
      state.current = next
      applyRef.current(next)
      state.id = requestAnimationFrame(step)
    }
    glide.current = state
    state.id = requestAnimationFrame(step)
  }, [stop])
  return { start, stop }
}
