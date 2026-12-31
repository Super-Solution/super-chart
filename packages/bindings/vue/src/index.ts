/** Vue binding for the Super Chart workspace. The chart itself lives in `@supersolutions/super-chart-web`. */
import {
  camelize, defineComponent, h, isProxy, onBeforeUnmount, onMounted, onScopeDispose, onUpdated, shallowRef, toRaw, toValue, useTemplateRef, watch,
  type DefineSetupFnComponent, type HTMLAttributes, type MaybeRefOrGetter
} from 'vue'
import { mountSuperChart, type ChartWorkspace, type MountSuperChartProps, type SuperChartMount, type WorkspaceEvents } from '@supersolutions/super-chart-web'

export type { ChartWorkspace, ChartWorkspaceOptions, MountSuperChartProps, SuperChartHandlers, WorkspaceEvents } from '@supersolutions/super-chart-web'

export type SuperChartProps = MountSuperChartProps & Pick<HTMLAttributes, 'class' | 'style' | 'id'>
/** What a template ref on `<SuperChart>` gives you: `chart.value?.workspace`. `null` until mounted. */
export interface SuperChartExposed { readonly workspace: ChartWorkspace | null }

/** Options that are on when written without a value. */
const FLAGS: ReadonlySet<string> = new Set(['contextMenu'])
const ON_ELEMENT = /^(class|style|id|data-.*|aria-.*)$/
/** Compared by value, so a copy per render is safe and a change deep inside a reactive object is seen. */
const BY_VALUE: ReadonlySet<string> = new Set(['symbol', 'period', 'ui'])

function plain (value: unknown): unknown {
  if (Array.isArray(value)) return value.map(plain)
  if (value !== null && typeof value === 'object' && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, plain(item)]))
  }
  return isProxy(value) ? toRaw(value) : value
}

/**
 * `<SuperChart :datafeed="datafeed" :symbol="symbol" period="15m" />`. Props are the workspace options and `@market-change`
 * and friends are its events. It draws in the browser; the server renders an empty `div`.
 */
export const SuperChart = /* @__PURE__ */ defineComponent({
  name: 'SuperChart',
  inheritAttrs: false,
  setup (_, { attrs, expose }) {
    const host = useTemplateRef<HTMLElement>('host')
    const workspace = shallowRef<ChartWorkspace | null>(null)
    let mounted: SuperChartMount | undefined
    let latest = {} as MountSuperChartProps

    const read = (): Record<string, unknown> => {
      const options: Record<string, unknown> = {}
      const element: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(attrs)) {
        if (ON_ELEMENT.test(key)) { element[key] = value; continue }
        const option = camelize(key)
        options[option] = value === '' && FLAGS.has(option) ? true : BY_VALUE.has(option) ? plain(value) : toRaw(value)
      }
      latest = options as unknown as MountSuperChartProps
      return element
    }

    onMounted(() => { mounted = mountSuperChart(host.value!, latest, current => { workspace.value = current }) })
    onUpdated(() => mounted?.update(latest))
    onBeforeUnmount(() => { mounted?.destroy(); mounted = undefined })
    expose({ get workspace () { return workspace.value } })

    // Reading the props while rendering is what makes a change to them render, and so update, again.
    return () => {
      const element = read()
      return h('div', { ...element, ref: 'host', style: [{ width: '100%', height: '100%', minHeight: 0 }, element['style'] as HTMLAttributes['style']] })
    }
  }
}) as unknown as DefineSetupFnComponent<SuperChartProps>

/**
 * Subscribe to a workspace event: `useWorkspaceEvent(() => chart.value?.workspace, 'loadResult', listener)`. It follows
 * the workspace (a new `datafeed` makes a new one) and ends with the component.
 */
export function useWorkspaceEvent<K extends keyof WorkspaceEvents> (workspace: MaybeRefOrGetter<ChartWorkspace | null | undefined>, type: K, listener: (event: WorkspaceEvents[K]) => void): void {
  let stop: (() => void) | undefined
  watch(() => toValue(workspace), current => {
    stop?.()
    stop = current?.on(type, event => { listener(event) })
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(() => stop?.())
}
