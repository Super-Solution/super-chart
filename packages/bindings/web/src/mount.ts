// What a framework component needs: hand it the current props and it keeps one workspace in step with them.
import { periodKey, parsePeriod, symbolKey, type Period, type WorkspaceEvents } from '@supersolutions/super-chart-core'
import { ChartWorkspace, type ChartWorkspaceOptions } from './workspace'
import type { AnnotationIntentEvent } from './annotations'
import type { WorkspaceThemeName } from './theme'

/** The events a mounted chart reports, under the names the framework components use. */
export interface SuperChartHandlers {
  /** Called once per created chart, with the workspace to drive imperatively. */
  onReady?: (workspace: ChartWorkspace) => void
  /** Called when the chart is about to be disposed (unmount, or a new `datafeed`). The workspace is still usable. */
  onDispose?: (workspace: ChartWorkspace) => void
  onMarketChange?: (event: WorkspaceEvents['marketChange']) => void
  onLoadState?: (event: WorkspaceEvents['loadState']) => void
  onLoadResult?: (event: WorkspaceEvents['loadResult']) => void
  onDataChange?: (event: WorkspaceEvents['dataChange']) => void
  onReplayChange?: (event: WorkspaceEvents['replayChange']) => void
  /** The shown market's drawings changed: `origin` tells the person's own edit from `importDrawings()`. */
  onDrawingsChange?: (event: WorkspaceEvents['drawingsChange']) => void
  /** The person dragged a `draggable` annotation level. A request only: validate it, then write the new price yourself. */
  onAnnotationIntent?: (event: AnnotationIntentEvent) => void
}

/** The workspace options, the handlers, and `period` also as text such as `15m`. */
export interface MountSuperChartProps extends Omit<ChartWorkspaceOptions, 'period'>, SuperChartHandlers {
  period: Period | string
}

export interface SuperChartMount {
  /** The current workspace; a new one after a new `datafeed`. */
  readonly workspace: ChartWorkspace
  /**
   * The props as they are now. `symbol` and `period` (compared by value), `theme`, `locale` and `ui` update the chart;
   * a new `datafeed` mounts a new one; handlers are read when they fire; everything else is read once per chart.
   */
  update: (props: MountSuperChartProps) => void
  destroy: () => void
}

const HANDLERS = ['onReady', 'onDispose', 'onMarketChange', 'onLoadState', 'onLoadResult', 'onDataChange', 'onReplayChange', 'onDrawingsChange', 'onAnnotationIntent'] as const
const EVENTS = [['marketChange', 'onMarketChange'], ['loadState', 'onLoadState'], ['loadResult', 'onLoadResult'], ['dataChange', 'onDataChange'], ['replayChange', 'onReplayChange'], ['drawingsChange', 'onDrawingsChange']] as const

/** A string is looked up in `periods`, else parsed (`15m`, `1D`, `60`) and labelled as typed. */
function resolvePeriod (period: Period | string, periods: readonly Period[] | undefined): Period {
  if (typeof period !== 'string') return period
  const known = periods?.find(item => item.text === period)
  if (known !== undefined) return known
  const parsed = parsePeriod(period)
  if (parsed === null) throw new TypeError(`Unknown period ${JSON.stringify(period)}`)
  return { ...parsed, text: period }
}

const marketKey = (props: MountSuperChartProps): string => `${symbolKey(props.symbol)}|${typeof props.period === 'string' ? props.period : periodKey(props.period)}`
const uiKey = (props: MountSuperChartProps): string => props.ui === undefined ? '' : JSON.stringify(props.ui)

/**
 * Mounts a `ChartWorkspace` that follows a component's props. The Vue, Svelte and Solid bindings are this and nothing
 * else. `changed` hears which workspace is current, `null` while there is none.
 */
export function mountSuperChart (element: HTMLElement, initial: MountSuperChartProps, changed?: (workspace: ChartWorkspace | null) => void): SuperChartMount {
  let latest = { ...initial }
  let workspace: ChartWorkspace
  let stops: Array<() => void> = []
  let market = ''
  let ui = ''

  const create = (): void => {
    const options: Record<string, unknown> = { ...latest, period: resolvePeriod(latest.period, latest.periods) }
    for (const key of HANDLERS) delete options[key]
    market = marketKey(latest); ui = uiKey(latest)
    const created = new ChartWorkspace(element, options as unknown as ChartWorkspaceOptions)
    workspace = created
    stops = EVENTS.map(([type, handler]) => created.on(type, event => { (latest[handler] as ((value: typeof event) => void) | undefined)?.(event) }))
    stops.push(created.onAnnotationIntent(event => { latest.onAnnotationIntent?.(event) }))
    changed?.(created)
    latest.onReady?.(created)
  }
  const dispose = (): void => {
    try { latest.onDispose?.(workspace) } finally {
      for (const stop of stops) stop()
      changed?.(null)
      workspace.dispose()
    }
  }

  create()
  return {
    get workspace () { return workspace },
    update (props) {
      const datafeed = latest.datafeed
      latest = { ...props }
      if (latest.datafeed !== datafeed) {
        dispose()
        create()
        return
      }
      const nextMarket = marketKey(latest)
      if (nextMarket !== market) {
        market = nextMarket
        // A superseded request resolves as `superseded`; a failed one is reported through onLoadResult.
        void workspace.setMarket(latest.symbol, latest.period)
      }
      const theme = latest.theme as WorkspaceThemeName | undefined
      if (theme !== undefined && workspace.getTheme() !== theme) workspace.setTheme(theme)
      const locale = latest.locale
      if (locale !== undefined && workspace.getLocale().toLowerCase() !== locale.trim().toLowerCase().replace(/_/g, '-')) workspace.setLocale(locale)
      const nextUi = uiKey(latest)
      if (latest.ui !== undefined && nextUi !== ui) {
        ui = nextUi
        workspace.setUi(latest.ui)
      }
    },
    destroy: dispose
  }
}
