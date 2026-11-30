// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { CLASSIC_INDICATOR_DEFINITIONS } from './classicIndicators'
import { EngineIndicators, type IndicatorDefinition } from './indicators'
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
