import {
  AxisZoomGlide, DEFAULT_PRICE_AXIS, axisCoast, clampSpan, dragAxisRange, normalizeWheelDelta, rawRange, scaleAxisRange, toAxisSpace, wheelKind,
  zoomContinuousViewport, type AxisRange, type EngineFrame, type EngineLayout, type PriceAxisOptions, type PriceScaleMode, type RealtimeView, type Viewport
} from '@supersolutions/super-chart-core'

/** Axis and pane gestures are independent from plot navigation and drawing edits. */
export function attachPaneInteraction (
  element: HTMLElement,
  frame: () => EngineFrame | null,
  layout: () => EngineLayout,
  setLayout: (value: EngineLayout) => void,
  cancelNavigation: () => void,
  view?: RealtimeView,
  scheduler?: { request: (callback: (time: number) => void) => number, cancel: (id: number) => void },
  options: {
    /** Price-axis scaling constants (resolved; see core `resolvePriceAxis`). */
    priceAxis?: Readonly<Required<PriceAxisOptions>>
    /** Whether to animate now (false under reduced motion): the wheel then lands at once and a flicked drag does not coast. */
    animate?: () => boolean
  } = {}
): () => void {
  const axis = options.priceAxis ?? DEFAULT_PRICE_AXIS
  const animate = options.animate ?? (() => true)
  const win = element.ownerDocument.defaultView
  if (win === null) return () => {}
  const frames = scheduler ?? { request: (callback: (time: number) => void) => win.requestAnimationFrame(callback), cancel: (id: number) => win.cancelAnimationFrame(id) }
  const abort = new win.AbortController(), originalCursor = element.style.cursor
  // A pane divider (its index), the price axis (null), the time strip, or the axis of an indicator pane.
  type Area = number | null | 'time' | { axis: number }
  /** An axis drag: the axis-space range at the press, the anchor it scales about, and the recent zoom speed for a coast. */
  interface AxisDrag { index: number, mode: PriceScaleMode | undefined, start: AxisRange, current: AxisRange, anchor: number, reference: number | undefined, logZoom: number, time: number, velocity: number }
  interface Drag {
    pointer: number, x: number, y: number, initial: EngineFrame, width: number, height: number
    area: Area, observed: Readonly<Viewport>, axis: AxisDrag | null, pointerType: string
  }
  let drag: Drag | null = null, pending: { x: number, y: number } | null = null
  let raf: number | null = null, rectFrame: number | null = null, rect: DOMRect | null = null
  const invalidateRect = (): void => { rect = null }
  const bounds = (): DOMRect => {
    if (rect === null) rect = element.getBoundingClientRect()
    if (rectFrame === null) rectFrame = frames.request(() => { rectFrame = null; rect = null })
    return rect
  }
  const point = (event: MouseEvent): { x: number, y: number } => {
    const r = bounds()
    return { x: event.clientX - r.left, y: event.clientY - r.top }
  }
  const area = (value: EngineFrame, x: number, y: number): Area | undefined => {
    for (let i = 1; i < value.panes.length; i++) if (Math.abs(y - value.panes[i].top) <= 5) return i
    const g = value.model.geometry
    const onAxis = g.axisSide === 'right' ? x > g.right && x <= g.width : x >= 0 && x < g.left
    if (onAxis) {
      for (let i = 0; i < value.panes.length; i++) {
        const pane = value.panes[i], pg = pane.frame.model.geometry
        if (y >= pane.top + pg.top && y <= pane.top + pg.bottom) return i === 0 ? null : { axis: i }
      }
    }
    const last = value.panes[value.panes.length - 1]
    if (view !== undefined && last !== undefined && x >= g.left && x <= g.right &&
      y >= last.top + last.frame.model.geometry.bottom && y <= last.top + last.height) return 'time'
    return undefined
  }
  // How far a hand-set range may go from the automatic one (see `PriceAxisOptions.minSpanRatio`): a log scale would
  // otherwise reach millions in a few wheel turns. Measured in axis space when a gesture starts from the automatic range.
  const autoSpan = new Map<string, number>()
  const modeOf = (index: number): PriceScaleMode | undefined => index === 0 ? layout().priceScale?.mode : 'linear'
  const rangeOf = (value: EngineFrame, index: number): readonly [number, number] | undefined =>
    index === 0 ? layout().priceScale?.range : layout().paneScales?.[value.panes[index].id]?.range
  const noteAuto = (value: EngineFrame, index: number): void => {
    const pane = value.panes[index], mode = modeOf(index)
    if (rangeOf(value, index) === undefined && pane.scale.max > pane.scale.min) autoSpan.set(pane.id, toAxisSpace(pane.scale.max, mode) - toAxisSpace(pane.scale.min, mode))
  }
  /** The range a pane draws now, in axis space: the hand-set range when there is one (the frame may lag it by a frame). */
  const axisRangeOf = (value: EngineFrame, index: number): AxisRange | null => {
    const scale = value.panes[index].scale, mode = modeOf(index), manual = rangeOf(value, index)
    const low = toAxisSpace(manual?.[0] ?? scale.min, mode), high = toAxisSpace(manual?.[1] ?? scale.max, mode)
    return Number.isFinite(low) && Number.isFinite(high) && high > low ? { low, high } : null
  }
  /** Where the pane-local height `y` sits on the pane's axis, from 0 (the low edge) to 1 (the high edge); reversed axes included. */
  const fractionAt = (value: EngineFrame, index: number, y: number): number => {
    const pane = value.panes[index], mode = modeOf(index)
    const low = toAxisSpace(pane.scale.min, mode), high = toAxisSpace(pane.scale.max, mode), at = toAxisSpace(pane.scale.value(y), mode)
    return high > low && Number.isFinite(at) ? Math.max(0, Math.min(1, (at - low) / (high - low))) : 0.5
  }
  /** Set (or with `undefined` clear) the manual range of the price pane or of an indicator pane; returns what was written. */
  const setRange = (paneId: string, index: number, range: [number, number] | undefined): readonly [number, number] | undefined => {
    if (index === 0) {
      if (range !== undefined && layout().priceScale?.mode === 'log' && range[0] <= 0) return layout().priceScale?.range
      setLayout({ priceScale: { ...layout().priceScale, range } })
      return range
    }
    const scales: Record<string, { range?: readonly [number, number] }> = { ...layout().paneScales }
    if (range === undefined) delete scales[paneId]; else scales[paneId] = { range }
    setLayout({ paneScales: scales })
    return range
  }
  const sameRange = (a: readonly [number, number] | undefined, b: readonly [number, number] | undefined): boolean =>
    a === b || (a !== undefined && b !== undefined && a[0] === b[0] && a[1] === b[1])
  // A wheel glide or the coast after a flicked axis drag, run one animation frame at a time. `written` is the range it set
  // last: anyone else changing the range (the host, Auto, a symbol change) ends it.
  type AxisMotion = { index: number, paneId: string, mode: PriceScaleMode | undefined, written: readonly [number, number] | undefined, last: number | null } & (
    { kind: 'glide', glide: AxisZoomGlide } |
    { kind: 'coast', base: AxisRange, anchor: number, velocity: number, reference: number | undefined, started: number | null }
  )
  let motion: AxisMotion | null = null, motionFrame: number | null = null
  const stopMotion = (): void => {
    if (motionFrame !== null) frames.cancel(motionFrame)
    motionFrame = null; motion = null
  }
  const motionValid = (m: AxisMotion): boolean => {
    const value = frame()
    return value !== null && value.panes[m.index]?.id === m.paneId && modeOf(m.index) === m.mode && sameRange(rangeOf(value, m.index), m.written)
  }
  const runMotion = (time: number): void => {
    motionFrame = null
    const m = motion
    if (m === null) return
    if (!motionValid(m)) { motion = null; return }
    const dt = m.last === null ? 1000 / 60 : Math.max(0, Math.min(64, time - m.last))
    m.last = time
    let next: AxisRange, done: boolean
    if (m.kind === 'glide') ({ range: next, done } = m.glide.step(dt))
    else {
      if (m.started === null) m.started = time - dt
      const coast = axisCoast(m.velocity, time - m.started, axis.coastTau), span = m.base.high - m.base.low
      next = scaleAxisRange(m.base, m.anchor, clampSpan(span * Math.exp(coast.logZoom), m.reference, axis) / span); done = coast.done
    }
    const raw = rawRange(next, m.mode)
    if (raw !== null) m.written = setRange(m.paneId, m.index, raw)
    if (done || raw === null) motion = null
    else motionFrame = frames.request(runMotion)
  }
  const startMotion = (m: AxisMotion): void => {
    motion = m
    if (motionFrame === null) motionFrame = frames.request(runMotion)
  }
  const stop = (): void => {
    if (raf !== null) frames.cancel(raf)
    raf = null; pending = null
    const previous = drag
    drag = null; element.style.cursor = originalCursor
    // A flicked touch or pen drag on an axis keeps scaling for a moment, fading out (never with a mouse, as on desk charts).
    const ax = previous?.axis
    if (ax != null && previous !== null && previous.pointerType !== 'mouse' && axis.coastTau > 0 && animate() &&
      Math.abs(ax.velocity) > 2e-4 && win.performance.now() - ax.time < 60) {
      const value = frame()
      if (value !== null) {
        startMotion({ kind: 'coast', index: ax.index, paneId: value.panes[ax.index].id, mode: ax.mode, written: rangeOf(value, ax.index), last: null, base: ax.current, anchor: ax.anchor, velocity: ax.velocity, reference: ax.reference, started: null })
      }
    }
    if (previous?.area === 'time') view?.endNavigation()
    if (previous !== null && element.hasPointerCapture(previous.pointer)) element.releasePointerCapture(previous.pointer)
  }
  const applyPending = (): void => {
    const p = pending
    pending = null
    if (p === null || drag === null) return
    const value = frame(), r = bounds(), initial = drag.initial
    if (value === null || r.width !== drag.width || r.height !== drag.height ||
      value.panes.map(pane => pane.id).join('\n') !== initial.panes.map(pane => pane.id).join('\n')) { stop(); return }
    if (drag.area === 'time') {
      if (view === undefined || view.getSnapshot().viewport !== drag.observed || view.getSnapshot().length !== initial.snapshot.length) { stop(); return }
      const g = initial.model.geometry, anchor = Math.max(0, Math.min(1, (drag.x - g.left) / g.plotWidth))
      const factor = Math.exp(Math.max(-4, Math.min(4, (p.x - drag.x) / g.plotWidth * 3)))
      view.setViewport(zoomContinuousViewport(initial.snapshot.viewport, initial.snapshot.length, factor, anchor, view.getLimits()))
      drag.observed = view.getSnapshot().viewport
      return
    }
    if (value.snapshot.viewport !== initial.snapshot.viewport) { stop(); return }
    if (typeof drag.area === 'number') {
      const before = initial.panes[drag.area - 1], after = initial.panes[drag.area]
      const minimum = Math.min(48, drag.height / initial.panes.length)
      const delta = Math.max(minimum - before.height, Math.min(after.height - minimum, p.y - drag.y))
      const weights: Record<string, number> = Object.create(null)
      for (const pane of initial.panes) weights[pane.id] = Math.max(1e-9, pane.height + (pane === before ? delta : pane === after ? -delta : 0))
      setLayout({ paneWeights: weights })
    } else if (drag.axis !== null) {
      // Always from the range at the press, never from the frame drawn since: scaling the already-scaled range again on
      // every move compounded the factor, so a 150 px drag scaled ten times instead of one and a half.
      const ax = drag.axis, g = initial.panes[ax.index].frame.model.geometry
      const next = dragAxisRange(ax.start, ax.anchor, p.y - drag.y, g.plotHeight, ax.reference, axis)
      const raw = rawRange(next, ax.mode)
      if (raw === null) return
      setRange(initial.panes[ax.index].id, ax.index, raw)
      ax.current = next
      const now = win.performance.now(), logZoom = Math.log((next.high - next.low) / (ax.start.high - ax.start.low)), dt = now - ax.time
      if (dt > 0) ax.velocity = dt > 100 ? 0 : 0.6 * ((logZoom - ax.logZoom) / dt) + 0.4 * ax.velocity
      ax.logZoom = logZoom; ax.time = now
    }
  }
  const schedule = (): void => {
    if (raf === null) raf = frames.request(() => { raf = null; applyPending() })
  }
  const consume = (event: Event): void => { event.preventDefault(); event.stopImmediatePropagation() }
  element.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || drag !== null) return
    const value = frame(), p = point(event)
    if (value === null || value.snapshot.length === 0) return
    const hit = area(value, p.x, p.y)
    if (hit === undefined) return
    consume(event); cancelNavigation(); stopMotion()
    let axisDrag: AxisDrag | null = null
    if (hit === null || typeof hit === 'object') {
      const index = hit === null ? 0 : hit.axis, start = axisRangeOf(value, index)
      noteAuto(value, index)
      if (start !== null) {
        const pane = value.panes[index], fraction = axis.dragAnchor === 'center' ? 0.5 : fractionAt(value, index, p.y - pane.top)
        axisDrag = { index, mode: modeOf(index), start, current: start, anchor: start.low + fraction * (start.high - start.low), reference: autoSpan.get(pane.id), logZoom: 0, time: win.performance.now(), velocity: 0 }
      }
    }
    if (hit === 'time') view?.beginNavigation()
    const r = bounds()
    drag = { pointer: event.pointerId, x: p.x, y: p.y, initial: value, width: r.width, height: r.height, area: hit, observed: value.snapshot.viewport, axis: axisDrag, pointerType: event.pointerType }
    element.setPointerCapture(event.pointerId); element.focus({ preventScroll: true })
  }, { signal: abort.signal, passive: false })
  element.addEventListener('pointermove', event => {
    const coalesced = event.getCoalescedEvents?.()
    const latest = coalesced === undefined || coalesced.length === 0 ? event : coalesced[coalesced.length - 1]
    const p = point(latest)
    if (drag === null) {
      const value = frame(), hit = value === null ? undefined : area(value, p.x, p.y)
      element.style.cursor = hit === undefined ? originalCursor : hit === 'time' ? 'ew-resize' : 'ns-resize'
      return
    }
    if (event.pointerId !== drag.pointer) return
    consume(event); pending = p; schedule()
  }, { signal: abort.signal, passive: false })
  element.addEventListener('pointerup', event => {
    if (event.pointerId !== drag?.pointer) return
    consume(event); pending = point(event); applyPending(); stop()
  }, { signal: abort.signal })
  element.addEventListener('pointercancel', stop, { signal: abort.signal })
  element.addEventListener('lostpointercapture', event => { if (event.pointerId === drag?.pointer) stop() }, { signal: abort.signal })
  // The wheel over a price axis scales that pane's range about the price under the pointer and leaves the time range alone.
  // Each event multiplies a target height by exp(gain * pixels); the drawn range glides to it on a log scale (a notch over
  // `wheelTau`, a trackpad's already smooth stream over the shorter `trackpadTau`, at once under reduced motion).
  element.addEventListener('wheel', event => {
    if (drag !== null) return
    const value = frame()
    if (value === null || value.snapshot.length === 0) return
    const p = point(event), hit = area(value, p.x, p.y)
    if (hit !== null && (typeof hit !== 'object')) return
    const index = hit === null ? 0 : hit.axis
    const pixels = normalizeWheelDelta(event.deltaY !== 0 ? event.deltaY : event.deltaX, event.deltaMode, element.clientHeight, axis)
    if (pixels === 0) return
    consume(event); cancelNavigation()
    const pane = value.panes[index], kind = wheelKind(event)
    let m = motion
    if (m === null || m.kind !== 'glide' || m.index !== index || !motionValid(m)) {
      const start = axisRangeOf(value, index)
      if (start === null) return
      noteAuto(value, index)
      stopMotion()
      m = { kind: 'glide', index, paneId: pane.id, mode: modeOf(index), written: rangeOf(value, index), last: null, glide: new AxisZoomGlide(start, autoSpan.get(pane.id), axis) }
    }
    const gain = kind === 'pinch' ? axis.pinchGain : axis.wheelGain
    const tau = !animate() ? 0 : kind === 'notch' ? axis.wheelTau : axis.trackpadTau
    m.glide.push(Math.exp(pixels * gain), fractionAt(value, index, p.y - pane.top), tau)
    if (tau === 0) { motion = m; runMotion(win.performance.now()) } else startMotion(m)
  }, { signal: abort.signal, passive: false })
  element.addEventListener('dblclick', event => {
    const value = frame(), p = point(event)
    if (value === null) return
    const hit = area(value, p.x, p.y)
    if (hit === undefined) return
    consume(event); stop(); stopMotion(); cancelNavigation()
    // Back to automatic; the chart eases from this range to the fitted one (core frame `shown`, `motion.priceTau`).
    if (hit === 'time') view?.resetViewport()
    else if (hit === null) setRange(value.panes[0].id, 0, undefined)
    else if (typeof hit === 'object') setRange(value.panes[hit.axis].id, hit.axis, undefined)
    else setLayout({ paneWeights: undefined })
  }, { signal: abort.signal })
  element.addEventListener('keydown', event => { if (event.key === 'Escape' && drag !== null) { consume(event); stop() } }, { signal: abort.signal })
  element.addEventListener('blur', stop, { signal: abort.signal })
  win.addEventListener('blur', stop, { signal: abort.signal })
  win.addEventListener('resize', invalidateRect, { signal: abort.signal })
  element.ownerDocument.addEventListener('scroll', invalidateRect, { signal: abort.signal, capture: true, passive: true })
  element.ownerDocument.addEventListener('visibilitychange', () => { if (element.ownerDocument.hidden) stop() }, { signal: abort.signal })
  return () => {
    abort.abort(); stop(); stopMotion()
    if (rectFrame !== null) frames.cancel(rectFrame)
    rectFrame = null; rect = null
  }
}
