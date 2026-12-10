/**
 * Bar position and time, both ways, for the chart's visible-time-range calls. A position is a (fractional) bar index; outside
 * the loaded bars the nearest end's bar length is repeated, so a range that reaches past the data still has a place.
 */
type Timed = ReadonlyArray<{ readonly timestamp: number }>

/** One bar's length when there is only a single bar and none can be measured. */
const FALLBACK_STEP = 60_000

/** The time of a (fractional) bar index; null without bars. */
export function timeAtIndex (bars: Timed, index: number): number | null {
  const last = bars.length - 1
  if (last < 0) return null
  const step = (a: number, b: number): number => last > 0 ? bars[b].timestamp - bars[a].timestamp : FALLBACK_STEP
  if (index <= 0) return bars[0].timestamp + index * step(0, Math.min(1, last))
  if (index >= last) return bars[last].timestamp + (index - last) * step(Math.max(0, last - 1), last)
  const at = Math.floor(index)
  return bars[at].timestamp + (bars[at + 1].timestamp - bars[at].timestamp) * (index - at)
}

/** The (fractional) bar index of a time: the inverse of `timeAtIndex`; null without bars. */
export function indexAtTime (bars: Timed, time: number): number | null {
  const last = bars.length - 1
  if (last < 0) return null
  const first = bars[0].timestamp, end = bars[last].timestamp
  if (time <= first) return (time - first) / (last > 0 ? bars[1].timestamp - first : FALLBACK_STEP)
  if (time >= end) return last + (time - end) / (last > 0 ? end - bars[last - 1].timestamp : FALLBACK_STEP)
  let lo = 0, hi = last
  while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (bars[mid].timestamp <= time) lo = mid; else hi = mid }
  return lo + (time - bars[lo].timestamp) / (bars[hi].timestamp - bars[lo].timestamp)
}
