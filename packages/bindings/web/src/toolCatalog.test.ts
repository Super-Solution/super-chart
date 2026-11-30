import { describe, expect, it } from 'vitest'
import { DRAWING_TYPES } from '@supersolutions/super-chart-core'
import { createTranslator } from './i18n'
import { toolIconName } from './icons'

// A tool added to core without a name in a language, or without an icon, would reach users as a humanized id or a
// generic group glyph. This keeps the catalogue honest as tools are added.
describe('drawing tool catalogue', () => {
  it('has no duplicate types', () => {
    expect(new Set(DRAWING_TYPES).size).toBe(DRAWING_TYPES.length)
  })
  it.each(['en', 'zh-TW'])('names every tool in %s (not a humanized id)', locale => {
    const t = createTranslator(locale)
    const missing = DRAWING_TYPES.filter(type => t(`tool.${type}`) === type.replace(/-/g, ' '))
    expect(missing).toEqual([])
  })
  it('gives every tool an icon of its own', () => {
    const generic = DRAWING_TYPES.filter(type => toolIconName(type, 'group') === 'group')
    expect(generic).toEqual([])
  })
})
