import { describe, expect, it } from 'vitest'
import { projectDrawing, drawingAnchorCount, isPathDrawing, DRAWING_TYPES, type Drawing } from './drawings'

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
  it('draws the segment, reads out the change and its percentage at the end, and the time and angle mid-line', () => {
    const geometry = projectDrawing(drawing, (timestamp, price) => ({ x: timestamp / 60000 * 4, y: 200 - price }), bounds)
    const primitives = geometry?.primitives ?? []
    expect(primitives.find(item => item.kind === 'line')).toEqual({ kind: 'line', from: { x: 0, y: 100 }, to: { x: 180, y: 88 } })
    const texts = primitives.flatMap(item => item.kind === 'text' ? [item] : [])
    expect(texts.find(item => item.price === 12)?.text).toBe('+12.00% · Δ')
    expect(texts.find(item => item.price === undefined)?.text).toBe('45 m · 4°')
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

describe('head and shoulders', () => {
  const anchors = [0, 1, 2, 3, 4, 5, 6].map(i => ({ timestamp: i, price: [10, 14, 11, 18, 11, 14, 10][i] }))
  const drawing = { id: 'h', type: 'head-and-shoulders', anchors } as unknown as Drawing
  it('takes seven points', () => {
    expect(DRAWING_TYPES).toContain('head-and-shoulders')
    expect(drawingAnchorCount('head-and-shoulders')).toBe(7)
  })
  it('joins the points, names the shoulders and the head, and runs the neckline on past the second trough', () => {
    const geometry = projectDrawing(drawing, (timestamp, price) => ({ x: timestamp * 50, y: 200 - price * 8 }), { left: 0, top: 0, right: 400, bottom: 200 })
    const primitives = geometry?.primitives ?? []
    const labels = primitives.flatMap(item => item.kind === 'text' ? [item.text] : [])
    expect(labels).toEqual(['(LS)', '(H)', '(RS)'])
    const neckline = primitives.filter(item => item.kind === 'line').find(item => item.from.x === 100 && item.to.x === 400 && item.from.y === item.to.y)
    expect(neckline).toBeDefined()
  })
})

describe('fib channel', () => {
  const drawing = { id: 'f', type: 'fibonacci-channel', anchors: [{ timestamp: 0, price: 1 }, { timestamp: 1, price: 2 }, { timestamp: 2, price: 3 }] } as unknown as Drawing
  it('takes three points', () => { expect(drawingAnchorCount('fibonacci-channel')).toBe(3) })
  it('draws lines parallel to the first two points, level 1 through the third', () => {
    // Trend line from (0,100) to (100,80): slope -0.2. The third anchor at x=200 is at y=40 where the line is at 60, so one level is 20 up.
    const points = [{ x: 0, y: 100 }, { x: 100, y: 80 }, { x: 200, y: 40 }]
    const geometry = projectDrawing(drawing, (timestamp) => points[timestamp], { left: 0, top: 0, right: 400, bottom: 200 })
    const lines = (geometry?.primitives ?? []).filter(item => item.kind === 'line')
    const through = lines.find(item => Math.abs((item.from.y + (200 - item.from.x) * (item.to.y - item.from.y) / (item.to.x - item.from.x)) - 40) < 1e-6)
    expect(through).toBeDefined()
    // Every level keeps the slope of the trend line.
    for (const item of lines) expect((item.to.y - item.from.y) / (item.to.x - item.from.x)).toBeCloseTo(-0.2, 6)
  })
})

describe('cypher and three drives', () => {
  const make = (type: string, count: number): Drawing => ({ id: 'p', type, anchors: Array.from({ length: count }, (_, i) => ({ timestamp: i, price: 10 + (i % 2) * 5 })) }) as unknown as Drawing
  const project = (timestamp: number): { x: number, y: number } => ({ x: timestamp * 40, y: 100 + (timestamp % 2) * 20 })
  const bounds = { left: 0, top: 0, right: 400, bottom: 200 }
  it('take five and seven points', () => {
    expect(drawingAnchorCount('cypher')).toBe(5)
    expect(drawingAnchorCount('three-drives')).toBe(7)
  })
  it('name the drives and corrections', () => {
    const labels = (type: string, count: number): string[] => (projectDrawing(make(type, count), project, bounds)?.primitives ?? []).flatMap(item => item.kind === 'text' ? [item.text] : [])
    expect(labels('three-drives', 7)).toEqual(['(0)', '(1)', '(A)', '(2)', '(B)', '(3)', '(C)'])
    expect(labels('cypher', 5)).toEqual(['(X)', '(A)', '(B)', '(C)', '(D)'])
  })
})

describe('sine line', () => {
  const drawing = { id: 's', type: 'sine-line', anchors: [{ timestamp: 0, price: 1 }, { timestamp: 1, price: 2 }] } as unknown as Drawing
  const bounds = { left: 0, top: 0, right: 400, bottom: 200 }
  it('is a two-point drawing', () => { expect(drawingAnchorCount('sine-line')).toBe(2) })
  it('passes through both points, one at each extreme, and repeats across the plot', () => {
    const geometry = projectDrawing(drawing, timestamp => ({ x: 100 + timestamp * 100, y: timestamp === 0 ? 150 : 50 }), bounds)
    const lines = (geometry?.primitives ?? []).filter(item => item.kind === 'line')
    const yAt = (x: number): number | undefined => { const hit = lines.find(item => item.from.x <= x && item.to.x >= x); return hit === undefined ? undefined : hit.from.y + (hit.to.y - hit.from.y) * (x - hit.from.x) / (hit.to.x - hit.from.x) }
    expect(yAt(100)).toBeCloseTo(150, 0)
    expect(yAt(200)).toBeCloseTo(50, 0)
    expect(yAt(300)).toBeCloseTo(150, 0)
    expect(yAt(0)).toBeCloseTo(50, 0)
  })
  it('draws nothing when the points are too close in time to make a wave', () => {
    const geometry = projectDrawing(drawing, timestamp => ({ x: 100 + timestamp * 2, y: 50 }), bounds)
    expect((geometry?.primitives ?? []).filter(item => item.kind === 'line')).toEqual([])
  })
})

describe('polyline', () => {
  const bounds = { left: 0, top: 0, right: 400, bottom: 200 }
  const anchors = [10, 20, 30, 40].map((x, i) => ({ timestamp: x * 1000, price: 100 + (i % 2) * 10 }))
  const drawing = { id: 'p', type: 'polyline', anchors } as unknown as Drawing
  it('is a path tool of 2 to 256 points', () => {
    expect(DRAWING_TYPES).toContain('polyline')
    expect(isPathDrawing('polyline')).toBe(true)
    expect(isPathDrawing('any-waves')).toBe(true)
    expect(isPathDrawing('trend-line')).toBe(false)
  })
  it('draws one segment between each pair of neighbouring points and no labels', () => {
    const geometry = projectDrawing(drawing, (timestamp, price) => ({ x: timestamp / 100, y: 200 - price }), bounds)
    const primitives = geometry?.primitives ?? []
    expect(primitives.filter(item => item.kind === 'line')).toHaveLength(3)
    expect(primitives.filter(item => item.kind === 'text')).toHaveLength(0)
  })
})

describe('triangle pattern', () => {
  const bounds = { left: 0, top: 0, right: 1000, bottom: 200 }
  const project = (timestamp: number, price: number) => ({ x: timestamp / 100, y: 200 - price })
  const build = (prices: number[]): Drawing => ({ id: 't', type: 'triangle-pattern', anchors: prices.map((price, i) => ({ timestamp: (i + 1) * 10000, price })) }) as unknown as Drawing
  it('has four points', () => {
    expect(DRAWING_TYPES).toContain('triangle-pattern')
    expect(drawingAnchorCount('triangle-pattern')).toBe(4)
  })
  it('converging trend lines run on to their apex, which is shaded with the first two corners', () => {
    // The line through A and C and the line through B and D meet at x = 625, y = 95.75 (screen pixels), ahead of D.
    const primitives = projectDrawing(build([120, 100, 114, 102]), project, bounds)?.primitives ?? []
    const lines = primitives.filter(item => item.kind === 'line')
    expect(lines).toHaveLength(6)
    const [side, fromB, toA] = lines.slice(3) as any[] // the polygon's boundary in vertex order A, B, apex
    expect(side.from).toEqual({ x: 100, y: 80 }); expect(side.to).toEqual({ x: 200, y: 100 })
    expect(fromB.from).toEqual({ x: 200, y: 100 }); expect(toA.to).toEqual({ x: 100, y: 80 })
    expect(fromB.to.x).toBeCloseTo(625, 6); expect(fromB.to.y).toBeCloseTo(95.75, 6)
    expect(toA.from.x).toBeCloseTo(625, 6); expect(toA.from.y).toBeCloseTo(95.75, 6)
    expect(primitives.filter(item => item.kind === 'polygon')).toHaveLength(1)
    expect(primitives.filter(item => item.kind === 'text').map((item: any) => item.text)).toEqual(['(A)', '(B)', '(C)', '(D)'])
  })
  it('lines that do not converge ahead are drawn only between their own points and nothing is shaded', () => {
    const primitives = projectDrawing(build([120, 100, 125, 95]), project, bounds)?.primitives ?? []
    const lines = primitives.filter(item => item.kind === 'line')
    expect(lines.slice(3)).toEqual([
      { kind: 'line', from: { x: 100, y: 80 }, to: { x: 300, y: 75 } },
      { kind: 'line', from: { x: 200, y: 100 }, to: { x: 400, y: 105 } }
    ])
    expect(primitives.filter(item => item.kind === 'polygon')).toHaveLength(0)
  })
})

describe('Elliott wave tools', () => {
  const bounds = { left: 0, top: 0, right: 1000, bottom: 200 }
  const project = (timestamp: number, price: number) => ({ x: timestamp / 100, y: 200 - price })
  const make = (type: string, count: number): Drawing => ({ id: 'e', type, anchors: Array.from({ length: count }, (_, i) => ({ timestamp: (i + 1) * 10000, price: 100 + (i % 2) * 10 + i })) }) as unknown as Drawing
  it.each([['elliott-correction', 4, ['0', 'A', 'B', 'C']], ['elliott-double-combo', 4, ['0', 'W', 'X', 'Y']], ['elliott-triple-combo', 6, ['0', 'W', 'X', 'Y', 'X', 'Z']], ['elliott-triangle', 6, ['0', 'A', 'B', 'C', 'D', 'E']]] as const)('%s has %i points and lettered corners', (type, count, names) => {
    expect(DRAWING_TYPES).toContain(type)
    expect(drawingAnchorCount(type)).toBe(count)
    const primitives = projectDrawing(make(type, count), project, bounds)?.primitives ?? []
    expect(primitives.filter(item => item.kind === 'text').map((item: any) => item.text)).toEqual(names.map(name => `(${name})`))
    expect(primitives.filter(item => item.kind === 'line').length).toBeGreaterThanOrEqual(count - 1)
  })
  it('the triangle wave adds the trend lines A-C-E and B-D to the path', () => {
    const primitives = projectDrawing(make('elliott-triangle', 6), project, bounds)?.primitives ?? []
    expect(primitives.filter(item => item.kind === 'line')).toHaveLength(5 + 3)
  })
})

describe('time cycles', () => {
  const bounds = { left: 0, top: 0, right: 1000, bottom: 200 }
  const project = (timestamp: number, price: number) => ({ x: timestamp / 100, y: 200 - price })
  const build = (second: number): Drawing => ({ id: 'c', type: 'time-cycles', anchors: [{ timestamp: 10000, price: 100 }, { timestamp: 20000, price: second }] }) as unknown as Drawing
  const arches = (second: number) => (projectDrawing(build(second), project, bounds)?.primitives ?? []).filter(item => item.kind === 'line') as any[]
  it('has two points and is a registered tool', () => {
    expect(DRAWING_TYPES).toContain('time-cycles')
    expect(drawingAnchorCount('time-cycles')).toBe(2)
  })
  it('stands one half-ellipse per time distance on the first price, as tall as the second price says, across the plot', () => {
    const lines = arches(130) // width 100 px, base y = 100, peak y = 70; arches start at x = 0, 100, ... 900
    expect(lines).toHaveLength(10 * 24)
    expect(lines[0].from).toEqual({ x: 0, y: 100 })
    const ys = lines.flatMap(item => [item.from.y, item.to.y])
    expect(Math.min(...ys)).toBeCloseTo(70, 6); expect(Math.max(...ys)).toBeCloseTo(100, 6)
    // each arch ends where the next begins, on the base line
    expect(lines[23].to.x).toBeCloseTo(100, 6); expect(lines[23].to.y).toBeCloseTo(100, 6)
    expect(lines[24].from.x).toBeCloseTo(100, 6)
  })
  it('narrow arches use fewer segments so a plot full of them stays cheap', () => {
    // width 20 px: 6 segments per arch (not 24); arches start at x = -80 ... 980 in steps of 20
    const narrow = projectDrawing({ id: 'n', type: 'time-cycles', anchors: [{ timestamp: 10000, price: 100 }, { timestamp: 12000, price: 130 }] } as unknown as Drawing, project, bounds)?.primitives ?? []
    expect((narrow.filter(item => item.kind === 'line') as any[]).length).toBeLessThanOrEqual(51 * 6)
    expect(narrow.filter(item => item.kind === 'line').length).toBeGreaterThanOrEqual(48 * 6)
  })
  it('a second price below the first bulges downward; an equal price gives half-circle height', () => {
    const below = arches(70).flatMap(item => [item.from.y, item.to.y])
    expect(Math.max(...below)).toBeCloseTo(130, 6)
    const equal = arches(100).flatMap(item => [item.from.y, item.to.y])
    expect(Math.min(...equal)).toBeCloseTo(50, 6)
  })
})

describe('fib wedge', () => {
  const bounds = { left: 0, top: 0, right: 1000, bottom: 300 }
  const project = (timestamp: number, price: number) => ({ x: timestamp / 100, y: 300 - price })
  const build = (anchors: Array<[number, number]>): Drawing => ({ id: 'w', type: 'fibonacci-wedge', anchors: anchors.map(([timestamp, price]) => ({ timestamp, price })) }) as unknown as Drawing
  it('has three points and is a registered tool', () => {
    expect(DRAWING_TYPES).toContain('fibonacci-wedge')
    expect(drawingAnchorCount('fibonacci-wedge')).toBe(3)
  })
  it('arcs at the Fibonacci ratios of the first ray sweep from the first ray to the second, which both run out to the last arc', () => {
    // centre (100, 200), first ray along +x to (200, 200) so the unit is 100 px, second ray straight up to (100, 100)
    const primitives = projectDrawing(build([[10000, 100], [20000, 100], [10000, 200]]), project, bounds)?.primitives ?? []
    const lines = primitives.filter(item => item.kind === 'line') as any[]
    const [ray1, ray2, ...pieces] = lines
    expect(ray1.to.x).toBeCloseTo(100 + 161.8, 6); expect(ray1.to.y).toBeCloseTo(200, 6)
    expect(ray2.to.x).toBeCloseTo(100, 6); expect(ray2.to.y).toBeCloseTo(200 - 161.8, 6)
    const radii = new Set(pieces.map(item => Math.round(Math.hypot(item.from.x - 100, item.from.y - 200) * 10) / 10))
    expect([...radii].sort((x, y) => x - y)).toEqual([23.6, 38.2, 50, 61.8, 78.6, 100, 161.8])
    // every arc stays between the rays: right of the centre column and above the centre row
    for (const item of pieces) { expect(item.from.x).toBeGreaterThanOrEqual(100 - 1e-6); expect(item.from.y).toBeLessThanOrEqual(200 + 1e-6) }
    expect(primitives.filter(item => item.kind === 'text').map((item: any) => item.text)).toEqual(['0.236', '0.382', '0.5', '0.618', '0.786', '1', '1.618'])
  })
  it('takes the short way round to a second ray on the other side', () => {
    // first ray up-left of straight left, second ray down-left: the sweep must cross the left axis, not wrap round the right
    const primitives = projectDrawing(build([[10000, 100], [0, 110], [0, 90]]), project, bounds)?.primitives ?? []
    const arcPieces = (primitives.filter(item => item.kind === 'line') as any[]).slice(2)
    for (const item of arcPieces) expect(item.from.x).toBeLessThan(100)
  })
})

describe('bars pattern', () => {
  const bounds = { left: 0, top: 0, right: 2000, bottom: 400 }
  const project = (timestamp: number, price: number) => ({ x: timestamp / 10, y: 300 - price })
  const bars = [[100, 105, 95, 100], [105, 115, 100, 110], [110, 125, 108, 120], [120, 122, 112, 115], [115, 135, 114, 130]]
    .map(([open, high, low, close], i) => ({ timestamp: (i + 1) * 1000, open, high, low, close, volume: 1 }))
  const draw = (anchors: Array<[number, number]>, context = { bars }) => projectDrawing({ id: 'p', type: 'bars-pattern', anchors: anchors.map(([timestamp, price]) => ({ timestamp, price })) } as unknown as Drawing, project, bounds, context)?.primitives ?? []
  it('has three points and is a registered tool', () => {
    expect(DRAWING_TYPES).toContain('bars-pattern')
    expect(drawingAnchorCount('bars-pattern')).toBe(3)
  })
  it('copies the bars between the first two points to start at the third, the first copied close landing on its price', () => {
    // source: bars 2 to 4 (closes 110, 120, 115); pasted at t = 10000 with the first close on price 200, so every price moves up by 90
    const primitives = draw([[2000, 110], [4000, 115], [10000, 200]])
    const wicks = primitives.filter(item => item.kind === 'line' && (item as any).from.x === (item as any).to.x && [1000, 1100, 1200].includes((item as any).from.x)) as any[]
    expect(wicks.map(item => [item.from.x, item.from.y, item.to.y])).toEqual([[1000, 300 - 205, 300 - 190], [1100, 300 - 215, 300 - 198], [1200, 300 - 212, 300 - 202]])
    expect(primitives.filter(item => item.kind === 'polygon')).toHaveLength(3)
    const bodyOne = (primitives.find(item => item.kind === 'polygon') as any).points
    expect([...new Set(bodyOne.map((p: any) => p.y))].sort((x: any, y: any) => x - y)).toEqual([300 - 200, 300 - 195]) // open 105 + 90, close 110 + 90
  })
  it('takes the source points in either order and draws nothing without bars or outside them', () => {
    expect(draw([[4000, 115], [2000, 110], [10000, 200]])).toEqual(draw([[2000, 110], [4000, 115], [10000, 200]]))
    expect(draw([[2000, 110], [4000, 115], [10000, 200]], { bars: [] })).toEqual([])
    expect(draw([[50000, 110], [60000, 115], [10000, 200]])).toEqual([])
  })
})

describe('trend-based fib time', () => {
  const bounds = { left: 0, top: 0, right: 1000, bottom: 300 }
  const project = (timestamp: number, price: number) => ({ x: timestamp / 100, y: 300 - price })
  const build = (anchors: Array<[number, number]>): Drawing => ({ id: 'f', type: 'fibonacci-time-extension', anchors: anchors.map(([timestamp, price]) => ({ timestamp, price })) }) as unknown as Drawing
  it('has three points and is a registered tool', () => {
    expect(DRAWING_TYPES).toContain('fibonacci-time-extension')
    expect(drawingAnchorCount('fibonacci-time-extension')).toBe(3)
  })
  it('puts vertical lines at Fibonacci multiples of the first-to-second time, counted from the third point', () => {
    // unit = 100 px (x 100 to 200); the third point is at x = 300
    const primitives = projectDrawing(build([[10000, 100], [20000, 150], [30000, 120]]), project, bounds)?.primitives ?? []
    const verticals = (primitives.filter(item => item.kind === 'line') as any[]).filter(item => item.from.x === item.to.x && item.from.y === 0 && item.to.y === 300)
    expect(verticals.map(item => Math.round(item.from.x * 10) / 10)).toEqual([300, 338.2, 361.8, 400, 438.2, 461.8, 500, 561.8])
    expect(primitives.filter(item => item.kind === 'text').map((item: any) => item.text)).toEqual(['0', '0.382', '0.618', '1', '1.382', '1.618', '2', '2.618'])
  })
  it('puts a label that is too near the previous one on the next row down', () => {
    // unit 40 px: the labels sit at 0, 15.3, 24.7, 40, 55.3, 64.7, 80 and 104.7 px from the third point
    const texts = (projectDrawing(build([[10000, 100], [14000, 150], [30000, 120]]), project, bounds)?.primitives ?? []).filter(item => item.kind === 'text') as any[]
    expect(texts.map(item => item.text)).toEqual(['0', '0.382', '0.618', '1', '1.382', '1.618', '2', '2.618'])
    expect(texts.map(item => item.position.y - 64)).toEqual([0, 14, 0, 14, 0, 14, 0, 14])
  })
  it('a second point earlier than the first runs the levels backwards from the third', () => {
    const primitives = projectDrawing(build([[20000, 100], [10000, 150], [30000, 120]]), project, bounds)?.primitives ?? []
    const verticals = (primitives.filter(item => item.kind === 'line') as any[]).filter(item => item.from.x === item.to.x && item.from.y === 0 && item.to.y === 300)
    expect(verticals.map(item => Math.round(item.from.x * 10) / 10)).toEqual([300, 261.8, 238.2, 200, 161.8, 138.2, 100, 38.2])
  })
  it('two points at the same time draw only the segments', () => {
    const primitives = projectDrawing(build([[10000, 100], [10000, 150], [30000, 120]]), project, bounds)?.primitives ?? []
    expect(primitives.filter(item => item.kind === 'line')).toHaveLength(2)
  })
})

describe('arrow marker', () => {
  const bounds = { left: 0, top: 0, right: 1000, bottom: 300 }
  const project = (timestamp: number, price: number) => ({ x: timestamp / 100, y: 300 - price })
  const build = (anchors: Array<[number, number]>): Drawing => ({ id: 'm', type: 'arrow-marker', anchors: anchors.map(([timestamp, price]) => ({ timestamp, price })) }) as unknown as Drawing
  it('has two points and is a registered tool', () => {
    expect(DRAWING_TYPES).toContain('arrow-marker')
    expect(drawingAnchorCount('arrow-marker')).toBe(2)
  })
  it('is one outline whose tip is the second point and whose width follows its length', () => {
    // A (100, 200) to B (300, 200): length 200, head 70 long and 36 each side, shaft 14 each side
    const primitives = projectDrawing(build([[10000, 100], [30000, 100]]), project, bounds)?.primitives ?? []
    const outline = primitives.find(item => item.kind === 'polygon') as any
    const points = outline.points.map((p: any) => [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100])
    expect(points).toEqual([[100, 214], [230, 214], [230, 236], [300, 200], [230, 164], [230, 186], [100, 186]])
  })
  it('draws nothing when both points coincide', () => {
    const primitives = projectDrawing(build([[10000, 100], [10000, 100]]), project, bounds)?.primitives ?? []
    expect(primitives.filter(item => item.kind === 'polygon')).toHaveLength(0)
  })
})
