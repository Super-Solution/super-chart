import { nearestBarIndex, type DrawingBounds, type EngineFrame } from '@supersolutions/super-chart-core'
import { contains, type NativeChartMarker, type MarkerCluster } from './overlaysModel'

/** Bind the grid to candle indices. Panning selects already indexed buckets. */
export function markerBucketSpan (frame: EngineFrame): number {
  const { i0, i1 } = frame.snapshot.viewport
  return Math.max(1, Math.ceil(48 * (i1 - i0) / Math.max(1, frame.model.geometry.plotWidth) - 1e-8))
}

interface MarkerBucket {
  members: NativeChartMarker[]
  representative: NativeChartMarker
}

export function indexMarkers (bars: readonly { timestamp: number }[], markers: readonly NativeChartMarker[], span: number): Map<number, MarkerBucket> {
  const buckets = new Map<number, MarkerBucket>()
  if (!bars.length) return buckets
  const last = bars.length - 1
  for (const marker of markers) {
    if (!Number.isFinite(marker.time) || !Number.isFinite(marker.price)) continue
    let index: number
    if (marker.time < bars[0].timestamp || marker.time > bars[last].timestamp) {
      // A source time can lie after the daily candle open. Preserve its real position.
      if (last === 0) continue
      const edge = marker.time < bars[0].timestamp ? 0 : last
      const period = edge === 0 ? bars[1].timestamp - bars[0].timestamp : bars[last].timestamp - bars[last - 1].timestamp
      index = edge + Math.round((marker.time - bars[edge].timestamp) / period)
    } else index = nearestBarIndex(bars, marker.time) ?? 0
    const slot = Math.floor(index / span), bucket = buckets.get(slot)
    if (!bucket) { buckets.set(slot, { members: [marker], representative: marker }); continue }
    bucket.members.push(marker)
    const prev = bucket.representative
    if (Boolean(marker.avatarUri) !== Boolean(prev.avatarUri) ? Boolean(marker.avatarUri)
      : marker.time > prev.time || (marker.time === prev.time && marker.id < prev.id)) bucket.representative = marker
  }
  return buckets
}

export function visibleMarkerClusters (frame: EngineFrame, buckets: ReadonlyMap<number, MarkerBucket>, span: number, bounds: DrawingBounds = frame.model.geometry): MarkerCluster[] {
  const geometry = frame.model.geometry, view = frame.snapshot.viewport
  if (bounds.right - bounds.left < 32 || bounds.bottom - bounds.top < 32) return []
  const result: MarkerCluster[] = []
  const step = geometry.plotWidth / Math.max(1, view.i1 - view.i0)
  const leftIndex = view.i0 + (bounds.left - geometry.left) / step
  const rightIndex = view.i0 + (bounds.right - geometry.left) / step
  const first = Math.floor((leftIndex - 0.5) / span), last = Math.floor((rightIndex + 0.5) / span)
  for (let slot = first; slot <= last; slot++) {
    const bucket = buckets.get(slot)
    if (!bucket) continue
    const { representative, members } = bucket
    const anchor = frame.project(representative.time, representative.price)
    if (!anchor) continue
    // A partly clipped bucket keeps its portrait and complete membership until it leaves the pane.
    if (!contains(bounds, anchor) && !members.some(m => {
      const p = frame.project(m.time, m.price)
      return p !== null && contains(bounds, p)
    })) continue
    const center = geometry.left + (slot * span + (span - 1) / 2 - view.i0) * step
    const x = Math.min(bounds.right - 14, Math.max(bounds.left + 14, center))
    const preferredY = anchor.y < bounds.top + 48 ? anchor.y + 25 : anchor.y - 24
    const y = Math.min(bounds.bottom - 16, Math.max(bounds.top + 20, preferredY))
    result.push({ slot, x, y, anchor, representative, members })
  }
  return result
}
