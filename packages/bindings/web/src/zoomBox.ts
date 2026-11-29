// SPDX-License-Identifier: GPL-3.0-or-later
import type { EngineFrame, EngineLayout, RealtimeView } from '@supersolutions/super-chart-core'

/** A rectangle smaller than this (pixels, either side) is a click, not a zoom. */
const MIN_BOX = 6

export interface ZoomBox {
  /** The next drag on the plot draws a rectangle and zooms to it; the tool disarms itself after one use. */
  arm: () => void
  disarm: () => void
  readonly armed: boolean
  dispose: () => void
}

/**
 * Zoom to a rectangle ("Zoom In" in a terminal's tool rail): drag a box on the plot and the time range becomes the
 * box's bars and the price range its prices. One use per arming; Escape or a bare click cancels. It sees the pointer
 * before every other gesture (capture phase) while armed and never otherwise.
 */
export function attachZoomBox (
  element: HTMLElement,
  frame: () => EngineFrame | null,
  layout: () => EngineLayout,
  setLayout: (value: EngineLayout) => void,
  cancelNavigation: () => void,
  view: RealtimeView,
  changed: (armed: boolean) => void
): ZoomBox {
  const doc = element.ownerDocument, win = doc.defaultView
  const abort = new (win?.AbortController ?? AbortController)()
  let armed = false
  let drag: { pointer: number, x: number, y: number, box: HTMLElement } | null = null
  const originalCursor = element.style.cursor
  const bounds = (): DOMRect => element.getBoundingClientRect()
  const local = (event: MouseEvent): { x: number, y: number } => { const r = bounds(); return { x: event.clientX - r.left, y: event.clientY - r.top } }
  const finish = (): void => {
    if (drag !== null) {
      drag.box.remove()
      if (element.hasPointerCapture(drag.pointer)) element.releasePointerCapture(drag.pointer)
    }
    drag = null
  }
  const setArmed = (next: boolean): void => {
    if (armed === next) return
    armed = next
    if (!next) finish()
    element.style.cursor = next ? 'zoom-in' : originalCursor
    changed(next)
  }
  const consume = (event: Event): void => { event.preventDefault(); event.stopImmediatePropagation() }
  const draw = (x: number, y: number): void => {
    if (drag === null) return
    const left = Math.min(drag.x, x), top = Math.min(drag.y, y)
    const s = drag.box.style
    s.left = `${left}px`; s.top = `${top}px`; s.width = `${Math.abs(x - drag.x)}px`; s.height = `${Math.abs(y - drag.y)}px`
  }
  const apply = (x: number, y: number): void => {
    const start = drag
    if (start === null) return
    const value = frame()
    if (value === null || value.snapshot.length === 0) return
    const g = value.model.geometry
    const x0 = Math.max(g.left, Math.min(g.right, Math.min(start.x, x))), x1 = Math.max(g.left, Math.min(g.right, Math.max(start.x, x)))
    const y0 = Math.max(g.top, Math.min(g.bottom, Math.min(start.y, y))), y1 = Math.max(g.top, Math.min(g.bottom, Math.max(start.y, y)))
    if (x1 - x0 < MIN_BOX || y1 - y0 < MIN_BOX) return
    const v = value.snapshot.viewport, reach = v.i1 - v.i0
    const limits = view.getLimits()
    let i0 = v.i0 + (x0 - g.left) / g.plotWidth * reach, i1 = v.i0 + (x1 - g.left) / g.plotWidth * reach
    // A box narrower than the closest zoom the chart allows keeps its centre.
    const minimum = Math.max(1, limits.minBars - 1)
    if (i1 - i0 < minimum) { const mid = (i0 + i1) / 2; i0 = mid - minimum / 2; i1 = mid + minimum / 2 }
    cancelNavigation()
    view.beginNavigation()
    try { view.setViewport({ i0, i1 }) } finally { view.endNavigation() }
    const scale = value.panes[0].scale
    const a = scale.value(y0), b = scale.value(y1)
    if (Number.isFinite(a) && Number.isFinite(b) && a !== b && (layout().priceScale?.mode !== 'log' || Math.min(a, b) > 0)) {
      setLayout({ priceScale: { ...layout().priceScale, range: [Math.min(a, b), Math.max(a, b)] } })
    }
  }
  const on = <K extends keyof HTMLElementEventMap>(type: K, listener: (event: HTMLElementEventMap[K]) => void): void => {
    element.addEventListener(type, listener, { signal: abort.signal, capture: true, passive: false })
  }
  on('pointerdown', event => {
    if (!armed) return
    consume(event)
    if (event.button !== 0 || !event.isPrimary || drag !== null) return
    const p = local(event), value = frame()
    if (value === null || value.snapshot.length === 0) return
    const g = value.model.geometry
    // Only the plot of the price pane: a press elsewhere (axis, time strip, a lower pane) keeps the tool armed and does nothing.
    if (p.x < g.left || p.x > g.right || p.y < g.top || p.y > g.bottom) return
    const box = doc.createElement('div')
    box.className = 'sc-zoom-box'
    box.setAttribute('aria-hidden', 'true')
    Object.assign(box.style, { position: 'absolute', pointerEvents: 'none', boxSizing: 'border-box', border: '1px dashed currentColor', background: 'rgba(77, 140, 255, 0.14)', color: 'rgb(77, 140, 255)', zIndex: '5', left: `${p.x}px`, top: `${p.y}px`, width: '0px', height: '0px' })
    element.append(box)
    element.setPointerCapture(event.pointerId); element.focus({ preventScroll: true })
    drag = { pointer: event.pointerId, x: p.x, y: p.y, box }
  })
  on('pointermove', event => {
    if (!armed) return
    if (drag === null || event.pointerId !== drag.pointer) return
    consume(event)
    const p = local(event); draw(p.x, p.y)
  })
  on('pointerup', event => {
    if (!armed || drag === null || event.pointerId !== drag.pointer) return
    consume(event)
    const p = local(event)
    try { apply(p.x, p.y) } finally { setArmed(false) }
  })
  on('pointercancel', () => { if (drag !== null) finish() })
  on('keydown', event => {
    if (armed && event.key === 'Escape') { consume(event); setArmed(false) }
  })
  return {
    arm: () => { setArmed(true) },
    disarm: () => { setArmed(false) },
    get armed () { return armed },
    dispose: () => { abort.abort(); finish(); armed = false; element.style.cursor = originalCursor }
  }
}
