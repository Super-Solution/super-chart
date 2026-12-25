import type { EngineAnnotationHit, EngineAnnotations } from './annotations'

export interface AnnotationFocusOptions {
  /**
   * What a hovered mark lights up: its whole `group` when it has one (the default), or only the mark itself.
   * Everything else dims by the layer's `focusDim`.
   */
  readonly by?: 'group' | 'key'
  /** Called when the mark under the pointer changes, and with null when the pointer leaves it. A chat card can light its row. */
  readonly onHover?: (hit: EngineAnnotationHit | null) => void
  /** Pointer reach to a line or marker, in CSS pixels. Default 6. */
  readonly reach?: number
}

/**
 * Hovering a mark lights it (or its group) and dims the rest, the way a sentence's link does. `host` is the element that
 * contains the chart, as for `attachAnnotationIntents`. It only listens: panning, drawing and the crosshair work as before.
 * It clears only the focus it set, so a link the reader is hovering in a message keeps its own. Returns a function that
 * detaches it.
 */
export function attachAnnotationFocus (host: HTMLElement, annotations: EngineAnnotations, options: AnnotationFocusOptions = {}): () => void {
  const doc = host.ownerDocument, win = doc.defaultView
  if (win === null) return () => {}
  const abort = new win.AbortController()
  const by = options.by ?? 'group', reach = options.reach ?? 6
  let current: EngineAnnotationHit | null = null
  const notify = (hit: EngineAnnotationHit | null): void => {
    try { options.onHover?.(hit) } catch (error) { win.console.warn('Annotation hover listener failed', error) }
  }
  const show = (hit: EngineAnnotationHit | null): void => {
    if (hit?.id === current?.id) return
    const had = current !== null
    current = hit
    if (hit !== null) annotations.setEmphasis(by === 'group' && hit.group !== undefined ? { groups: [hit.group] } : { keys: [hit.key] }, hit.layer)
    else if (had) annotations.setEmphasis(null)
    notify(hit)
  }
  host.addEventListener('pointermove', event => {
    // A drag (pan, drawing) owns the pointer; hovering is only for a free mouse or pen.
    if (event.buttons !== 0 || event.pointerType === 'touch') return
    const rect = host.getBoundingClientRect()
    show(annotations.hitTest(event.clientX - rect.left, event.clientY - rect.top, reach))
  }, { passive: true, signal: abort.signal })
  host.addEventListener('pointerleave', () => { show(null) }, { passive: true, signal: abort.signal })
  return () => { abort.abort(); show(null) }
}
