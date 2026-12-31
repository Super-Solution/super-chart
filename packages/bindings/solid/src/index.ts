/** Solid binding for the Super Chart workspace. The chart itself lives in `@supersolutions/super-chart-web`. */
import { createEffect, onCleanup } from 'solid-js'
import { mountSuperChart, type ChartWorkspace, type MountSuperChartProps, type SuperChartMount, type WorkspaceEvents } from '@supersolutions/super-chart-web'

export type { ChartWorkspace, ChartWorkspaceOptions, MountSuperChartProps, SuperChartHandlers, WorkspaceEvents } from '@supersolutions/super-chart-web'

export type SuperChartProps = MountSuperChartProps & {
  class?: string
  /** CSS text, or properties by their CSS names: `{ height: '520px' }`. */
  style?: string | Record<string, string>
  /** Called with the workspace once it is mounted (again after a new `datafeed`), and with `null` when it goes. */
  ref?: (workspace: ChartWorkspace | null) => void
}

/** `<SuperChart datafeed={datafeed} symbol={symbol()} period="15m" />`. It draws in the browser only. */
export function SuperChart (props: SuperChartProps): HTMLElement | null {
  if (typeof document === 'undefined') return null
  const element = document.createElement('div')
  let mounted: SuperChartMount | undefined
  let tell: SuperChartProps['ref']
  let styled: string[] = []
  element.style.cssText = 'width:100%;height:100%;min-height:0'

  createEffect(
    // Every prop is read here (and a store's symbol and period field by field), so a change to any of them is seen.
    () => ({ ...props, symbol: { ...props.symbol }, period: typeof props.period === 'string' ? props.period : { ...props.period } }),
    ({ ref, class: name, style, ...rest }) => {
      element.className = name ?? ''
      for (const key of styled) element.style.removeProperty(key)
      styled = []
      if (typeof style === 'string') element.style.cssText = `width:100%;height:100%;min-height:0;${style}`
      else for (const [key, value] of Object.entries(style ?? {})) { element.style.setProperty(key, value); styled.push(key) }
      tell = ref
      if (mounted !== undefined) mounted.update(rest)
      else mounted = mountSuperChart(element, rest, workspace => { tell?.(workspace) })
    }
  )
  onCleanup(() => mounted?.destroy())
  return element
}

/**
 * Subscribe to a workspace event: `useWorkspaceEvent(workspace, 'loadResult', listener)`, where `workspace` is an
 * accessor. It follows the workspace and ends with the component.
 */
export function useWorkspaceEvent<K extends keyof WorkspaceEvents> (workspace: () => ChartWorkspace | null | undefined, type: K, listener: (event: WorkspaceEvents[K]) => void): void {
  createEffect(() => workspace(), current => current?.on(type, event => { listener(event) }))
}
