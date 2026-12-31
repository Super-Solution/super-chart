import type { Component } from 'svelte'
import type { ChartWorkspace, MountSuperChartProps } from '@supersolutions/super-chart-web'

export type SuperChartProps = MountSuperChartProps & {
  class?: string
  style?: string
  /** `bind:workspace` gives you the chart itself; `null` until mounted. */
  workspace?: ChartWorkspace | null
}

declare const SuperChart: Component<SuperChartProps, {}, 'workspace'>
export default SuperChart
