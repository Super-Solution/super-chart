import { zoomContinuousViewport, type EngineFrame, type EngineLayout, type RealtimeView, type Viewport } from '@supersolutions/super-chart-core'

/** Axis and pane gestures are independent from plot navigation and drawing edits. */
export function attachPaneInteraction (
  element: HTMLElement,
  frame: () => EngineFrame | null,
  layout: () => EngineLayout,
  setLayout: (value: EngineLayout) => void,
  cancelNavigation: () => void,
  view?: RealtimeView,
  scheduler?: { request: (callback: (time: number) => void) => number, cancel: (id: number) => void }
): () => void {
  const win = element.ownerDocument.defaultView
  if (win === null) return () => {}
  const frames = scheduler ?? { request: (callback: (time: number) => void) => win.requestAnimationFrame(callback), cancel: (id: number) => win.cancelAnimationFrame(id) }
  const abort = new win.AbortController(), originalCursor = element.style.cursor
  // A pane divider (its index), the price axis (null), the time strip, or the axis of an indicator pane.
  type Area = number | null | 'time' | { axis: number }
  interface Drag {
    pointer: number, x: number, y: number, initial: EngineFrame, width: number, height: number
    area: Area, observed: Readonly<Viewport>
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
  /** The raw range after scaling a pane's range by `factor` about the pane-local height `y`; null when it cannot be projected. */
  // How far a hand-set range may go from the automatic one: a log scale would otherwise reach millions in a few wheel turns.
  const autoSpan = new Map<string, number>()
  const spanOf = (index: number, low: number, high: number): number => index === 0 && layout().priceScale?.mode === 'log' ? Math.log(high / low) : high - low
  const noteAuto = (value: EngineFrame, index: number): void => {
    const pane = value.panes[index], range = index === 0 ? layout().priceScale?.range : layout().paneScales?.[pane.id]?.range
    if (range === undefined && pane.scale.max > pane.scale.min) autoSpan.set(pane.id, spanOf(index, pane.scale.min, pane.scale.max))
  }
  const scaledRange = (value: EngineFrame, index: number, y: number, factor: number): [number, number] | null => {
    const pane = value.panes[index], g = pane.frame.model.geometry
    const a = pane.scale.value(y + (g.top - y) * factor), b = pane.scale.value(y + (g.bottom - y) * factor)
    if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return null
    const low = Math.min(a, b), high = Math.max(a, b), reference = autoSpan.get(pane.id), span = spanOf(index, low, high)
    if (reference !== undefined && (span > reference * 10 || span < reference / 200)) return null
    return [low, high]
  }
  /** Set (or with `undefined` clear) the manual range of the price pane or of an indicator pane. */
  const setRange = (value: EngineFrame, index: number, range: [number, number] | undefined): void => {
    if (index === 0) {
      if (range !== undefined && layout().priceScale?.mode === 'log' && range[0] <= 0) return
      setLayout({ priceScale: { ...layout().priceScale, range } })
      return
    }
    const id = value.panes[index].id, scales: Record<string, { range?: readonly [number, number] }> = { ...layout().paneScales }
    if (range === undefined) delete scales[id]; else scales[id] = { range }
    setLayout({ paneScales: scales })
  }
  const stop = (): void => {
    if (raf !== null) frames.cancel(raf)
    raf = null; pending = null
    const previous = drag
    drag = null; element.style.cursor = originalCursor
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
    } else {
      const index = drag.area === null ? 0 : (drag.area as { axis: number }).axis, pane = initial.panes[index], g = pane.frame.model.geometry
      const factor = Math.exp(Math.max(-4, Math.min(4, (p.y - drag.y) / g.plotHeight * 2)))
      const range = scaledRange(value, index, drag.y - pane.top, factor)
      if (range !== null) setRange(value, index, range)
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
    consume(event); cancelNavigation()
    if (hit === null) noteAuto(value, 0); else if (typeof hit === 'object') noteAuto(value, hit.axis)
    if (hit === 'time') view?.beginNavigation()
    const r = bounds()
    drag = { pointer: event.pointerId, x: p.x, y: p.y, initial: value, width: r.width, height: r.height, area: hit, observed: value.snapshot.viewport }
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
  // The wheel over a price axis scales that pane's range about the pointer and leaves the time range alone. A burst of events
  // keeps scaling the same starting scale, because the frame is only redrawn on the next animation frame.
  let axisWheel: { index: number, pane: EngineFrame['panes'][number], y: number, factor: number, range: readonly [number, number] } | null = null
  element.addEventListener('wheel', event => {
    if (drag !== null) return
    const value = frame()
    if (value === null || value.snapshot.length === 0) return
    const p = point(event), hit = area(value, p.x, p.y)
    if (hit !== null && (typeof hit !== 'object')) return
    const index = hit === null ? 0 : hit.axis
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1
    const dy = Math.max(-400, Math.min(400, (event.deltaY !== 0 ? event.deltaY : event.deltaX) * unit))
    if (!Number.isFinite(dy) || dy === 0) return
    consume(event); cancelNavigation()
    const pane = value.panes[index], current = index === 0 ? layout().priceScale?.range : layout().paneScales?.[pane.id]?.range
    const continuing = axisWheel !== null && axisWheel.index === index && current !== undefined && current[0] === axisWheel.range[0] && current[1] === axisWheel.range[1] && Math.abs(p.y - pane.top - axisWheel.y) < 40
    if (!continuing) { noteAuto(value, index); axisWheel = { index, pane, y: p.y - pane.top, factor: 1, range: [0, 0] } }
    const w = axisWheel!
    w.factor = Math.max(1 / 64, Math.min(64, w.factor * Math.exp(dy * (event.ctrlKey ? 0.01 : 0.002))))
    const range = scaledRange(value, w.index, w.y, w.factor)
    if (range === null || (index === 0 && layout().priceScale?.mode === 'log' && range[0] <= 0)) return
    w.range = range
    setRange(value, index, range)
  }, { signal: abort.signal, passive: false })
  element.addEventListener('dblclick', event => {
    const value = frame(), p = point(event)
    if (value === null) return
    const hit = area(value, p.x, p.y)
    if (hit === undefined) return
    consume(event); stop(); cancelNavigation()
    if (hit === 'time') view?.resetViewport()
    else if (hit === null) setRange(value, 0, undefined)
    else if (typeof hit === 'object') setRange(value, hit.axis, undefined)
    else setLayout({ paneWeights: undefined })
  }, { signal: abort.signal })
  element.addEventListener('keydown', event => { if (event.key === 'Escape' && drag !== null) { consume(event); stop() } }, { signal: abort.signal })
  element.addEventListener('blur', stop, { signal: abort.signal })
  win.addEventListener('blur', stop, { signal: abort.signal })
  win.addEventListener('resize', invalidateRect, { signal: abort.signal })
  element.ownerDocument.addEventListener('scroll', invalidateRect, { signal: abort.signal, capture: true, passive: true })
  element.ownerDocument.addEventListener('visibilitychange', () => { if (element.ownerDocument.hidden) stop() }, { signal: abort.signal })
  return () => {
    abort.abort(); stop()
    if (rectFrame !== null) frames.cancel(rectFrame)
    rectFrame = null; rect = null
  }
}
