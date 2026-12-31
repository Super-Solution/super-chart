import { createApp, defineComponent, h, shallowRef } from 'vue'
import { SuperChart, useWorkspaceEvent, type SuperChartExposed } from '@supersolutions/super-chart-vue'
import { createFeed, MARKETS } from '../_shared/feed'

// One feed for the whole app: a new feed object would be a new data source, and the chart would mount again.
const { datafeed } = createFeed()

const App = defineComponent(() => {
  const ticker = shallowRef(MARKETS[0]!.ticker)
  const period = shallowRef('15m')
  const theme = shallowRef<'dark' | 'light'>('dark')
  const shown = shallowRef(true)
  const log = shallowRef<string[]>([])
  const chart = shallowRef<SuperChartExposed | null>(null)
  const note = (text: string): void => { log.value = [text, ...log.value].slice(0, 6) }
  useWorkspaceEvent(() => chart.value?.workspace, 'loadResult', result => { note(`load: ${result.status}`) })

  return () => [
    h('header', [
      h('select', { 'aria-label': 'Market', value: ticker.value, onChange: (e: Event) => { ticker.value = (e.target as HTMLSelectElement).value } }, MARKETS.map(m => h('option', m.ticker))),
      ...['15m', '1h', '1D'].map(p => h('button', { onClick: () => { period.value = p } }, p)),
      h('button', { onClick: () => { theme.value = theme.value === 'dark' ? 'light' : 'dark' } }, 'theme'),
      h('button', { onClick: () => { shown.value = !shown.value } }, 'remove')
    ]),
    h('div', { id: 'chart' }, shown.value
      ? [h(SuperChart, {
          ref: chart,
          datafeed,
          symbol: MARKETS.find(m => m.ticker === ticker.value)!,
          period: period.value,
          theme: theme.value,
          onMarketChange: event => { note(`market: ${event.requested.symbol.ticker} ${event.requested.period.text}`) },
          onDispose: () => { note('dispose') }
        })]
      : []),
    h('pre', log.value.join('\n'))
  ]
})

createApp(App).mount('#app')
