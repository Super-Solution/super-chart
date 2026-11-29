import { describe, expect, it } from 'vitest'
import { projectDrawing, drawingAnchorCount, DRAWING_TYPES, type Drawing } from './drawings'

describe('cross line', () => {
  const drawing = { id: 'c', type: 'cross-line', anchors: [{ timestamp: 1000, price: 50 }] } as unknown as Drawing
  const bounds = { left: 0, top: 0, right: 400, bottom: 200 }
  it('is a one-point drawing in the list of tools', () => {
    expect(DRAWING_TYPES).toContain('cross-line')
    expect(drawingAnchorCount('cross-line')).toBe(1)
  })
  it('draws a full-width horizontal line and a full-height vertical line through its point', () => {
    const geometry = projectDrawing(drawing, () => ({ x: 120, y: 80 }), bounds)
    const lines = (geometry?.primitives ?? []).filter(item => item.kind === 'line')
    expect(lines).toEqual([
      { kind: 'line', from: { x: 0, y: 80 }, to: { x: 400, y: 80 } },
      { kind: 'line', from: { x: 120, y: 0 }, to: { x: 120, y: 200 } }
    ])
  })
})

describe('info line', () => {
  const drawing = { id: 'i', type: 'info-line', anchors: [{ timestamp: 0, price: 100 }, { timestamp: 45 * 60000, price: 112 }] } as unknown as Drawing
  const bounds = { left: 0, top: 0, right: 400, bottom: 200 }
  it('is a two-point drawing', () => {
    expect(DRAWING_TYPES).toContain('info-line')
    expect(drawingAnchorCount('info-line')).toBe(2)
  })
  it('draws the segment and reads out the change, its percentage and the time spanned', () => {
    const geometry = projectDrawing(drawing, (timestamp, price) => ({ x: timestamp / 60000 * 4, y: 200 - price }), bounds)
    const primitives = geometry?.primitives ?? []
    expect(primitives.find(item => item.kind === 'line')).toEqual({ kind: 'line', from: { x: 0, y: 100 }, to: { x: 180, y: 88 } })
    const text = primitives.find(item => item.kind === 'text')
    expect(text).toMatchObject({ kind: 'text', price: 12 })
    expect((text as { text: string }).text).toBe('+12.00% · 45 m · Δ')
  })
})

describe('trend angle and cyclic lines', () => {
  const bounds = { left: 0, top: 0, right: 400, bottom: 200 }
  const at = (type: string): Drawing => ({ id: 'x', type, anchors: [{ timestamp: 0, price: 1 }, { timestamp: 1, price: 2 }] }) as unknown as Drawing
  it('names the angle of the line on screen, up from the horizontal', () => {
    const geometry = projectDrawing(at('trend-angle'), (timestamp, price) => ({ x: 100 + timestamp * 100, y: 100 - (price - 1) * 100 }), bounds)
    const text = geometry?.primitives.find(item => item.kind === 'text') as { text: string } | undefined
    expect(text?.text).toBe('45°')
  })
  it('repeats vertical lines at the distance between the two points, both ways, across the plot', () => {
    const geometry = projectDrawing(at('cyclic-lines'), timestamp => ({ x: 100 + timestamp * 100, y: 50 }), bounds)
    const xs = (geometry?.primitives ?? []).flatMap(item => item.kind === 'line' ? [item.from.x] : [])
    expect(xs).toEqual([0, 100, 200, 300, 400])
  })
  it('draws nothing for points too close together to separate', () => {
    const geometry = projectDrawing(at('cyclic-lines'), timestamp => ({ x: 100 + timestamp, y: 50 }), bounds)
    expect((geometry?.primitives ?? []).filter(item => item.kind === 'line')).toEqual([])
  })
})
