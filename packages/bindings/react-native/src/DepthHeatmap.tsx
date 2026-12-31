// SPDX-License-Identifier: GPL-3.0-or-later
import * as React from 'react'
import { G, Path } from 'react-native-svg'
import type { DepthHeatmapFrame, DepthHeatmapOptions, DepthSnapshot } from '@supersolutions/super-chart-core'

export interface NativeDepthHeatmap {
  /** Ascending snapshots supplied by the host, in Unix milliseconds and one consistent size unit. */
  readonly snapshots: readonly DepthSnapshot[]
  readonly options?: DepthHeatmapOptions
  /** Weakest to strongest nonzero heat. Uses the default palette when empty. */
  readonly palette?: readonly string[]
}

const DEFAULT_PALETTE = ['#30274c', '#3c4c76', '#2e6f92', '#248c94', '#47a78a', '#9cc96e', '#efd66a']
const coordinate = (value: number): string => value.toFixed(2)

export const DepthHeatmap = React.memo(function DepthHeatmap ({ frame, palette }: {
  frame: DepthHeatmapFrame
  palette?: readonly string[]
}) {
  if (frame.status !== 'ready') return null
  const colors = palette?.length ? palette : DEFAULT_PALETTE
  const paths = Array.from({ length: colors.length }, () => '')
  for (let row = 0; row < frame.rows; row++) {
    const top = coordinate(frame.rowEdges[row])
    const bottom = coordinate(frame.rowEdges[row + 1])
    for (let col = 0; col < frame.columns; col++) {
      const intensity = frame.intensity[row * frame.columns + col]
      if (intensity <= 0) continue
      const band = Math.min(colors.length - 1, Math.floor(intensity * colors.length))
      const left = coordinate(frame.columnEdges[col])
      const right = coordinate(frame.columnEdges[col + 1])
      paths[band] += 'M' + left + ' ' + top + 'H' + right + 'V' + bottom + 'H' + left + 'Z'
    }
  }
  return <G>{paths.map((path, index) => path ? <Path key={index} d={path} fill={colors[index]} /> : null)}</G>
})
