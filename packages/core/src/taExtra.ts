// SPDX-License-Identifier: GPL-3.0-or-later
// Further owned kernels for the technical pack: percentage price oscillator, Chaikin oscillator, detrended price oscillator,
// linear regression channel, Fisher transform, choppiness index, Coppock curve, balance of power, mass index and Chande
// momentum oscillator, volume oscillator, Elder ray, accelerator oscillator, know sure thing, ulcer index, relative vigor index and Connors RSI. Pure functions over `Series` (null where a value does not exist yet), built on
// the kernels in `ta.ts`; a bar with a missing input gives null, never a guess.
import { adl, ema, highest, isLength, lowest, roc, rsi, sma, stdev, sum, trueRange, wma, type Series } from './ta'

const nulls = (n: number): Series => new Array<number | null>(n).fill(null)

/** Percentage price oscillator: the gap between a fast and a slow EMA as a percent of the slow one, a signal EMA of that, and their difference. */
export function ppo (src: Series, fast: number, slow: number, signal: number): { ppo: Series, signal: Series, hist: Series } {
  const f = ema(src, fast), s = ema(src, slow)
  const line = src.map((_, i) => {
    const a = f[i], b = s[i]
    return a === null || b === null || b === 0 ? null : (a - b) / Math.abs(b) * 100
  })
  const sig = ema(line, signal)
  return { ppo: line, signal: sig, hist: line.map((v, i) => v === null || sig[i] === null ? null : v - (sig[i] as number)) }
}

/** Chaikin oscillator: a fast EMA of the accumulation/distribution line minus a slow one. */
export function chaikinOscillator (high: Series, low: Series, close: Series, volume: Series, fast: number, slow: number): Series {
  const line = adl(high, low, close, volume), f = ema(line, fast), s = ema(line, slow)
  return line.map((_, i) => f[i] === null || s[i] === null ? null : (f[i] as number) - (s[i] as number))
}

/** Detrended price oscillator: the price `floor(len / 2) + 1` bars ago minus today's simple average, so the trend drops out and the cycles stay. */
export function dpo (src: Series, len: number): Series {
  const out = nulls(src.length)
  if (!isLength(len)) return out
  const average = sma(src, len), shift = Math.floor(len / 2) + 1
  for (let i = shift; i < src.length; i++) {
    const past = src[i - shift], mean = average[i]
    if (past !== null && mean !== null) out[i] = past - mean
  }
  return out
}

/**
 * Linear regression channel: for each bar, the least-squares line through the last `len` values, read at that bar, with bands
 * `mult` times the standard deviation of the values from the line either side. Costs `len` steps per bar.
 */
export function linearRegression (src: Series, len: number, mult: number): { mid: Series, upper: Series, lower: Series } {
  const n = src.length, mid = nulls(n), upper = nulls(n), lower = nulls(n)
  if (!isLength(len) || len < 2) return { mid, upper, lower }
  const meanX = (len - 1) / 2
  let sxx = 0
  for (let k = 0; k < len; k++) sxx += (k - meanX) ** 2
  for (let i = len - 1; i < n; i++) {
    let sum = 0, bad = false
    for (let k = 0; k < len; k++) { const v = src[i - len + 1 + k]; if (v === null || !Number.isFinite(v)) { bad = true; break } sum += v }
    if (bad) continue
    const meanY = sum / len
    let sxy = 0
    for (let k = 0; k < len; k++) sxy += (k - meanX) * ((src[i - len + 1 + k] as number) - meanY)
    const slope = sxy / sxx, intercept = meanY - slope * meanX
    let residual = 0
    for (let k = 0; k < len; k++) residual += ((src[i - len + 1 + k] as number) - (intercept + slope * k)) ** 2
    const deviation = Math.sqrt(residual / len), end = intercept + slope * (len - 1)
    mid[i] = end; upper[i] = end + mult * deviation; lower[i] = end - mult * deviation
  }
  return { mid, upper, lower }
}

/**
 * Fisher transform of the median price over `len` bars: the price's place in its recent range, smoothed and stretched so turning
 * points stand out, with the previous bar's value as the trigger line.
 */
export function fisher (high: Series, low: Series, len: number): { fisher: Series, trigger: Series } {
  const n = high.length, out = nulls(n), trigger = nulls(n)
  if (!isLength(len)) return { fisher: out, trigger }
  const median = high.map((h, i) => h === null || low[i] === null ? null : (h + (low[i] as number)) / 2)
  const top = highest(median, len), bottom = lowest(median, len)
  let value = 0, previous = 0
  for (let i = 0; i < n; i++) {
    const m = median[i], hi = top[i], lo = bottom[i]
    if (m === null || hi === null || lo === null) continue
    const place = hi === lo ? 0 : (m - lo) / (hi - lo) - 0.5
    value = Math.max(-0.999, Math.min(0.999, 0.66 * place + 0.67 * value))
    const next = 0.5 * Math.log((1 + value) / (1 - value)) + 0.5 * previous
    out[i] = next
    trigger[i] = previous
    previous = next
  }
  return { fisher: out, trigger }
}

/** Choppiness index: 100 * log10(sum of true range over `len` / the range of the same bars) / log10(len); near 100 is sideways, near 0 a clean trend. */
export function choppiness (high: Series, low: Series, close: Series, len: number): Series {
  const out = nulls(high.length)
  if (!isLength(len) || len < 2) return out
  const travelled = sum(trueRange(high, low, close), len), top = highest(high, len), bottom = lowest(low, len)
  for (let i = 0; i < out.length; i++) {
    const total = travelled[i], hi = top[i], lo = bottom[i]
    if (total === null || hi === null || lo === null || hi <= lo || total <= 0) continue
    out[i] = 100 * Math.log10(total / (hi - lo)) / Math.log10(len)
  }
  return out
}

/** Coppock curve: a weighted moving average of the sum of a long and a short rate of change (percent). */
export function coppock (src: Series, longRoc: number, shortRoc: number, smooth: number): Series {
  const a = roc(src, longRoc), b = roc(src, shortRoc)
  return wma(a.map((v, i) => v === null || b[i] === null ? null : v + (b[i] as number)), smooth)
}

/** Balance of power: where the close sits against the open as a share of the bar's range, -1 to 1, smoothed by a simple average of `len` bars. A bar with no range has no reading. */
export function balanceOfPower (open: Series, high: Series, low: Series, close: Series, len: number): Series {
  const raw = open.map((o, i) => {
    const h = high[i], l = low[i], c = close[i]
    return o === null || h === null || l === null || c === null || h === l ? null : (c - o) / (h - l)
  })
  return len <= 1 ? raw : sma(raw, len)
}

/** Mass index: the sum over `sumLen` bars of the EMA of the high-low range divided by the EMA of that EMA; a reading above 27 then back under 26.5 is the classic reversal bulge. */
export function massIndex (high: Series, low: Series, emaLen: number, sumLen: number): Series {
  const range = high.map((h, i) => h === null || low[i] === null ? null : h - (low[i] as number))
  const single = ema(range, emaLen), double = ema(single, emaLen)
  return sum(single.map((v, i) => v === null || double[i] === null || double[i] === 0 ? null : v / (double[i] as number)), sumLen)
}

/** Chande momentum oscillator: 100 * (sum of gains - sum of losses) / (sum of both) over `len` bars, -100 to 100. */
export function chandeMomentum (src: Series, len: number): Series {
  const up = src.map((v, i) => { const p = i > 0 ? src[i - 1] : null; return v === null || p === null ? null : Math.max(v - p, 0) })
  const down = src.map((v, i) => { const p = i > 0 ? src[i - 1] : null; return v === null || p === null ? null : Math.max(p - v, 0) })
  const gains = sum(up, len), losses = sum(down, len)
  return gains.map((g, i) => {
    const l = losses[i]
    return g === null || l === null || g + l === 0 ? null : 100 * (g - l) / (g + l)
  })
}

/** Volume oscillator: the gap between a fast and a slow EMA of volume as a percent of the slow one. */
export function volumeOscillator (volume: Series, fast: number, slow: number): Series {
  const f = ema(volume, fast), s = ema(volume, slow)
  return volume.map((_, i) => f[i] === null || s[i] === null || s[i] === 0 ? null : 100 * ((f[i] as number) - (s[i] as number)) / (s[i] as number))
}

/** Elder ray: how far the high rises above (bull power) and the low sinks below (bear power) an EMA of the close. */
export function elderRay (high: Series, low: Series, close: Series, len: number): { bull: Series, bear: Series } {
  const mean = ema(close, len)
  return {
    bull: high.map((h, i) => h === null || mean[i] === null ? null : h - (mean[i] as number)),
    bear: low.map((l, i) => l === null || mean[i] === null ? null : l - (mean[i] as number))
  }
}

/** Accelerator oscillator: the awesome oscillator (fast minus slow SMA of the median price) minus its own `signal`-bar SMA. */
export function accelerator (high: Series, low: Series, fast: number, slow: number, signal: number): Series {
  const median = high.map((h, i) => h === null || low[i] === null ? null : (h + (low[i] as number)) / 2)
  const f = sma(median, fast), s = sma(median, slow)
  const awesome = median.map((_, i) => f[i] === null || s[i] === null ? null : (f[i] as number) - (s[i] as number))
  const base = sma(awesome, signal)
  return awesome.map((v, i) => v === null || base[i] === null ? null : v - (base[i] as number))
}

/** Know sure thing: four smoothed rates of change (percent) weighted 1 to 4, and a simple-average signal line. */
export function knowSureThing (src: Series, rocs: readonly [number, number, number, number], smooths: readonly [number, number, number, number], signal: number): { kst: Series, signal: Series } {
  const parts = rocs.map((length, k) => sma(roc(src, length), smooths[k]))
  const kst = src.map((_, i) => {
    let total = 0
    for (let k = 0; k < 4; k++) { const v = parts[k][i]; if (v === null) return null; total += (k + 1) * v }
    return total
  })
  return { kst, signal: sma(kst, signal) }
}

/** Ulcer index: the root mean square, over `len` bars, of how far the close sits below its highest close of the same window (percent); it measures the depth and length of drawdowns, not the swings up. */
export function ulcerIndex (src: Series, len: number): Series {
  const out = nulls(src.length)
  if (!isLength(len)) return out
  const top = highest(src, len)
  const drawdown = src.map((v, i) => {
    const h = top[i]
    return v === null || h === null || h === 0 ? null : 100 * (v - h) / h
  })
  // the drawdown of each bar is measured against the peak of the window ending at that bar, as TradingView's version does
  const squares = drawdown.map(v => v === null ? null : v * v)
  const mean = sma(squares, len)
  return mean.map(v => v === null ? null : Math.sqrt(v))
}

/** Relative vigor index: closes tend to end near their highs in an uptrend, so the smoothed (close - open) over the smoothed (high - low) leans positive; the signal is a 1-2-2-1 weighted average of it. */
export function relativeVigor (open: Series, high: Series, low: Series, close: Series, len: number): { rvi: Series, signal: Series } {
  const swma = (src: Series): Series => src.map((v, i) => {
    const a = src[i - 3], b = src[i - 2], c = src[i - 1]
    return v === null || a === undefined || b === undefined || c === undefined || a === null || b === null || c === null ? null : (a + 2 * b + 2 * c + v) / 6
  })
  const body = swma(close.map((c, i) => c === null || open[i] === null ? null : c - (open[i] as number)))
  const range = swma(high.map((h, i) => h === null || low[i] === null ? null : h - (low[i] as number)))
  const top = sma(body, len), bottom = sma(range, len)
  const rvi = top.map((v, i) => v === null || bottom[i] === null || bottom[i] === 0 ? null : v / (bottom[i] as number))
  return { rvi, signal: swma(rvi) }
}

/**
 * Connors RSI: the average of three readings, each 0 to 100: a short RSI of the close, an RSI of the up/down streak (consecutive
 * higher closes count +1, +2, ..., lower closes -1, -2, ..., an unchanged close resets to 0) and the percent rank of the latest
 * one-bar rate of change among the `rankLen` before it.
 */
export function connorsRsi (src: Series, rsiLen: number, streakLen: number, rankLen: number): Series {
  const n = src.length, out = nulls(n)
  if (!isLength(rankLen)) return out
  const streak = nulls(n)
  let run = 0
  for (let i = 1; i < n; i++) {
    const v = src[i], p = src[i - 1]
    if (v === null || p === null) { run = 0; continue }
    run = v > p ? (run > 0 ? run + 1 : 1) : v < p ? (run < 0 ? run - 1 : -1) : 0
    streak[i] = run
  }
  const price = rsi(src, rsiLen), streakRsi = rsi(streak, streakLen), change = roc(src, 1)
  for (let i = rankLen; i < n; i++) {
    const now = change[i], a = price[i], b = streakRsi[i]
    if (now === null || a === null || b === null) continue
    let below = 0, seen = 0
    for (let k = i - rankLen; k < i; k++) { const before = change[k]; if (before === null) continue; seen++; if (before <= now) below++ }
    if (seen === 0) continue
    out[i] = (a + b + 100 * below / seen) / 3
  }
  return out
}

/**
 * Squeeze momentum: `on` is 1 while the Bollinger bands sit inside the Keltner channel (volatility squeezed, a move is being
 * stored up) and null otherwise; `momentum` is the regression line, read at each bar, of how far the close sits from the middle of
 * the range between the `kcLen`-bar high/low midpoint and the close's simple average. The Keltner width is a simple average of the
 * true range.
 */
export function squeezeMomentum (high: Series, low: Series, close: Series, bbLen: number, bbMult: number, kcLen: number, kcMult: number): { momentum: Series, on: Series } {
  const n = close.length, on = nulls(n)
  if (!isLength(bbLen) || !isLength(kcLen)) return { momentum: nulls(n), on }
  const bbMid = sma(close, bbLen), bbDev = stdev(close, bbLen)
  const kcMid = sma(close, kcLen), kcRange = sma(trueRange(high, low, close), kcLen)
  for (let i = 0; i < n; i++) {
    const m = bbMid[i], d = bbDev[i], k = kcMid[i], r = kcRange[i]
    if (m === null || d === null || k === null || r === null) continue
    if (m - bbMult * d > k - kcMult * r && m + bbMult * d < k + kcMult * r) on[i] = 1
  }
  const top = highest(high, kcLen), bottom = lowest(low, kcLen)
  const offset = close.map((c, i) => {
    const hi = top[i], lo = bottom[i], k = kcMid[i]
    return c === null || hi === null || lo === null || k === null ? null : c - ((hi + lo) / 2 + k) / 2
  })
  return { momentum: linearRegression(offset, kcLen, 0).mid, on }
}
