import type { EngineAnnotationHit, EngineAnnotations } from './annotations'

/**
 * What the person asked for by dragging a `draggable` mark. The chart never applies it: the host validates the
 * request (a trading system checks the order, the risk and the venue) and, if it accepts, calls `setAnnotations`
 * with the new anchor. Until then a ghost shows where the drag is, and a refusal simply leaves the mark put.
 */
export interface AnnotationIntentEvent {
  readonly phase: 'start' | 'move' | 'commit' | 'cancel'
  /** The annotation's stable id, and the layer and key the host wrote it under. */
  readonly id: string
  readonly layer: string
  readonly key: string
  /** Which of the spec's anchors is moving; 0 for a level or a marker. */
  readonly anchor: number
  /** The anchor's price when the drag began. */
  readonly from: number
  /** The price the drag is at now; on `commit`, where the person let go. On `cancel` it equals `from`. */
  readonly price: number
  /** The anchor's time when the drag began, and the time the drag is at (milliseconds). A level keeps its time. */
  readonly fromTime: number
  readonly time: number
}

export interface AnnotationIntentOptions {
  /** A press on a draggable mark that never moved: a click on it, which the drag would otherwise swallow. */
  readonly onClick?: (hit: EngineAnnotationHit) => void
}

/** The pointer reach, in CSS pixels, within which a press picks up a mark. Touch gets the wider reach. */
export const ANNOTATION_INTENT_REACH = Object.freeze({ mouse: 6, touch: 12 })
/** How far, in CSS pixels, a press may wander and still be a click. A finger is less steady than a mouse. */
const SLOP = Object.freeze({ mouse: 2, touch: 8 })

/**
 * Lets the person drag `draggable` marks and reports each step as intent.
 * `host` is the element that contains the chart (the workspace's chart host, or the element given to `EngineChart`):
 * the listener runs in its capture phase, so a press on a draggable mark is this drag's before it is a pan or a
 * drawing. Returns a function that detaches everything.
 */
export function attachAnnotationIntents (host: HTMLElement, annotations: EngineAnnotations, onIntent: (event: AnnotationIntentEvent) => void, options: AnnotationIntentOptions = {}): () => void {
  const doc = host.ownerDocument, win = doc.defaultView
  if (win === null) return () => {}
  const abort = new win.AbortController()
  interface Drag { pointerId: number, hit: EngineAnnotationHit, anchor: number, axis: 'price' | 'both', from: number, price: number, fromTime: number, time: number, startX: number, startY: number, slop: number, moved: boolean }
  let drag: Drag | null = null
  const cursorFor = (axis: 'price' | 'both'): string => axis === 'price' ? 'ns-resize' : 'move'
  const consume = (event: Event): void => { event.preventDefault(); event.stopImmediatePropagation() }
  const editable = (target: EventTarget | null): boolean => target instanceof win.Element && target.closest('input,textarea,select,button,a,[contenteditable]:not([contenteditable="false"])') !== null
  const local = (event: PointerEvent): { x: number, y: number } => { const rect = host.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top } }
  const inside = (x: number): boolean => {
    const bounds = annotations.getSnapshot().bounds
    return bounds !== null && x >= bounds.left && x <= bounds.right
  }
  const emit = (phase: AnnotationIntentEvent['phase'], value: Drag, price: number, time: number): void => {
    try { onIntent(Object.freeze({ phase, id: value.hit.id, layer: value.hit.layer, key: value.hit.key, anchor: value.anchor, from: value.from, price, fromTime: value.fromTime, time })) } catch (error) { win.console.warn('Annotation intent listener failed', error) }
  }
  const end = (phase: 'commit' | 'cancel'): void => {
    const value = drag; drag = null
    if (value === null) return
    try { if (host.hasPointerCapture(value.pointerId)) host.releasePointerCapture(value.pointerId) } catch { /* already released */ }
    annotations.setGhost(null)
    host.style.cursor = ''
    // A press that never moved is a click on the mark, not a request.
    const commit = phase === 'commit' && value.moved
    emit(commit ? 'commit' : 'cancel', value, commit ? value.price : value.from, commit ? value.time : value.fromTime)
    if (phase === 'commit' && !value.moved) {
      try { options.onClick?.(value.hit) } catch (error) { win.console.warn('Annotation click listener failed', error) }
    }
  }
  const on = (type: string, listener: (event: PointerEvent) => void): void => { host.addEventListener(type, event => { listener(event as PointerEvent) }, { capture: true, passive: false, signal: abort.signal }) }
  on('pointerdown', event => {
    if (drag !== null || event.button !== 0 || editable(event.target)) return
    const p = local(event)
    if (!inside(p.x)) return
    const touch = event.pointerType === 'touch'
    const found = annotations.hitTestHandle(p.x, p.y, touch ? ANNOTATION_INTENT_REACH.touch : ANNOTATION_INTENT_REACH.mouse)
    if (found === null) return
    consume(event)
    try { host.setPointerCapture(event.pointerId) } catch { return }
    const hit = Object.freeze({ id: found.id, layer: found.layer, key: found.key, ...(found.group !== undefined ? { group: found.group } : {}) })
    drag = { pointerId: event.pointerId, hit, anchor: found.anchor, axis: found.axis, from: found.price, price: found.price, fromTime: found.time, time: found.time, startX: p.x, startY: p.y, slop: touch ? SLOP.touch : SLOP.mouse, moved: false }
    host.style.cursor = cursorFor(found.axis)
    emit('start', drag, found.price, found.time)
  })
  on('pointermove', event => {
    if (drag === null) {
      // Hover: show that the mark can be picked up, without claiming the pointer.
      if (event.buttons === 0 && event.pointerType === 'mouse') {
        const p = local(event), over = inside(p.x) ? annotations.hitTestHandle(p.x, p.y, ANNOTATION_INTENT_REACH.mouse) : null
        host.style.cursor = over === null ? '' : cursorFor(over.axis)
      }
      return
    }
    if (event.pointerId !== drag.pointerId) return
    consume(event)
    const p = local(event), at = annotations.anchorAt(p.x, p.y)
    if (at === null) return
    if ((drag.axis === 'price' ? Math.abs(p.y - drag.startY) : Math.hypot(p.x - drag.startX, p.y - drag.startY)) > drag.slop) drag.moved = true
    if (!drag.moved) return
    drag.price = at.price
    if (drag.axis === 'both') drag.time = at.time
    annotations.setGhost(drag.hit.id, drag.price, { anchor: drag.anchor, time: drag.time })
    emit('move', drag, drag.price, drag.time)
  })
  on('pointerup', event => { if (drag !== null && event.pointerId === drag.pointerId) { consume(event); end('commit') } })
  on('pointercancel', event => { if (drag !== null && event.pointerId === drag.pointerId) end('cancel') })
  on('lostpointercapture', event => { if (drag !== null && event.pointerId === drag.pointerId) end('cancel') })
  host.addEventListener('keydown', event => { if (drag !== null && event.key === 'Escape') { consume(event); end('cancel') } }, { capture: true, signal: abort.signal })
  win.addEventListener('blur', () => { end('cancel') }, { signal: abort.signal })
  return () => { abort.abort(); end('cancel'); host.style.cursor = '' }
}
