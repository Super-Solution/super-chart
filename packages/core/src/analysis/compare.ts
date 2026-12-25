// SPDX-License-Identifier: GPL-3.0-or-later
// Compare overlay: another market's closes laid over the chart's own, rebased so both start at the same price. Pure, no state.

export interface CompareBar { readonly timestamp: number, readonly close: number }

/**
 * One value per bar of `main`: the other market's close at that time (the latest bar at or before it, so a slower period or
 * a gap carries forward), multiplied so it equals the main close at the first bar both have. A bar before the other market's
 * first bar, or one whose close is not a positive number, is null; if nothing overlaps every row is null.
 */
export function rebaseCompare (main: readonly CompareBar[], other: readonly CompareBar[]): Array<number | null> {
  const out: Array<number | null> = new Array(main.length).fill(null)
  if (other.length === 0) return out
  // Both lists are in time order; walk them together.
  let j = -1, base: number | null = null
  for (let i = 0; i < main.length; i++) {
    while (j + 1 < other.length && other[j + 1].timestamp <= main[i].timestamp) j++
    if (j < 0) continue
    const close = other[j].close
    if (!(close > 0) || !Number.isFinite(close)) continue
    if (base === null) {
      if (!(main[i].close > 0) || !Number.isFinite(main[i].close)) continue
      base = main[i].close / close
    }
    out[i] = close * base
  }
  return out
}

/**
 * The other market's own close per bar of `main`, carried forward over gaps as in `rebaseCompare`; null before its first
 * bar. For two venues of one market, where the distance between the two lines is the point.
 */
export function alignCompare (main: readonly CompareBar[], other: readonly CompareBar[]): Array<number | null> {
  const out: Array<number | null> = new Array(main.length).fill(null)
  let j = -1
  for (let i = 0; i < main.length; i++) {
    while (j + 1 < other.length && other[j + 1].timestamp <= main[i].timestamp) j++
    if (j >= 0 && other[j].close > 0 && Number.isFinite(other[j].close)) out[i] = other[j].close
  }
  return out
}

/**
 * How far the other market's close is from the main close, in percent of the main close (positive: the other is dearer).
 * Only bars with the same open time are compared: a carried-forward price would show a spread that never existed.
 */
export function spreadCompare (main: readonly CompareBar[], other: readonly CompareBar[]): Array<number | null> {
  const out: Array<number | null> = new Array(main.length).fill(null)
  let j = 0
  for (let i = 0; i < main.length; i++) {
    while (j < other.length && other[j].timestamp < main[i].timestamp) j++
    const bar = other[j]
    if (bar === undefined || bar.timestamp !== main[i].timestamp) continue
    if (main[i].close > 0 && bar.close > 0 && Number.isFinite(main[i].close) && Number.isFinite(bar.close)) out[i] = (bar.close / main[i].close - 1) * 100
  }
  return out
}
