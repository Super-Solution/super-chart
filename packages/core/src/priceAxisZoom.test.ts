import { describe, expect, it } from 'vitest'

import {
  AxisZoomGlide, DEFAULT_PRICE_AXIS, axisCoast, clampSpan, dragAxisRange, normalizeWheelDelta, rangeAbout, rawRange, resolvePriceAxis,
  scaleAxisRange, toAxisSpace, unpaddedRange, wheelKind, type AxisRange
} from './priceAxisZoom'
import { createPriceScale } from './model/priceScale'

const at = (range: AxisRange, fraction: number): number => range.low + fraction * (range.high - range.low)
const fractionOf = (range: AxisRange, value: number): number => (value - range.low) / (range.high - range.low)

describe('price-axis wheel input', () => {
  it('converts line and page deltas to pixels and clamps one event', () => {
    expect(normalizeWheelDelta(100, 0, 800)).toBe(100)
    expect(normalizeWheelDelta(3, 1, 800)).toBe(48)
    expect(normalizeWheelDelta(-1, 2, 200)).toBe(-200)
    expect(normalizeWheelDelta(5000, 0, 800)).toBe(DEFAULT_PRICE_AXIS.maxWheelDelta)
    expect(normalizeWheelDelta(-40, 1, 800)).toBe(-DEFAULT_PRICE_AXIS.maxWheelDelta)
    expect(normalizeWheelDelta(Number.NaN, 0, 800)).toBe(0)
  })

  it('tells mouse notches from trackpad strokes and pinches', () => {
    expect(wheelKind({ deltaY: 100, deltaMode: 0 })).toBe('notch')
    expect(wheelKind({ deltaY: -120, deltaMode: 0 })).toBe('notch')
    expect(wheelKind({ deltaY: 3, deltaMode: 1 })).toBe('notch')
    expect(wheelKind({ deltaY: 4, deltaMode: 0 })).toBe('trackpad')
    expect(wheelKind({ deltaY: 52.5, deltaMode: 0 })).toBe('trackpad')
    expect(wheelKind({ deltaY: 2, deltaMode: 0, ctrlKey: true })).toBe('pinch')
  })
})

describe('price-axis scale math', () => {
  const range: AxisRange = { low: 90, high: 110 }

  it('keeps the anchor price where it is', () => {
    for (const factor of [0.5, 0.9, 1.3, 4]) {
      const anchor = at(range, 0.25), next = scaleAxisRange(range, anchor, factor)
      expect(fractionOf(next, anchor)).toBeCloseTo(0.25, 12)
      expect(next.high - next.low).toBeCloseTo(20 * factor, 12)
    }
  })

  it('a zoom in and a zoom out of the same distance return to the same range', () => {
    const anchor = at(range, 0.7)
    const back = scaleAxisRange(scaleAxisRange(range, anchor, Math.exp(0.15)), anchor, Math.exp(-0.15))
    expect(back.low).toBeCloseTo(range.low, 12); expect(back.high).toBeCloseTo(range.high, 12)
    const dragged = dragAxisRange(dragAxisRange(range, anchor, 120, 600, undefined), anchor, -120, 600, undefined)
    expect(dragged.low).toBeCloseTo(range.low, 12); expect(dragged.high).toBeCloseTo(range.high, 12)
  })

  it('an axis drag scales the range at the press by exp(dragGain * distance / height), not compounded per move', () => {
    const anchor = at(range, 0.5)
    // Many small moves read from the start range land exactly where one move of the whole distance does.
    let last = range
    for (let d = 10; d <= 150; d += 10) last = dragAxisRange(range, anchor, d, 700, undefined)
    expect((last.high - last.low) / 20).toBeCloseTo(Math.exp(DEFAULT_PRICE_AXIS.dragGain * 150 / 700), 12)
    // Down zooms out, up zooms in.
    expect(dragAxisRange(range, anchor, -50, 700, undefined).high - 100).toBeLessThan(10)
  })

  it('clamps a hand-set height against the automatic one', () => {
    expect(clampSpan(1e9, 20)).toBe(20 * DEFAULT_PRICE_AXIS.maxSpanRatio)
    expect(clampSpan(1e-9, 20)).toBe(20 * DEFAULT_PRICE_AXIS.minSpanRatio)
    expect(clampSpan(33, 20)).toBe(33)
    expect(clampSpan(1e9, undefined)).toBe(1e9)
    const far = dragAxisRange(range, 100, 1e6, 700, 20)
    expect(far.high - far.low).toBeCloseTo(200, 9)
  })

  it('scales a log axis in log space and never reaches zero or below', () => {
    const raw: [number, number] = [10, 1000]
    const log: AxisRange = { low: toAxisSpace(raw[0], 'log'), high: toAxisSpace(raw[1], 'log') }
    const anchor = toAxisSpace(100, 'log')
    for (const factor of [0.2, 3, 12]) {
      const next = rawRange(scaleAxisRange(log, anchor, factor), 'log')
      expect(next).not.toBeNull()
      // 100 is the geometric middle of 10..1000 and stays the geometric middle.
      expect(Math.sqrt(next![0] * next![1])).toBeCloseTo(100, 9)
      expect(next![0]).toBeGreaterThan(0)
    }
    expect(rawRange({ low: 5, high: 5 }, 'linear')).toBeNull()
  })
})

describe('wheel glide', () => {
  it('eases monotonically to the target, keeps the pointer price fixed on every frame and lands exactly', () => {
    const glide = new AxisZoomGlide({ low: 90, high: 110 }, 20)
    glide.push(Math.exp(-0.15), 0.8, 40)
    const anchor = at(glide.current(), 0.8)
    const target = 20 * Math.exp(-0.15)
    let previous = 20, frames = 0, done = false, range = glide.current()
    while (!done && frames < 200) {
      ({ range, done } = glide.step(1000 / 60)); frames++
      // Within 1% of the asked-for height by 200 ms (12 frames at 60 Hz).
      if (frames === 12) expect(Math.abs(Math.log((range.high - range.low) / target))).toBeLessThan(0.01)
      const span = range.high - range.low
      expect(span).toBeLessThanOrEqual(previous)
      expect(fractionOf(range, anchor)).toBeCloseTo(0.8, 9)
      previous = span
    }
    expect(done).toBe(true)
    expect(range.high - range.low).toBeCloseTo(target, 12)
    expect(frames).toBeLessThanOrEqual(18)
  })

  it('is frame-rate independent and applies at once with no time constant', () => {
    const a = new AxisZoomGlide({ low: 0, high: 10 }, undefined), b = new AxisZoomGlide({ low: 0, high: 10 }, undefined)
    a.push(2, 0.5, 40); b.push(2, 0.5, 40)
    a.step(16); const one = a.step(16).range
    const two = b.step(32).range
    expect(one.high - one.low).toBeCloseTo(two.high - two.low, 9)
    const now = new AxisZoomGlide({ low: 0, high: 10 }, undefined)
    now.push(2, 0.5, 0)
    const step = now.step(16)
    expect(step.done).toBe(true)
    expect(step.range.high - step.range.low).toBe(20)
  })

  it('a later input anchors at the new pointer place of the range drawn so far', () => {
    const glide = new AxisZoomGlide({ low: 0, high: 100 }, undefined)
    glide.push(0.5, 0.5, 40); glide.step(16)
    const drawn = glide.current(), anchor = at(drawn, 0.1)
    glide.push(0.5, 0.1, 40)
    for (let i = 0; i < 30; i++) expect(fractionOf(glide.step(16).range, anchor)).toBeCloseTo(0.1, 9)
  })
})

describe('coast and reset', () => {
  it('a flick coasts a bounded extra zoom and fades', () => {
    const first = axisCoast(0.002, 16, 160), later = axisCoast(0.002, 2000, 160)
    expect(first.logZoom).toBeGreaterThan(0)
    expect(later.logZoom).toBeCloseTo(0.002 * 160, 5)
    expect(later.done).toBe(true)
    expect(axisCoast(0.002, 16, 0).done).toBe(true)
  })

  it('an automatic scale fitted to the unpadded range draws exactly the hand-set range', () => {
    for (const mode of ['linear', 'log', 'percentage'] as const) {
      const hand: [number, number] = [80, 125]
      const scale = createPriceScale(unpaddedRange(hand, mode), 0, 500, { mode }, 100)
      expect(scale.min).toBeCloseTo(hand[0], 9); expect(scale.max).toBeCloseTo(hand[1], 9)
    }
  })

  it('validates options', () => {
    expect(resolvePriceAxis(undefined)).toBe(DEFAULT_PRICE_AXIS)
    expect(resolvePriceAxis({ wheelTau: 0 }).wheelTau).toBe(0)
    expect(() => resolvePriceAxis({ wheelGain: -1 })).toThrow(RangeError)
    expect(() => resolvePriceAxis({ minSpanRatio: 2 })).toThrow(RangeError)
    expect(() => resolvePriceAxis({ dragAnchor: 'top' as never })).toThrow(RangeError)
    expect(rangeAbout(50, 0.5, 10)).toEqual({ low: 45, high: 55 })
  })
})
