// Written without JSX so the example needs no Solid compiler; `<SuperChart ... />` is the same call.
import { createComponent, createRoot, createSignal } from 'solid-js'
import { SuperChart, useWorkspaceEvent, type ChartWorkspace } from '@supersolutions/super-chart-solid'
import { createFeed, MARKETS } from '../_shared/feed'

const { datafeed } = createFeed()

createRoot(() => {
  const [ticker, setTicker] = createSignal(MARKETS[0]!.ticker)
  const [period, setPeriod] = createSignal('15m')
  const [theme, setTheme] = createSignal<'dark' | 'light'>('dark')
  const [workspace, setWorkspace] = createSignal<ChartWorkspace | null>(null, { ownedWrite: true })
  const app = document.getElementById('app')!
  const header = document.createElement('header'), box = document.createElement('div'), pre = document.createElement('pre')
  box.id = 'chart'
  const lines: string[] = []
  const note = (text: string): void => { lines.unshift(text); pre.textContent = lines.slice(0, 6).join('\n') }
  useWorkspaceEvent(workspace, 'loadResult', result => { note(`load: ${result.status}`) })

  const select = document.createElement('select')
  select.setAttribute('aria-label', 'Market')
  select.append(...MARKETS.map(m => Object.assign(document.createElement('option'), { textContent: m.ticker })))
  select.onchange = () => { setTicker(select.value) }
  const button = (text: string, run: () => void): HTMLButtonElement => Object.assign(document.createElement('button'), { textContent: text, onclick: run })
  let dispose: (() => void) | undefined
  header.append(select,
    ...['15m', '1h', '1D'].map(p => button(p, () => { setPeriod(p) })),
    button('theme', () => { setTheme(t => t === 'dark' ? 'light' : 'dark') }),
    button('remove', () => { dispose?.(); box.textContent = '' }))
  createRoot(end => {
    dispose = end
    box.append(createComponent(SuperChart, {
      datafeed,
      get symbol () { return MARKETS.find(m => m.ticker === ticker())! },
      get period () { return period() },
      get theme () { return theme() },
      ref: (ws: ChartWorkspace | null) => { setWorkspace(ws) },
      onMarketChange: event => { note(`market: ${event.requested.symbol.ticker} ${event.requested.period.text}`) },
      onDispose: () => { note('dispose') }
    }) as HTMLElement)
  })
  app.append(header, box, pre)
})
