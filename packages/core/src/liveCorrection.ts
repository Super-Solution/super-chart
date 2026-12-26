// SPDX-License-Identifier: GPL-3.0-or-later
// Which closed bars a live update may still correct, shared by the series, the loader, replay and the derived styles.
import type { MarketBar } from './types'

/**
 * How many closed bars before the newest one a live update may still correct. An exchange's final high, low and close
 * for a bar can arrive after the next bar has opened; anything older than this is treated as a stale message and ignored.
 */
export const LIVE_CORRECTION_BARS = 2

/** The same bar with the same values (a polling feed sends bars it has already sent). */
export function sameBarValues (a: MarketBar, b: MarketBar): boolean {
  return a.timestamp === b.timestamp && a.open === b.open && a.high === b.high && a.low === b.low && a.close === b.close && a.volume === b.volume && a.turnover === b.turnover
}

/** The index of the bar a live update with an older timestamp corrects, or -1 when it names none within reach. */
export function correctionIndex (bars: readonly MarketBar[], timestamp: number): number {
  for (let i = bars.length - 2; i >= Math.max(0, bars.length - 1 - LIVE_CORRECTION_BARS); i--) if (bars[i].timestamp === timestamp) return i
  return -1
}
