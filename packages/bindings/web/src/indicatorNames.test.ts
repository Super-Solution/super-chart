import { describe, it, expect } from 'vitest'
import { INDICATOR_INFO, searchIndicators } from '@supersolutions/super-chart-core'
import { localizedMessage, registerLocale } from './i18n'

// A person who sees an indicator under its Chinese name must be able to find it by typing that name.
describe('Traditional Chinese indicator names', () => {
  const names = Object.keys(INDICATOR_INFO)
  it('every indicator the package describes has a name, and typing it finds the indicator', () => {
    const missing: string[] = [], notFound: string[] = []
    for (const name of names) {
      const zh = localizedMessage('zh-TW', `indicator.${name}`)
      if (zh === undefined) { missing.push(name); continue }
      const query = zh.replace(/[(（].*$/, '').trim()
      const twin = INDICATOR_INFO[name]?.duplicateOf
      if (twin !== undefined && names.includes(twin)) continue // the picker lists the twin, not this one
      if (!searchIndicators(names, query, id => localizedMessage('zh-TW', `indicator.${id}`)).includes(name)) notFound.push(`${name} (${query})`)
    }
    expect(missing).toEqual([])
    expect(notFound).toEqual([])
  })
  it('a language without a name has none, so the English label stays', () => {
    expect(localizedMessage('en', 'indicator.SC_CHOP')).toBeUndefined()
    expect(localizedMessage('ja', 'indicator.SC_CHOP')).toBeUndefined()
  })
  it('a host can name an indicator in its own language with registerLocale', () => {
    registerLocale('ja', { 'indicator.SC_CHOP': 'チョピネス指数' })
    expect(localizedMessage('ja', 'indicator.SC_CHOP')).toBe('チョピネス指数')
    expect(localizedMessage('ja', 'indicator.SC_KST')).toBeUndefined()
  })
})
