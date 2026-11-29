// SPDX-License-Identifier: GPL-3.0-or-later
// Bars as CSV text, DOM-free: one row per bar, oldest first.

import type { MarketBar } from '@supersolutions/super-chart-core'

/** A column of an indicator's values, one per bar (the rows an indicator calculates, read by `key`). */
export interface CsvColumn { readonly header: string, readonly rows: readonly Readonly<Record<string, number | null>>[], readonly key: string }

const cell = (text: string): string => /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text

/**
 * `time` is ISO 8601 in UTC and `timestamp` the epoch in milliseconds; a bar without volume leaves the cell empty.
 * Extra columns (indicator values) follow the volume; a value an indicator has not calculated yet (its warm-up) is empty.
 */
export function barsToCsv (bars: readonly MarketBar[], columns: readonly CsvColumn[] = []): string {
  const rows = [['time', 'timestamp', 'open', 'high', 'low', 'close', 'volume', ...columns.map(column => cell(column.header))].join(',')]
  bars.forEach((bar, index) => {
    const when = Number.isFinite(bar.timestamp) && Math.abs(bar.timestamp) <= 8.64e15 ? new Date(bar.timestamp).toISOString() : ''
    const extra = columns.map(column => { const value = column.rows[index]?.[column.key]; return typeof value === 'number' && Number.isFinite(value) ? String(value) : '' })
    rows.push([when, bar.timestamp, bar.open, bar.high, bar.low, bar.close, bar.volume ?? '', ...extra].join(','))
  })
  return rows.join('\n') + '\n'
}
