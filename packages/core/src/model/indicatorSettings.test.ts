// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { CLASSIC_INDICATOR_DEFINITIONS } from './classicIndicators'
import { EngineIndicators, formatFigureValue, type IndicatorDefinition, type IndicatorFigure } from './indicators'
import { TECHNICAL_INDICATOR_DEFINITIONS } from './indicatorPack'

const all: readonly IndicatorDefinition[] = [...CLASSIC_INDICATOR_DEFINITIONS, ...TECHNICAL_INDICATOR_DEFINITIONS]

describe('a setting that is accepted never breaks the redraw', () => {
  it('refuses a fast KAMA period that is not shorter than the slow one when it is given', () => {
    const registry = new EngineIndicators()
    for (const item of TECHNICAL_INDICATOR_DEFINITIONS) registry.register(item)
    expect(() => registry.add({ name: 'SC_KAMA', params: [10, 30, 2] })).toThrow(/shorter than the slow period/)
    expect(() => registry.add({ name: 'SC_KAMA', params: [10, 2, 30] })).not.toThrow()
  })

  it('computes without throwing for every setting add() takes, on empty, tiny and ordinary data', () => {
    let seed = 7
    const random = (): number => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
    const values = [0, -1, 1.5, 1, 2, 3, 5, 14, 40, 200, 1000, 0.3, 2.5]
    for (const definition of all) {
      for (let trial = 0; trial < 60; trial++) {
        const params = (definition.params ?? []).map(value => random() < 0.4 ? value : values[Math.floor(random() * values.length)])
        const length = [0, 1, 2, 3, 7, 50][Math.floor(random() * 6)]
        const bars = Array.from({ length }, (_, i) => ({ timestamp: i * 60_000, open: 10 + random(), high: 12 + random(), low: 8 + random(), close: 10 + random() * 2, volume: random() < 0.2 ? undefined : 100 }))
        const registry = new EngineIndicators()
        registry.register(definition)
        try { registry.add({ name: definition.name, params }) } catch (error) { expect(error, definition.name).toBeInstanceOf(RangeError); continue }
        expect(() => registry.compute(bars), `${definition.name} ${JSON.stringify(params)} on ${length} bars`).not.toThrow()
      }
    }
  })
})

describe('shaded bands', () => {
  const figure = (key: string, extra = {}): IndicatorDefinition['figures'][number] => ({ key, title: key, type: 'line', ...extra })
  const define = (figures: IndicatorDefinition['figures']): IndicatorDefinition => ({ name: 'BANDS', params: [], pane: 'price', figures, calculate: bars => bars.map(() => ({ a: 1, b: 2 })) })

  it('Bollinger, Keltner, Donchian and ATR bands shade between the upper and lower line', () => {
    const registry = new EngineIndicators()
    for (const item of TECHNICAL_INDICATOR_DEFINITIONS) registry.register(item)
    const upper = (name: string): string | undefined => (TECHNICAL_INDICATOR_DEFINITIONS.find(item => item.name === name)?.figures.find(item => item.key === 'upper'))?.fillTo
    for (const name of ['SC_KELTNER', 'SC_DONCHIAN', 'SC_ATR_BANDS']) expect(upper(name), name).toBe('lower')
    registry.add({ name: 'BOLL' })
    const bars = Array.from({ length: 30 }, (_, i) => ({ timestamp: i * 60_000, open: 10, high: 12, low: 9, close: 10 + i % 4, volume: 1 }))
    expect(registry.compute(bars)[0].figures.find(item => item.key === 'upper')?.fillTo).toBe('lower')
  })

  it('accepts a shade to another line of the same indicator and refuses one to itself, to nothing, or to a bar', () => {
    const registry = new EngineIndicators()
    expect(() => { registry.register(define([figure('a', { fillTo: 'b' }), figure('b')])) }).not.toThrow()
    for (const figures of [[figure('a', { fillTo: 'a' }), figure('b')], [figure('a', { fillTo: 'zzz' }), figure('b')], [figure('a', { fillTo: 'b' }), figure('b', { type: 'bar' })], [figure('a', { type: 'bar', fillTo: 'b' }), figure('b')]]) {
      expect(() => { new EngineIndicators().register(define(figures)) }, JSON.stringify(figures)).toThrow(TypeError)
    }
  })
})

describe('momentum-coloured histograms', () => {
  const figure = (extra: Record<string, unknown>): IndicatorDefinition['figures'][number] => ({ key: 'h', title: 'h', type: 'bar', ...extra } as IndicatorDefinition['figures'][number])
  it('MACD, PPO and PVO histograms ask for it', () => {
    for (const name of ['SC_MACD', 'SC_PPO', 'SC_PVO']) expect(TECHNICAL_INDICATOR_DEFINITIONS.find(item => item.name === name)?.figures.find(item => item.key === 'hist')?.momentum, name).toBe(true)
    const registry = new EngineIndicators()
    registry.add({ name: 'MACD' })
    const bars = Array.from({ length: 60 }, (_, i) => ({ timestamp: i * 60_000, open: 10, high: 12, low: 9, close: 10 + i % 7, volume: 1 }))
    expect(registry.compute(bars)[0].figures.find(item => item.key === 'hist')?.momentum).toBe(true)
  })
  it('refuses momentum on a line or a non-boolean', () => {
    const define = (item: IndicatorDefinition['figures'][number]): IndicatorDefinition => ({ name: 'M', params: [], pane: 'separate', figures: [item], calculate: bars => bars.map(() => ({ h: 1 })) })
    expect(() => { new EngineIndicators().register(define(figure({}))) }).not.toThrow()
    expect(() => { new EngineIndicators().register(define(figure({ momentum: true }))) }).not.toThrow()
    expect(() => { new EngineIndicators().register(define(figure({ type: 'line', momentum: true }))) }).toThrow(TypeError)
    expect(() => { new EngineIndicators().register(define(figure({ momentum: 'yes' }))) }).toThrow(TypeError)
  })
})

describe('the Ichimoku cloud', () => {
  const figure = (extra: Record<string, unknown>): IndicatorDefinition['figures'][number] => ({ key: 'a', title: 'a', type: 'line', ...extra } as IndicatorDefinition['figures'][number])
  const define = (figures: IndicatorDefinition['figures']): IndicatorDefinition => ({ name: 'CLOUD', params: [], pane: 'price', figures, calculate: bars => bars.map(() => ({ a: 1, b: 2 })) })
  it('is shaded green where Span A is above Span B and red where it is below', () => {
    const spanA = TECHNICAL_INDICATOR_DEFINITIONS.find(item => item.name === 'SC_ICHIMOKU')?.figures.find(item => item.key === 'spanA')
    expect(spanA?.fillTo).toBe('spanB')
    expect(spanA?.fillColors).toHaveLength(2)
    expect(spanA?.fillColors?.[0]).not.toBe(spanA?.fillColors?.[1])
  })
  it('accepts two colours with a target and refuses them without one, or with the wrong count', () => {
    const b = { key: 'b', title: 'b', type: 'line' as const }
    expect(() => { new EngineIndicators().register(define([figure({ fillTo: 'b', fillColors: ['#0f0', '#f00'] }), b])) }).not.toThrow()
    for (const extra of [{ fillColors: ['#0f0', '#f00'] }, { fillTo: 'b', fillColors: ['#0f0'] }, { fillTo: 'b', fillColors: ['#0f0', ''] }]) {
      expect(() => { new EngineIndicators().register(define([figure(extra), b])) }, JSON.stringify(extra)).toThrow(TypeError)
    }
  })
})

describe('histograms coloured by change', () => {
  const define = (extra: Record<string, unknown>, type = 'bar'): IndicatorDefinition => ({ name: 'H', params: [], pane: 'separate', figures: [{ key: 'h', title: 'h', type, ...extra } as IndicatorDefinition['figures'][number]], calculate: bars => bars.map(() => ({ h: 1 })) })
  it('AO and AC ask for it', () => {
    expect(CLASSIC_INDICATOR_DEFINITIONS.find(item => item.name === 'AO')?.figures[0].byChange).toBe(true)
    expect(TECHNICAL_INDICATOR_DEFINITIONS.find(item => item.name === 'SC_AC')?.figures[0].byChange).toBe(true)
  })
  it('refuses it on a line, with momentum, or as a non-boolean', () => {
    expect(() => { new EngineIndicators().register(define({ byChange: true })) }).not.toThrow()
    for (const bad of [define({ byChange: true }, 'line'), define({ byChange: true, momentum: true }), define({ byChange: 'yes' })]) {
      expect(() => { new EngineIndicators().register(bad) }).toThrow(TypeError)
    }
  })
})

describe('how a figure is written', () => {
  it('uses the format, then the precision, else leaves it to the renderer', () => {
    expect(formatFigureValue({ precision: 1 }, 2.345678)).toBe('2.3')
    expect(formatFigureValue({ precision: 1, format: value => `${value.toFixed(0)} bps` }, 12.4)).toBe('12 bps')
    expect(formatFigureValue({}, 1.5)).toBeNull()
    expect(formatFigureValue(undefined, 1.5)).toBeNull()
  })

  it('refuses a precision, format or rebase that cannot be used', () => {
    const registry = new EngineIndicators()
    const define = (figure: Partial<IndicatorFigure>): void => { registry.register({ name: 'X', pane: 'separate', figures: [{ key: 'v', title: 'v', type: 'line', ...figure }], calculate: bars => bars.map(() => ({ v: 1 })) }) }
    expect(() => { define({ precision: 1.5 }) }).toThrow(RangeError)
    expect(() => { define({ precision: 17 }) }).toThrow(RangeError)
    expect(() => { define({ format: 'x' as never }) }).toThrow(TypeError)
    expect(() => { define({ rebase: 1 as never }) }).toThrow(TypeError)
  })
})

describe('invalidateInstance', () => {
  it('calculates that instance again on the next compute', () => {
    const registry = new EngineIndicators()
    let outside = 1
    registry.register({ name: 'EXT', pane: 'separate', figures: [{ key: 'v', title: 'v', type: 'line' }], calculate: bars => bars.map(() => ({ v: outside })) })
    const id = registry.add({ name: 'EXT' })
    const data = [{ timestamp: 0, open: 1, high: 1, low: 1, close: 1 }]
    expect(registry.compute(data)[0].rows[0].v).toBe(1)
    outside = 2
    expect(registry.compute(data)[0].rows[0].v).toBe(1)
    expect(registry.invalidateInstance(id)).toBe(true)
    expect(registry.compute(data)[0].rows[0].v).toBe(2)
    expect(registry.invalidateInstance('nope')).toBe(false)
  })
})
