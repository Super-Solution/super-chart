import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Circle, G, Path } from 'react-native-svg'
import {
  DrawingStore, drawingAnchorCount, drawingUsesText, hitTestDrawingGeometry, isPathDrawing, moveDrawingHandle, projectDrawing,
  type Drawing, type DrawingAnchor, type DrawingPoint, type DrawingType, type EngineFrame
} from '@supersolutions/super-chart-core'
import { DrawingShape, linePath } from './drawingShapes'
import { drawingRegions, nearestOHLC } from './precision'
import { contains } from './overlaysModel'

export interface NativeDrawingProps {
  readonly locale?: string
  readonly precision?: number
  readonly drawingStore?: DrawingStore
  /** Snap a placed anchor or an edited handle within 10 points of a candle OHLC. Defaults to true. */
  readonly drawingMagnet?: boolean
  readonly drawingTool?: DrawingType | null
  /** Provide the user's content for a text or image tool before placement. */
  readonly drawingText?: string
  readonly drawingImage?: string
  /** The core store accepts #rrggbb and #rrggbbaa for retained objects. */
  readonly drawingColor?: string
  readonly onDrawingComplete?: (drawing: Drawing) => void
  readonly onDrawingError?: (error: Error) => void
  readonly onDrawingProgress?: (placed: number, total: number | null) => void
}

interface Drag {
  original: Drawing
  index: number | null
  start: DrawingAnchor
  anchors: readonly DrawingAnchor[]
}
interface Placement {
  points: DrawingAnchor[]
  last: DrawingPoint
  lastTap: number
}

let serial = 0
export function useDrawingInteraction (frame: EngineFrame | null, props: NativeDrawingProps, ink: string, surface: string) {
  const localStore = useMemo(() => new DrawingStore(), [])
  const store = props.drawingStore ?? localStore
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const tool = props.drawingTool
  const placement = useRef<Placement | null>(null), drag = useRef<Drag | null>(null)
  const [, refresh] = useState(0)
  function invalidate () { refresh(n => n + 1) }
  function cancel () {
    const hadDraft = placement.current !== null || drag.current !== null
    placement.current = null
    drag.current = null
    if (hadDraft) {
      invalidate()
      props.onDrawingProgress?.(0, null)
    }
  }
  // A draft belongs to its document and tool. The store identity changes on symbol switches.
  useEffect(() => { cancel() }, [store, tool])
  const geometries = useMemo(() => frame && !snapshot.viewHidden
    ? snapshot.drawings.flatMap(item => projectDrawing(item, frame.project, frame.model.geometry, frame.drawingContext) ?? [])
    : [], [frame, snapshot.drawings, snapshot.viewHidden])
  const regions = useMemo(() => drawingRegions(geometries.find(g => g.id === snapshot.selectedId)), [geometries, snapshot.selectedId])
  const draft = drag.current
  const preview = draft && frame ? projectDrawing({ ...draft.original, anchors: draft.anchors }, frame.project, frame.model.geometry, frame.drawingContext) : null
  function anchorAt (p: DrawingPoint) {
    if (!frame || !contains(frame.model.geometry, p)) return null
    if (props.drawingMagnet !== false && ((tool && tool !== 'brush' && tool !== 'highlighter') || drag.current?.index != null)) {
      const snap = nearestOHLC(frame, p)
      if (snap) return { timestamp: snap.timestamp, price: snap.price }
    }
    return frame.unproject(p.x, p.y)
  }
  function commit (points: readonly DrawingAnchor[]) {
    if (!tool) return
    let added: Drawing
    try {
      added = store.add({
        id: 'rn-' + Date.now().toString(36) + '-' + (++serial).toString(36),
        type: tool, anchors: points,
        ...(drawingUsesText(tool) ? { text: props.drawingText } : {}),
        ...(tool === 'image' ? { image: props.drawingImage } : {}),
        ...(props.drawingColor ? { style: { color: props.drawingColor } } : {})
      })
    } catch (reason) {
      cancel()
      const error = reason instanceof Error ? reason : new Error(String(reason))
      if (props.onDrawingError) props.onDrawingError(error)
      else console.warn('[Super Chart] ' + error.message)
      return
    }
    cancel()
    store.select(added.id)
    props.onDrawingComplete?.(added)
  }
  function finishPath () {
    if (isPathDrawing(tool ?? undefined) && placement.current && placement.current.points.length >= 2) commit(placement.current.points)
  }
  function tap (p: DrawingPoint): boolean {
    const anchor = anchorAt(p)
    if (!anchor || snapshot.viewHidden) return false
    if (!tool) {
      const hit = hitTestDrawingGeometry(geometries, snapshot.selectedId, p, 12)
      store.select(hit?.id ?? null)
      return hit !== null
    }
    if (tool === 'brush' || tool === 'highlighter') return false
    const variable = isPathDrawing(tool), previous = placement.current, now = Date.now()
    if (variable && previous && previous.points.length >= 2 && now - previous.lastTap < 350 && Math.hypot(p.x - previous.last.x, p.y - previous.last.y) < 16) {
      finishPath()
      return true
    }
    const points = [...previous?.points ?? [], anchor]
    placement.current = { points, last: p, lastTap: now }
    const count = drawingAnchorCount(tool)
    if (variable ? points.length >= 256 : points.length === count) commit(points)
    else {
      props.onDrawingProgress?.(points.length, variable ? null : count)
      invalidate()
    }
    return true
  }
  function begin (p: DrawingPoint): boolean {
    const anchor = anchorAt(p)
    if (!anchor || snapshot.viewHidden) return false
    if (tool === 'brush' || tool === 'highlighter') {
      placement.current = { points: [anchor], last: p, lastTap: 0 }
      invalidate()
      return true
    }
    if (tool || !snapshot.selectedId) return false
    const hit = hitTestDrawingGeometry(geometries, snapshot.selectedId, p, 14)
    if (!hit || hit.id !== snapshot.selectedId) return false
    const original = snapshot.drawings.find(d => d.id === hit.id)
    if (!original || original.locked) return false
    drag.current = { original, index: hit.anchorIndex, start: anchor, anchors: original.anchors }
    return true
  }
  function move (p: DrawingPoint) {
    const anchor = anchorAt(p)
    if (!anchor) return
    const edit = drag.current
    if (edit) {
      edit.anchors = edit.index === null
        ? edit.original.anchors.map(a => ({ timestamp: a.timestamp + anchor.timestamp - edit.start.timestamp, price: a.price + anchor.price - edit.start.price }))
        : moveDrawingHandle(edit.original, edit.index, anchor)
      invalidate()
      return
    }
    const stroke = placement.current
    if (stroke && (tool === 'brush' || tool === 'highlighter') && stroke.points.length < 2048 &&
        Math.hypot(stroke.last.x - p.x, stroke.last.y - p.y) >= 2) {
      stroke.points.push(anchor)
      stroke.last = p
      invalidate()
    }
  }
  function end (p: DrawingPoint) {
    move(p)
    const edit = drag.current
    if (edit) {
      // A network restore or an undo during a drag wins over its stale preview.
      if (store.getSnapshot().drawings.find(d => d.id === edit.original.id) === edit.original) {
        store.update(edit.original.id, { anchors: edit.anchors })
      }
      cancel()
    } else if (tool === 'brush' || tool === 'highlighter') {
      const points = placement.current?.points
      if (points && points.length >= 2) commit(points)
      else cancel()
    }
  }
  const points = placement.current?.points.flatMap(a => frame?.project(a.timestamp, a.price) ?? []) ?? []
  const stroke = tool === 'brush' || tool === 'highlighter'
  const placementColor = props.drawingColor ?? ink
  const nodes = <G>
    {geometries.map(g => <DrawingShape key={g.id} geometry={preview?.id === g.id ? preview : g} selected={snapshot.selectedId === g.id} ink={ink} surface={surface} locale={props.locale} precision={props.precision ?? frame?.pricePrecision ?? 2} />)}
    {points.length > 0 && <G>
      {points.length > 1 && <Path d={linePath(points)} fill="none" stroke={placementColor} strokeWidth={tool === 'highlighter' ? 12 : 2} opacity={tool === 'highlighter' ? 0.4 : 1} strokeDasharray={stroke ? undefined : [4, 3]} strokeLinejoin="round" strokeLinecap="round" />}
      {(stroke ? points.slice(-1) : points).map((point, i) => <Circle key={i} cx={point.x} cy={point.y} r={4} fill={surface} stroke={placementColor} strokeWidth={2} />)}
    </G>}
  </G>
  return { nodes, tap, begin, move, end, cancel, finishPath, regions, editingHandle: () => drag.current?.index != null }
}
