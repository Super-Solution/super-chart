import { describe, expect, it } from 'vitest'
import type { EngineFrame } from '@supersolutions/super-chart-core'
import { EngineAnnotations, type AnnotationTemplate, type EngineAnnotationSpec } from './annotations'

// A flat, linear projection: x is the time, y falls as price rises. Enough to check geometry without a canvas.
function frameOf (): EngineFrame {
  const bars = Array.from({ length: 10 }, (_, i) => ({ timestamp: i * 100, open: 100, high: 110, low: 90, close: 100, volume: 1 }))
  return {
    snapshot: { bars, length: bars.length },
    model: { geometry: { left: 40, right: 640, top: 10, bottom: 390 } },
    project: (time: number, price: number) => ({ x: 40 + time / 2, y: 400 - price * 2 }),
    unproject: (x: number, y: number) => ({ timestamp: (x - 40) * 2, price: (400 - y) / 2 })
  } as unknown as EngineFrame
}
function layer (): EngineAnnotations {
  const annotations = new EngineAnnotations({ symbol: 'TEST' })
  annotations.update(frameOf())
  return annotations
}
const spec = (over: Partial<EngineAnnotationSpec> & Pick<EngineAnnotationSpec, 'key' | 'kind' | 'anchors'>): EngineAnnotationSpec => over
const find = (annotations: EngineAnnotations, key: string): ReturnType<EngineAnnotations['getSnapshot']>['annotations'][number] => {
  const item = annotations.getSnapshot().annotations.find(entry => entry.spec.key === key)
  if (item === undefined) throw new Error(`no annotation ${key}`)
  return item
}

describe('built-in annotation templates', () => {
  it('lists the built-in kinds next to the layer\'s own', () => {
    expect(layer().listKinds()).toEqual(['level', 'zone', 'marker', 'trend', 'ray', 'fibonacci', 'plan', 'event', 'arrow', 'callout'])
  })

  it('draws a trend line and honours extend', () => {
    const annotations = layer()
    const result = annotations.setAnnotations('mine', [
      spec({ key: 'a', kind: 'trend', anchors: [{ time: 100, price: 90 }, { time: 400, price: 120 }] }),
      spec({ key: 'b', kind: 'ray', anchors: [{ time: 100, price: 90 }, { time: 400, price: 120 }] }),
      spec({ key: 'c', kind: 'trend', anchors: [{ time: 100, price: 90 }, { time: 400, price: 120 }], params: { extend: 'both' } })
    ])
    expect(result.rejected).toEqual([])
    const lines = (key: string): unknown => find(annotations, key).figures?.find(figure => figure.type === 'line')
    expect(lines('a')).toMatchObject({ type: 'line', from: { x: 90, y: 220 }, to: { x: 240, y: 160 } })
    expect((lines('a') as { extend?: string }).extend).toBeUndefined()
    expect(lines('b')).toMatchObject({ extend: 'right' })
    expect(lines('c')).toMatchObject({ extend: 'both' })
  })

  it('places each Fibonacci level at its own price, and takes custom levels', () => {
    const annotations = layer()
    annotations.setAnnotations('mine', [
      spec({ key: 'f', kind: 'fibonacci', anchors: [{ time: 0, price: 100 }, { time: 400, price: 200 }] }),
      spec({ key: 'g', kind: 'fibonacci', anchors: [{ time: 0, price: 100 }, { time: 400, price: 200 }], params: { levels: '0, 0.5, 2' } })
    ])
    const horizontal = (key: string): number[] => (find(annotations, key).figures ?? []).flatMap(figure => figure.type === 'line' && figure.from.y === figure.to.y ? [figure.from.y] : [])
    // y = 400 - 2 * price; level 0.5 of 100..200 is 150, so y = 100.
    expect(horizontal('f')).toHaveLength(7)
    expect(horizontal('f')).toContain(100)
    // Level 0 is the second anchor (200), level 1 the first (100): levels 0, 0.5 and 2 are the prices 200, 150 and 0.
    expect(horizontal('g')).toEqual([0, 100, 400])
  })

  it('draws a long plan with reward and risk, and refuses a stop on the wrong side', () => {
    const annotations = layer()
    annotations.setAnnotations('mine', [
      spec({ key: 'ok', kind: 'plan', anchors: [{ time: 100, price: 100 }, { time: 500, price: 120 }, { time: 500, price: 90 }] }),
      spec({ key: 'bad', kind: 'plan', anchors: [{ time: 100, price: 100 }, { time: 500, price: 120 }, { time: 500, price: 110 }] })
    ])
    const texts = (key: string): string[] => (find(annotations, key).figures ?? []).flatMap(figure => figure.type === 'text' ? [figure.text] : [])
    expect(texts('ok').some(text => text.includes('R:R 2.00'))).toBe(true)
    expect(texts('ok').some(text => text.includes('Target 120') && text.includes('+20.00%'))).toBe(true)
    expect(texts('ok').some(text => text.includes('Stop 90') && text.includes('-10.00%'))).toBe(true)
    expect(texts('bad')).toEqual(['Invalid plan: the stop must sit opposite the target'])
  })
})

describe('event, arrow and callout templates', () => {
  it('draws an event as a vertical line through the pane at its time, with or without a price', () => {
    const annotations = layer()
    const result = annotations.setAnnotations('mine', [
      spec({ key: 'bare', kind: 'event', anchors: [{ time: 400 }], text: 'FOMC' }),
      spec({ key: 'priced', kind: 'event', anchors: [{ time: 600, price: 95 }] })
    ])
    expect(result.rejected).toEqual([])
    const { bounds } = annotations.getSnapshot()
    expect(bounds).not.toBeNull()
    const bare = find(annotations, 'bare'), priced = find(annotations, 'priced')
    expect(bare.status).toBe('visible')
    // x = 40 + time / 2; the line runs the whole pane height whatever price it was given.
    expect(bare.figures?.find(figure => figure.type === 'line')).toMatchObject({ from: { x: 240, y: bounds!.top }, to: { x: 240, y: bounds!.bottom } })
    expect(priced.figures?.find(figure => figure.type === 'line')).toMatchObject({ from: { x: 340, y: bounds!.top }, to: { x: 340, y: bounds!.bottom } })
    expect(bare.figures?.find(figure => figure.type === 'text')).toMatchObject({ text: 'FOMC' })
    expect(priced.figures?.some(figure => figure.type === 'text')).toBe(false)
    // No price was given, so the span has a time range and no price range, and the layer reports the anchor as given.
    expect(annotations.getAnnotationSpan('bare', 'mine')).toEqual({ from: 400, to: 400, status: 'visible' })
    expect(bare.spec.anchors[0]).toEqual({ time: 400 })
  })

  it('still requires a time on an event and a price on every other template', () => {
    const annotations = layer()
    const result = annotations.setAnnotations('mine', [
      spec({ key: 'no-time', kind: 'event', anchors: [{} as { time: number }] }),
      spec({ key: 'arrow', kind: 'arrow', anchors: [{ time: 0, price: 100 }, { time: 100 }] }),
      spec({ key: 'callout', kind: 'callout', anchors: [{ time: 0 }, { time: 100, price: 100 }], text: 'x' }),
      spec({ key: 'trend', kind: 'trend', anchors: [{ time: 0 }, { time: 100, price: 100 }] })
    ])
    expect(result.rejected.map(item => [item.key, item.code])).toEqual([['no-time', 'bad_anchor'], ['arrow', 'bad_anchor'], ['callout', 'bad_anchor'], ['trend', 'bad_anchor']])
  })

  it('draws an arrow with its head at the second anchor, and a dot instead when both ends land on one pixel', () => {
    const annotations = layer()
    annotations.setAnnotations('mine', [
      spec({ key: 'up', kind: 'arrow', anchors: [{ time: 100, price: 90 }, { time: 500, price: 110 }], text: 'breakout' }),
      spec({ key: 'tiny', kind: 'arrow', anchors: [{ time: 0, price: 100 }, { time: 1, price: 100.1 }] })
    ])
    const up = find(annotations, 'up').figures ?? []
    // (90, 220) to (290, 180).
    expect(up.find(figure => figure.type === 'line')).toMatchObject({ from: { x: 90, y: 220 }, to: { x: 290, y: 180 } })
    const head = up.find(figure => figure.type === 'polyline')
    expect(head).toBeDefined()
    const points = (head as { points: Array<{ x: number, y: number }> }).points
    expect(points).toHaveLength(3)
    expect(points[1]).toEqual({ x: 290, y: 180 })
    for (const wing of [points[0], points[2]]) expect(Math.hypot(wing.x - 290, wing.y - 180)).toBeCloseTo(10, 5)
    // Both wings sit behind the tip, on opposite sides of the shaft.
    expect(points[0].x).toBeLessThan(290)
    expect(points[2].x).toBeLessThan(290)
    const side = (wing: { x: number, y: number }): number => Math.sign((290 - 90) * (wing.y - 220) - (180 - 220) * (wing.x - 90))
    expect(side(points[0]) * side(points[2])).toBe(-1)
    expect(up.find(figure => figure.type === 'text')).toMatchObject({ text: 'breakout', align: 'center' })
    const tiny = find(annotations, 'tiny').figures ?? []
    expect(tiny.map(figure => figure.type)).toEqual(['marker'])
  })

  it('draws a callout as its text at the second anchor, a leader to the first and a dot on the point', () => {
    const annotations = layer()
    annotations.setAnnotations('mine', [spec({ key: 'c', kind: 'callout', anchors: [{ time: 200, price: 100 }, { time: 600, price: 120 }], text: 'earnings beat' })])
    const figures = find(annotations, 'c').figures ?? []
    // Point (140, 200); box (340, 160).
    expect(figures.find(figure => figure.type === 'line')).toMatchObject({ from: { x: 140, y: 200 }, to: { x: 340, y: 160 } })
    expect(figures.find(figure => figure.type === 'marker')).toMatchObject({ x: 140, y: 200 })
    expect(figures.find(figure => figure.type === 'text')).toMatchObject({ x: 340, y: 160, text: 'earnings beat', align: 'center' })
  })

  it('holds an unpriced event steady when the layer has no bars to take a stand-in price from', () => {
    const annotations = new EngineAnnotations({ symbol: 'TEST' })
    const frame = frameOf()
    annotations.update({ ...frame, snapshot: { ...frame.snapshot, bars: [], length: 0 } } as unknown as EngineFrame)
    annotations.setAnnotations('mine', [spec({ key: 'e', kind: 'event', anchors: [{ time: 400 }] })])
    expect(find(annotations, 'e').status).not.toBe('visible')
  })
})

describe('annotation validation', () => {
  it('rejects unknown kinds and malformed params, keeping the rest', () => {
    const annotations = layer()
    const anchors = [{ time: 100, price: 90 }, { time: 400, price: 120 }]
    const result = annotations.setAnnotations('mine', [
      spec({ key: 'nope', kind: 'nope', anchors }),
      spec({ key: 'deep', kind: 'trend', anchors, params: { extend: { nested: true } } as never }),
      spec({ key: 'short', kind: 'trend', anchors: [anchors[0]] }),
      spec({ key: 'ok', kind: 'trend', anchors })
    ])
    expect(result.rejected).toEqual([{ key: 'nope', code: 'unknown_kind' }, { key: 'deep', code: 'bad_style' }, { key: 'short', code: 'bad_anchor' }])
    expect(result.applied).toHaveLength(1)
  })

  it('treats a spec with unchanged params as unchanged', () => {
    const annotations = layer()
    const make = (): EngineAnnotationSpec => spec({ key: 't', kind: 'trend', anchors: [{ time: 100, price: 90 }, { time: 400, price: 120 }], params: { extend: 'right' } })
    annotations.setAnnotations('mine', [make()])
    const version = annotations.getSnapshot().version
    annotations.setAnnotations('mine', [make()])
    expect(annotations.getSnapshot().version).toBe(version)
  })
})

describe('registering a template', () => {
  const cross: AnnotationTemplate = {
    name: 'cross', anchors: 1, axisTags: [0],
    create: ({ anchors: [a], params }) => [
      { type: 'line', from: { x: a.x - 5, y: a.y }, to: { x: a.x + 5, y: a.y } },
      { type: 'line', from: { x: a.x, y: a.y - 5 }, to: { x: a.x, y: a.y + 5 } },
      { type: 'text', x: a.x, y: a.y, text: String(params.label ?? '') || 'x' }
    ]
  }

  it('accepts a host kind, projects it, and lets it be removed and restored', () => {
    const annotations = layer()
    const remove = annotations.registerTemplate(cross)
    expect(annotations.listKinds()).toContain('cross')
    expect(annotations.setAnnotations('mine', [spec({ key: 'c', kind: 'cross', anchors: [{ time: 200, price: 100 }], params: { label: 'hi' } })]).rejected).toEqual([])
    expect(find(annotations, 'c')).toMatchObject({ status: 'visible' })
    expect(find(annotations, 'c').figures).toHaveLength(3)
    remove()
    expect(find(annotations, 'c').status).toBe('unprojectable')
    expect(annotations.getAnnotations('mine')).toHaveLength(1)
    annotations.registerTemplate(cross)
    expect(find(annotations, 'c').status).toBe('visible')
  })

  it('refuses names that are taken, built in or malformed, and bad shapes', () => {
    const annotations = layer()
    annotations.registerTemplate(cross)
    expect(() => annotations.registerTemplate(cross)).toThrow(/already registered/)
    expect(() => annotations.registerTemplate({ ...cross, name: 'level' })).toThrow(/built in/)
    expect(() => annotations.registerTemplate({ ...cross, name: 'trend' })).toThrow(/already registered/)
    expect(() => annotations.registerTemplate({ ...cross, name: 'Bad Name' })).toThrow(TypeError)
    expect(() => annotations.registerTemplate({ ...cross, name: 'zero', anchors: 0 })).toThrow(RangeError)
    expect(() => annotations.registerTemplate({ ...cross, name: 'nine', anchors: 9 })).toThrow(RangeError)
    expect(() => annotations.registerTemplate({ ...cross, name: 'tags', axisTags: [3] })).toThrow(RangeError)
    expect(() => annotations.registerTemplate({ name: 'nofn', anchors: 1 } as never)).toThrow(TypeError)
  })

  it('keeps templates per layer', () => {
    const one = layer(), two = layer()
    one.registerTemplate(cross)
    expect(two.listKinds()).not.toContain('cross')
    expect(two.setAnnotations('mine', [spec({ key: 'c', kind: 'cross', anchors: [{ time: 200, price: 100 }] })]).rejected).toEqual([{ key: 'c', code: 'unknown_kind' }])
  })

  it('contains a template that throws or returns garbage to its own annotation', () => {
    const annotations = layer()
    annotations.registerTemplate({ name: 'boom', anchors: 1, create: () => { throw new Error('boom') } })
    annotations.registerTemplate({ name: 'junk', anchors: 1, create: () => [null, 3, { type: 'line', from: { x: NaN, y: 0 }, to: { x: 1, y: 1 } }, { type: 'rect', x: 50, y: 50, width: -4, height: 3 }, { type: 'text', x: 60, y: 60, text: 'kept' }] as never })
    annotations.registerTemplate({ name: 'flood', anchors: 1, create: () => Array.from({ length: 500 }, () => ({ type: 'marker' as const, x: 60, y: 60 })) })
    annotations.setAnnotations('mine', ['boom', 'junk', 'flood', 'trend'].map(kind => spec({ key: kind, kind, anchors: kind === 'trend' ? [{ time: 100, price: 90 }, { time: 400, price: 120 }] : [{ time: 200, price: 100 }] })))
    expect(find(annotations, 'boom').status).toBe('unprojectable')
    expect(find(annotations, 'flood').status).toBe('unprojectable')
    expect(find(annotations, 'junk').figures).toEqual([{ type: 'text', x: 60, y: 60, text: 'kept' }])
    expect(find(annotations, 'trend').status).toBe('visible')
  })

  it('reports an annotation entirely outside the pane as offscreen', () => {
    const annotations = layer()
    annotations.setAnnotations('mine', [spec({ key: 'far', kind: 'trend', anchors: [{ time: 100000, price: 100 }, { time: 100400, price: 120 }] })])
    expect(find(annotations, 'far').status).toBe('offscreen')
  })
})

describe('mark options and drag handles', () => {
  const planAnchors = [{ time: 100, price: 100 }, { time: 500, price: 120 }, { time: 500, price: 90 }]
  const texts = (annotations: EngineAnnotations, key: string): string[] => (find(annotations, key).figures ?? []).flatMap(figure => figure.type === 'text' ? [figure.text] : [])

  it('keeps a rect\'s width as its width and takes the border from strokeWidth', () => {
    const annotations = layer()
    annotations.registerTemplate({ name: 'box', anchors: 1, create: ({ anchors: [a] }) => [{ type: 'rect', x: a.x, y: a.y, width: 80, height: 20 }, { type: 'rect', x: a.x, y: a.y, width: 80, height: 20, strokeWidth: 4 }] })
    annotations.setAnnotations('mine', [spec({ key: 'b', kind: 'box', anchors: [{ time: 200, price: 100 }] })])
    const [plain, thick] = (find(annotations, 'b').figures ?? []) as Array<{ width: number, strokeWidth?: number }>
    expect(plain).toMatchObject({ width: 80 })
    expect(plain.strokeWidth).toBeUndefined()
    expect(thick).toMatchObject({ width: 80, strokeWidth: 4 })
  })

  it('draws further plan targets and the host\'s own words', () => {
    const annotations = layer()
    annotations.setAnnotations('mine', [
      spec({ key: 'p', kind: 'plan', anchors: planAnchors, params: { targets: '130, 150', targetLabel: '目標', stopLabel: '停損', longLabel: '做多', ratioLabel: '風報比' } }),
      spec({ key: 'wrong', kind: 'plan', anchors: planAnchors, params: { targets: '80', invalidLabel: '計劃有誤' } })
    ])
    expect(texts(annotations, 'p')).toEqual([
      '做多 · 風報比 2.00 / 3.00 / 5.00', '停損 90.00 (-10.00%)', '目標 1 120.00 (+20.00%)', '目標 2 130.00 (+30.00%)', '目標 3 150.00 (+50.00%)'
    ])
    expect(texts(annotations, 'wrong')).toEqual(['計劃有誤'])
  })

  it('colours a plan by outcome and lists entry, stop, then targets, long or short', () => {
    const annotations = layer()
    const shortAnchors = [{ time: 100, price: 100 }, { time: 500, price: 80 }, { time: 500, price: 110 }]
    annotations.setAnnotations('mine', [spec({ key: 'long', kind: 'plan', anchors: planAnchors }), spec({ key: 'short', kind: 'plan', anchors: shortAnchors })])
    for (const key of ['long', 'short']) {
      expect((find(annotations, key).figures ?? []).flatMap(figure => figure.type === 'rect' ? [figure.tone] : [])).toEqual(['bull', 'bear'])
    }
    expect(texts(annotations, 'short')).toEqual(['Short · R:R 2.00', 'Stop 110.00 (+10.00%)', 'Target 80.00 (-20.00%)'])
  })

  it('takes the new spec fields and refuses values out of range', () => {
    const annotations = layer()
    const anchors = [{ time: 100, price: 100 }]
    const result = annotations.setAnnotations('mine', [
      spec({ key: 'ok', kind: 'marker', anchors, opacity: 0.4, priority: 2, axisTag: false, autoscale: true, author: 'user', draggable: true }),
      spec({ key: 'opacity', kind: 'marker', anchors, opacity: 2 }),
      spec({ key: 'priority', kind: 'marker', anchors, priority: NaN }),
      spec({ key: 'author', kind: 'marker', anchors, author: 'robot' as never }),
      spec({ key: 'event', kind: 'event', anchors, draggable: true })
    ])
    expect(result.applied).toHaveLength(1)
    expect(result.rejected).toEqual(['opacity', 'priority', 'author', 'event'].map(key => ({ key, code: 'bad_style' })))
  })

  it('asks for the prices of autoscale marks in the time range, and only those', () => {
    const annotations = layer()
    annotations.setAnnotations('mine', [
      spec({ key: 'plan', kind: 'plan', anchors: planAnchors, params: { targets: '150' }, autoscale: true }),
      spec({ key: 'plain', kind: 'level', anchors: [{ time: 100, price: 999 }] })
    ])
    expect([...annotations.priceExtent(0, 900)].sort((a, b) => a - b)).toEqual([90, 100, 120, 150])
    expect(annotations.priceExtent(600, 900)).toEqual([])
  })

  it('picks up a plan stop under the entry and moves it in price only', () => {
    const annotations = layer()
    annotations.setAnnotations('mine', [spec({ key: 'p', kind: 'plan', anchors: planAnchors, draggable: true })])
    // Entry (90, 200); the stop's handle sits at the entry's x, y = 220.
    expect(annotations.hitTestHandle(90, 220, 6)).toMatchObject({ key: 'p', anchor: 2, axis: 'price', price: 90 })
    expect(annotations.hitTestHandle(90, 200, 6)).toMatchObject({ anchor: 0, axis: 'both', time: 100, price: 100 })
    expect(annotations.hitTestHandle(400, 100, 6)).toBeNull()
  })
})
