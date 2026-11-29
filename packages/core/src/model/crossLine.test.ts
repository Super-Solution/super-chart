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
