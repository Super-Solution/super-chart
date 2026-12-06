import { describe, expect, it, vi } from 'vitest'
import { buildEngineFrame, type MarketBar } from '@supersolutions/super-chart-core'
import { snapshotForWindow } from './model'
import { indexMarkers, markerBucketSpan, visibleMarkerClusters } from './markerBuckets'
import { annotationPosition, hitsAnnotation, layoutAnnotationLabels, projectAnnotation, type NativeChartMarker, type ProjectedAnnotation } from './overlaysModel'
import { formatPrice, formatScaleLabel } from './labels'
import { AvatarCache } from './avatars'
import { bufferedFrame } from './camera'

const candles: MarketBar[] = Array.from({ length: 400 }, (_, i) => ({
  timestamp: Date.UTC(2025, 0, i + 1), open: 995, high: 1020, low: 980, close: 1000
}))
function frameAt (start: number) {
  const snapshot = snapshotForWindow(candles, { i0: start, i1: start + 99 }, 'candles')
  return buildEngineFrame(snapshot, candles, [], 400, 540)
}
const colors = { accent: 'purple', bull: 'red', bear: 'green', neutral: 'gray' }

describe('native chart overlays', () => {
  it('pans 1,069 calls one bar at a time without replacing a shared bucket’s portrait or members', () => {
    const calls: NativeChartMarker[] = Array.from({ length: 1069 }, (_, i) => ({
      id: String(i), time: candles[40 + i % 200].timestamp, price: 999 + i % 6,
      label: 'Analyst ' + i, avatarUri: i % 3 ? 'https://example.test/' + i : undefined
    }))
    let frame = frameAt(65)
    const span = markerBucketSpan(frame)
    const buckets = indexMarkers(candles, calls, span)
    let previous = visibleMarkerClusters(frame, buckets, span)
    const expected = new Map(previous.map(c => [c.slot, c.representative.id]))
    const reversed = visibleMarkerClusters(frame, indexMarkers(candles, calls.slice().reverse(), span), span)
    for (const c of reversed) expect(c.representative.id).toBe(expected.get(c.slot))
    let comparisons = 0
    for (let i = 1; i <= 45; i++) {
      frame = frameAt(65 + i)
      expect(markerBucketSpan(frame)).toBe(span)
      const next = visibleMarkerClusters(frame, buckets, span)
      for (const c of next) {
        const old = previous.find(item => item.slot === c.slot)
        if (!old) continue
        expect(c.representative).toBe(old.representative)
        expect(c.members).toBe(old.members)
        comparisons++
      }
      previous = next
    }
    expect(comparisons).toBeGreaterThan(200)
  })

  it('keeps equal-time portraits deterministic and does not pile historical calls onto an edge', () => {
    const frame = frameAt(0), span = markerBucketSpan(frame), time = candles[4].timestamp
    const calls = ['z', 'b', 'a'].map((id, i) => ({ id, time, price: 1000, label: id, avatarUri: i ? id : undefined }))
    const distant = { id: 'old', label: 'old', time: time - 365 * 86400000, price: 1000 }
    const clusters = visibleMarkerClusters(frame, indexMarkers(candles, [distant, ...calls], span), span)
    expect(clusters.map(c => c.representative.id)).toEqual(['a'])
    expect(clusters[0].members.map(m => m.id)).toEqual(['z', 'b', 'a'])
  })

  it('keeps a partially visible bucket reachable in a three-width scene across missing trading days', () => {
    const trading = candles.filter((_, i) => i % 7 < 5)
    const base = { i0: 70.5, i1: 169.5 }
    const screen = buildEngineFrame(snapshotForWindow(trading, base, 'candles'), trading, [], 400, 540)
    const wide = bufferedFrame(screen, 400, 540, trading, trading, [], {})
    const g = screen.model.geometry
    const clip = { left: g.left + wide.extra, right: g.right + wide.extra, top: g.top, bottom: g.bottom }
    const calls = trading.flatMap((bar, i) => [
      { id: 'o' + i, time: bar.timestamp, price: 1000, label: 'A' },
      { id: 'c' + i, time: bar.timestamp + 43200000, price: 1010, label: 'B' }
    ])
    const span = markerBucketSpan(screen)
    expect(markerBucketSpan(wide.frame)).toBe(span)
    const indexed = indexMarkers(trading, calls, span)
    const screenClusters = visibleMarkerClusters(screen, indexed, span)
    const clipped = visibleMarkerClusters(wide.frame, indexed, span, clip)
    expect(clipped.map(c => c.representative.id)).toEqual(screenClusters.map(c => c.representative.id))
    for (let i = 0; i < clipped.length; i++) expect(clipped[i].x - wide.extra).toBeCloseTo(screenClusters[i].x)
  })

  it('coalesces portrait fetches and allows another attempt after a native cache miss', async () => {
    const cache = new AvatarCache(2)
    const load = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    let time = 100
    const warm = () => cache.warm('https://example.test/portrait', load, () => time)
    warm(); warm()
    expect(load).toHaveBeenCalledTimes(1)
    await Promise.resolve()
    warm()
    expect(load).toHaveBeenCalledTimes(1)
    time += 30_001
    warm()
    await Promise.resolve()
    time += 30_001
    warm()
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('discloses each suppressed annotation once while keeping the price geometry selectable', () => {
    const frame = frameAt(45), bounds = frame.model.geometry
    const entries = Array.from({ length: 7 }, (_, i) => projectAnnotation(frame, {
      kind: 'level', key: String(i), anchors: [{ time: candles[50].timestamp, price: 1000 }], text: '支撐 ' + i
    }, colors)!)
    const { visible, hidden } = layoutAnnotationLabels(entries, bounds)
    expect(hidden.map(a => a.key)).toEqual(['1', '2', '3', '4', '5', '6'])
    expect(visible.flatMap(a => a.figures.filter(f => f.type === 'text'))).toHaveLength(1)
    const point = frame.project(candles[50].timestamp, 1000)!
    for (const entry of visible) {
      expect(hitsAnnotation(entry, point)).toBe(true)
      expect(annotationPosition(entry, bounds)).not.toBeNull()
    }
  })

  it('counts completely covered geometry even when the source supplies no caption', () => {
    const frame = frameAt(45), bounds = frame.model.geometry
    const marks = [undefined, 'Breakout', undefined].map((text, i) => projectAnnotation(frame, {
      kind: 'marker', key: String(i), text, anchors: [{ time: candles[65].timestamp, price: 1000 }]
    }, colors)!)
    expect(layoutAnnotationLabels(marks, bounds).hidden.map(a => a.key)).toEqual(['0', '2'])
  })

  it('reflows larger text and excludes fully offscreen captions from the overlap count', () => {
    const labels = (x: number, key: string): ProjectedAnnotation => ({
      spec: { kind: 'callout', key, anchors: [] }, color: 'purple', figures: [{ type: 'text', x, y: 40, text: 'ABCD' }]
    })
    const entries = [labels(10, '1'), labels(44, '2'), labels(500, '3')]
    const bounds = { left: 0, right: 180, top: 0, bottom: 100 }
    expect(layoutAnnotationLabels(entries, bounds, 1).hidden).toEqual([])
    expect(layoutAnnotationLabels(entries, bounds, 2).hidden.map(a => a.key)).toEqual(['2'])
  })

  it('localizes grouped axis prices, selected OHLC values and scaled percentages without losing cents', () => {
    expect(formatPrice(1234567.89, 2, 'en-US')).toBe('1,234,567.89')
    expect(formatPrice(-1234567.89, 2, 'de-DE')).toBe('-1.234.567,89')
    expect(formatPrice(0.0000011, 7, 'en-US')).toBe('0.0000011')
    expect(formatScaleLabel('-1200.50%', 'de-DE')).toBe('-1.200,50%')
  })
})
