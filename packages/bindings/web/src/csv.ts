// SPDX-License-Identifier: GPL-3.0-or-later
// Bars as CSV text, DOM-free: one row per bar, oldest first.

import type { MarketBar } from '@supersolutions/super-chart-core'

/** `time` is ISO 8601 in UTC and `timestamp` the epoch in milliseconds; a bar without volume leaves the cell empty. */
export function barsToCsv (bars: readonly MarketBar[]): string {
  const rows = ['time,timestamp,open,high,low,close,volume']
  for (const bar of bars) {
    const when = Number.isFinite(bar.timestamp) && Math.abs(bar.timestamp) <= 8.64e15 ? new Date(bar.timestamp).toISOString() : ''
    rows.push([when, bar.timestamp, bar.open, bar.high, bar.low, bar.close, bar.volume ?? ''].join(','))
  }
  return rows.join('\n') + '\n'
}
