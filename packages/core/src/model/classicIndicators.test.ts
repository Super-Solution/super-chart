// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { CLASSIC_INDICATOR_DEFINITIONS } from './classicIndicators'
import { EngineIndicators } from './indicators'

describe('classic indicators check their settings when given', () => {
  it('accept their own defaults and refuse a zero or extra value up front', () => {
    for (const item of CLASSIC_INDICATOR_DEFINITIONS) {
      expect(item.validateParams, item.name).toBeTypeOf('function')
      expect(() => item.validateParams?.([...item.params]), item.name).not.toThrow()
      expect(() => item.validateParams?.([...item.params, 5, 5, 5, 5, 5]), item.name).toThrow()
    }
  })

  it('refuse the settings that used to be accepted and then threw on every redraw', () => {
    const named = (name: string): (typeof CLASSIC_INDICATOR_DEFINITIONS)[number] => CLASSIC_INDICATOR_DEFINITIONS.find(item => item.name === name)!
    expect(() => named('CCI').validateParams?.([0])).toThrow()
    expect(() => named('WR').validateParams?.([-3])).toThrow()
    expect(() => named('BIAS').validateParams?.([1.5])).toThrow()
    expect(() => named('PSY').validateParams?.([0])).toThrow()
  })

  it('carry their conventional levels through the registry, and a bad setting is refused at add', () => {
    const registry = new EngineIndicators()
    registry.register(CLASSIC_INDICATOR_DEFINITIONS.find(item => item.name === 'CCI')!)
    expect(() => registry.add({ name: 'CCI', params: [0] })).toThrow()
    registry.add({ name: 'CCI' })
    const bars = Array.from({ length: 60 }, (_, i) => ({ timestamp: i * 60_000, open: 10 + i % 5, high: 12 + i % 5, low: 9 + i % 5, close: 11 + i % 7, volume: 100 }))
    expect(registry.compute(bars)[0].levels).toEqual([-100, 100])
  })
})
