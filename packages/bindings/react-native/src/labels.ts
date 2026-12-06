/** Locale formatters are shared by the axis, cursor, drawings and accessibility text. */
const formats = new Map<string, Intl.NumberFormat>()

export function formatPrice (value: number, precision: number, locale?: string): string {
  const digits = Math.max(0, Math.min(12, Math.trunc(precision)))
  const key = (locale ?? '') + ':' + digits
  let format = formats.get(key)
  if (!format) {
    const options = { useGrouping: true, minimumFractionDigits: digits, maximumFractionDigits: digits }
    try { format = new Intl.NumberFormat(locale, options) }
    catch { format = new Intl.NumberFormat(undefined, options) }
    if (formats.size >= 64) formats.clear()
    formats.set(key, format)
  }
  return format.format(value)
}

/** The engine supplies a raw or transformed percent label, including the percent precision. */
export function formatScaleLabel (raw: string, locale?: string): string {
  const percent = raw.endsWith('%')
  const number = percent ? raw.slice(0, -1) : raw
  const value = Number(number)
  if (!Number.isFinite(value)) return raw
  const decimals = number.includes('.') ? number.split('.')[1].length : 0
  return formatPrice(value, decimals, locale) + (percent ? '%' : '')
}
