import { ChartWorkspace, registerWorkspaceTheme, listLocales, WORKSPACE_PARTS } from '@supersolutions/super-chart-web'
import type { WorkspaceLayoutMode, WorkspaceIntervalControl, WorkspacePart } from '@supersolutions/super-chart-web'
import type { SymbolInfo, Period, Drawing } from '@supersolutions/super-chart-core'
import type { EngineAnnotationSpec } from '@supersolutions/super-chart-web/annotations'
import pkg from '../../packages/bindings/web/package.json'
import { createFeed, PERIODS, SYMBOLS } from '../_shared/feed'

/**
 * The playground: every public lever of the default workspace in one page, to try an unreleased build before it ships.
 * Nothing here is special to a product: it is the documented API (`ChartWorkspace`, `setTheme`, `setUi`, `ui.variables`).
 */
const feed = createFeed()
const chartHost = document.querySelector<HTMLElement>('#chart')!
const frame = document.querySelector<HTMLElement>('#frame')!
const controls = document.querySelector<HTMLElement>('#controls')!
const statusLine = document.querySelector<HTMLElement>('#status')!
document.querySelector('#version')!.textContent = `web ${pkg.version} (source)`

registerWorkspaceTheme('playground-gold', {
  extends: 'dark',
  chrome: { accent: '#f5a524', focus: '#f5a524', active: 'rgba(245, 165, 36, 0.16)' },
  render: { up: '#2ebd85', down: '#f6465d' }
})

interface State {
  symbol: SymbolInfo, period: Period, theme: string, locale: string, density: 'compact' | 'comfortable'
  layout: WorkspaceLayoutMode, intervals: WorkspaceIntervalControl, headless: boolean, hold: boolean
  parts: Partial<Record<WorkspacePart, boolean>>
  overrides: { accent: string | null, radius: number | null, height: number | null, font: number | null }
}
const state: State = {
  symbol: SYMBOLS[0], period: PERIODS[0], theme: 'dark', locale: 'en', density: 'compact', layout: 'auto', intervals: 'auto',
  headless: false, hold: true, parts: {}, overrides: { accent: null, radius: null, height: null, font: null }
}

let workspace!: ChartWorkspace
const root = (): HTMLElement | null => chartHost.querySelector<HTMLElement>('.sc-workspace')

function applyOverrides (): void {
  const element = root(); if (element === null) return
  const set = (name: string, value: string | null): void => { if (value === null) element.style.removeProperty(name); else element.style.setProperty(name, value) }
  set('--sc-accent', state.overrides.accent); set('--sc-focus', state.overrides.accent)
  set('--sc-radius', state.overrides.radius === null ? null : `${state.overrides.radius}px`)
  set('--sc-control-height', state.overrides.height === null ? null : `${state.overrides.height}px`)
  set('--sc-font-size', state.overrides.font === null ? null : `${state.overrides.font}px`)
}

function mount (): void {
  if (workspace !== undefined) { state.symbol = workspace.getSymbol(); state.period = workspace.getPeriod(); workspace.dispose() }
  workspace = new ChartWorkspace(chartHost, {
    datafeed: feed.datafeed, symbol: state.symbol, period: state.period, periods: PERIODS,
    theme: state.theme, locale: state.locale,
    ui: { density: state.density, layout: state.layout, intervals: state.intervals, headless: state.headless, parts: state.parts },
    chart: { indicators: [{ name: 'MA', params: [20] }, { name: 'VOL' }], drawByHolding: state.hold, render: { timeZone: 'UTC' } }
  })
  applyOverrides()
  // For the browser console and scripted checks: `chartWorkspace.chart.drawings`, `chartWorkspace.chart.setDrawingTool('rectangle')`.
  Object.assign(window, { chartWorkspace: workspace })
  workspace.on('loadResult', result => { statusLine.textContent = 'symbol' in result ? `${result.status}: ${result.symbol.ticker} ${result.period.text}` : 'by' in result ? `${result.status} by ${result.by.symbol.ticker} ${result.by.period.text}` : result.status })
  workspace.on('marketChange', change => { state.symbol = change.requested.symbol; state.period = change.requested.period; sync() })
  workspace.annotations.setDimming({ focus: focusState.dim, lead: focusState.lead })
  workspace.annotations.setDrawIn({ duration: focusState.duration, stagger: focusState.stagger })
  workspace.onAnnotationHover(hit => { hoverLine.textContent = hit === null ? 'Hover a mark on the chart.' : `Hovering ${hit.key}${hit.group !== undefined ? ` (step ${hit.group})` : ''}` })
}

// ---- small DOM helpers -------------------------------------------------------------------------------------------
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Array<Node | string>): HTMLElementTagNameMap[K] => {
  const node = Object.assign(document.createElement(tag), props); node.append(...children); return node
}
const group = (title: string, ...rows: Node[]): HTMLElement => { const set = el('fieldset', {}, el('legend', {}, title), ...rows); controls.append(set); return set }
const choice = <T extends string>(label: string, values: readonly T[], current: T, change: (value: T) => void): HTMLElement => {
  const select = el('select'); for (const value of values) select.append(el('option', { value, textContent: value }))
  select.value = current; select.addEventListener('change', () => { change(select.value as T) })
  return el('label', {}, label, select)
}
const toggle = (label: string, current: boolean, change: (value: boolean) => void): HTMLElement => {
  const box = el('input', { type: 'checkbox', checked: current }); box.addEventListener('change', () => { change(box.checked) })
  return el('label', {}, label, box)
}
const button = (label: string, run: () => void): HTMLButtonElement => { const b = el('button', { type: 'button', textContent: label }); b.addEventListener('click', run); return b }
const range = (label: string, min: number, max: number, current: number, change: (value: number) => void): HTMLElement => {
  const input = el('input', { type: 'range', min: String(min), max: String(max), value: String(current) }); input.addEventListener('input', () => { change(Number(input.value)) })
  return el('label', {}, label, input)
}

// ---- controls ------------------------------------------------------------------------------------------------------
let symbolSelect: HTMLSelectElement
function sync (): void { if (symbolSelect !== undefined) symbolSelect.value = state.symbol.ticker }

symbolSelect = el('select'); for (const s of SYMBOLS) symbolSelect.append(el('option', { value: s.ticker, textContent: `${s.ticker}: ${s.name}` }))
symbolSelect.addEventListener('change', () => { const next = SYMBOLS.find(s => s.ticker === symbolSelect.value); if (next !== undefined) void workspace.setSymbol(next) })
group('Market',
  el('label', {}, 'Symbol', symbolSelect),
  el('div', { className: 'row' }, ...PERIODS.map(p => button(p.text, () => { void workspace.setPeriod(p) }))),
  toggle('Live ticks', true, value => { feed.setLive(value) }),
  el('div', { className: 'row' }, button('Replay from here', () => { if (!workspace.startReplay()) statusLine.textContent = 'Replay needs loaded bars' }), button('Reload', () => { void workspace.reload() }))
)

group('Look',
  choice('Theme', ['dark', 'light', 'playground-gold'], state.theme, value => { state.theme = value; workspace.setTheme(value); applyOverrides() }),
  choice('Language', listLocales() as readonly string[], state.locale, value => { state.locale = value; workspace.setLocale(value) }),
  choice('Density', ['compact', 'comfortable'] as const, state.density, value => { state.density = value; mount() }),
  choice('Layout', ['auto', 'regular', 'compact', 'narrow'] as const, state.layout, value => { state.layout = value; workspace.setUi({ layout: value }) }),
  choice('Intervals', ['auto', 'bar', 'select'] as const, state.intervals, value => { state.intervals = value; workspace.setUi({ intervals: value }) }),
  toggle('Headless (canvas only)', state.headless, value => { state.headless = value; workspace.setUi({ headless: value }) })
)

group('Width', el('div', { className: 'row' },
  button('Desktop', () => { frame.style.width = '' }), button('Tablet 768', () => { frame.style.width = '768px' }),
  button('Phone 390', () => { frame.style.width = '390px' }), button('Small 320', () => { frame.style.width = '320px' })
), el('small', {}, 'The layout follows the chart’s own width, not the window’s.'))

group('Parts (ui.parts)', ...WORKSPACE_PARTS.map(part => toggle(part, true, value => {
  state.parts = { ...state.parts, [part]: value }; workspace.setUi({ parts: { [part]: value } })
})))

group('Overrides (ui.variables)',
  el('label', {}, '--sc-accent', Object.assign(el('input', { type: 'color', value: '#5b45d6' }), {
    oninput (this: HTMLInputElement) { state.overrides.accent = this.value; applyOverrides() }
  })),
  range('--sc-radius', 0, 16, 6, value => { state.overrides.radius = value; applyOverrides() }),
  range('--sc-control-height', 24, 44, 32, value => { state.overrides.height = value; applyOverrides() }),
  range('--sc-font-size', 11, 16, 13, value => { state.overrides.font = value; applyOverrides() }),
  button('Reset overrides', () => { state.overrides = { accent: null, radius: null, height: null, font: null }; applyOverrides() })
)

const barPoint = (offset: number, key: 'high' | 'low' | 'close'): { timestamp: number, price: number } => {
  const bars = workspace.getBars(), item = bars[Math.max(0, bars.length - 1 - offset)]
  return { timestamp: item.timestamp, price: item[key] }
}
function drawSamples (): void {
  const stamp = Date.now().toString(36)
  const samples: Array<Pick<Drawing, 'type' | 'anchors'>> = [
    { type: 'trend-line', anchors: [barPoint(80, 'low'), barPoint(30, 'high')] },
    { type: 'fibonacci', anchors: [barPoint(70, 'low'), barPoint(20, 'high')] },
    { type: 'rectangle', anchors: [barPoint(45, 'high'), barPoint(15, 'low')] },
    { type: 'horizontal', anchors: [barPoint(0, 'close')] },
    { type: 'parallel-channel', anchors: [barPoint(60, 'low'), barPoint(25, 'low'), barPoint(60, 'high')] }
  ]
  samples.forEach((sample, index) => { try { workspace.chart.drawings.add({ id: `sample-${stamp}-${index}`, ...sample }) } catch (error) { statusLine.textContent = String(error) } })
}
group('Drawings and indicators',
  el('div', { className: 'row' }, button('Draw samples', drawSamples), button('Clear drawings', () => { workspace.chart.drawings.clear() }),
    button('Undo', () => { workspace.chart.drawings.undo() })),
  toggle('Hold to draw', state.hold, value => { state.hold = value; workspace.chart.setDrawByHolding(value) }),
  el('div', { className: 'row' }, ...['EMA', 'BOLL', 'RSI', 'MACD'].map(name => button(`+ ${name}`, () => {
    try { workspace.chart.addIndicator({ name }) } catch (error) { statusLine.textContent = `${name}: ${String(error instanceof Error ? error.message : error)} (load the packs first)` }
  }))),
  button('Load every indicator pack', () => {
    void import('@supersolutions/super-chart-core/indicators').then(pack => {
      for (const definition of pack.TECHNICAL_INDICATOR_DEFINITIONS) workspace.registerIndicator(definition)
      statusLine.textContent = 'Indicator packs registered: open Indicators in the chart'
    })
  })
)

// ---- agent marks and focus ---------------------------------------------------------------------------------------
// A crowded analysis in four steps (each a `group`), the way an agent leaves it. Hover a mark or its label on the chart, or a
// phrase in the answer below: that step lights up and the rest dims. "Draw step by step" lets the newest step lead.
const AGENT_LAYER = 'agent'
const STEPS = [
  { group: 'structure', title: 'Step 1 · structure' },
  { group: 'blocks', title: 'Step 2 · order blocks' },
  { group: 'trend', title: 'Step 3 · trend' },
  { group: 'plan', title: 'Step 4 · plan' }
] as const
const focusState = { dim: 0.22, lead: 0.55, duration: 560, stagger: 160 }
let stepTimers: number[] = []
function agentMarks (): EngineAnnotationSpec[] {
  const bars = workspace.getBars()
  if (bars.length < 90) return []
  const at = (offset: number) => bars[Math.max(0, bars.length - 1 - offset)]
  const recent = bars.slice(-90)
  const high = Math.max(...recent.map(b => b.high)), low = Math.min(...recent.map(b => b.low))
  const span = high - low, last = at(0).close, first = at(89).timestamp
  const p = (fraction: number): number => low + span * fraction
  const t = (offset: number): number => at(offset).timestamp
  return [
    { key: 'range-high', group: 'structure', kind: 'level', anchors: [{ time: first, price: high }], tone: 'bear', text: 'Range high' },
    { key: 'lower-high', group: 'structure', kind: 'level', anchors: [{ time: first, price: p(0.78) }], tone: 'bear', text: 'Lower high' },
    { key: 'lower-low', group: 'structure', kind: 'level', anchors: [{ time: first, price: p(0.12) }], tone: 'bull', text: 'Lower low' },
    { key: 'eqh', group: 'structure', kind: 'zone', anchors: [{ time: t(70), price: p(0.74) }, { time: t(40), price: p(0.7) }], tone: 'neutral', text: 'EQH' },
    { key: 'ob-bear', group: 'blocks', kind: 'zone', anchors: [{ time: t(55), price: p(0.66) }, { time: t(5), price: p(0.5) }], tone: 'bear', text: 'OB↓' },
    { key: 'ob-bull', group: 'blocks', kind: 'zone', anchors: [{ time: t(30), price: p(0.36) }, { time: t(2), price: p(0.22) }], tone: 'bull', text: 'OB↑' },
    { key: 'trend', group: 'trend', kind: 'trend', anchors: [{ time: t(85), price: p(0.95) }, { time: t(20), price: p(0.45) }], params: { extend: 'right' }, tone: 'accent', text: 'Falling trend' },
    { key: 'swing', group: 'trend', kind: 'marker', anchors: [{ time: t(48), price: at(48).high }], tone: 'accent', text: 'Swing high' },
    { key: 'entry', group: 'plan', kind: 'zone', anchors: [{ time: t(12), price: p(0.6) }, { time: t(0), price: p(0.56) }], tone: 'accent', text: 'Entry' },
    { key: 'stop', group: 'plan', kind: 'level', anchors: [{ time: first, price: p(0.8) }], tone: 'bear', text: 'Stop' },
    { key: 't1', group: 'plan', kind: 'level', anchors: [{ time: first, price: Math.min(last, p(0.4)) }], tone: 'bull', text: 'T1' },
    { key: 't2', group: 'plan', kind: 'level', anchors: [{ time: first, price: p(0.14) }], tone: 'bull', text: 'T2' }
  ]
}
function showAgentMarks (groups: readonly string[] | null = null): void {
  const marks = agentMarks()
  if (marks.length === 0) { statusLine.textContent = 'Agent marks need 90 loaded bars'; return }
  const result = workspace.annotations.setAnnotations(AGENT_LAYER, groups === null ? marks : marks.filter(mark => groups.includes(mark.group!)), { animate: true })
  if (result.rejected.length > 0) statusLine.textContent = `rejected: ${result.rejected.map(r => `${r.key} ${r.code}`).join(', ')}`
}
function drawStepByStep (): void {
  for (const timer of stepTimers) window.clearTimeout(timer)
  workspace.annotations.clearAnnotations(AGENT_LAYER)
  stepTimers = STEPS.map((step, index) => window.setTimeout(() => {
    showAgentMarks(STEPS.slice(0, index + 1).map(s => s.group))
    workspace.annotations.setLeadGroup(step.group, AGENT_LAYER)
  }, index * 1400))
  // The run settles: every step reads alike again.
  stepTimers.push(window.setTimeout(() => { workspace.annotations.setLeadGroup(null) }, STEPS.length * 1400 + 1200))
}
const pointAt = (target: Parameters<typeof workspace.annotations.setEmphasis>[0]) => (): void => { workspace.annotations.setEmphasis(target, AGENT_LAYER) }
const phrase = (text: string, enter: () => void): HTMLElement => {
  const span = el('a', { href: '#', textContent: text, className: 'ref' })
  span.addEventListener('pointerenter', enter); span.addEventListener('focus', enter)
  const leave = (): void => { workspace.annotations.setEmphasis(null); workspace.annotations.setRangeHighlight(null) }
  span.addEventListener('pointerleave', leave); span.addEventListener('blur', leave)
  span.addEventListener('click', event => { event.preventDefault() })
  return span
}
const lastBars = (count: number): { from: number, to: number } => { const bars = workspace.getBars(); return { from: bars[Math.max(0, bars.length - count)].timestamp, to: bars[bars.length - 1].timestamp } }
const hoverLine = el('small', { textContent: 'Hover a mark on the chart.' })
group('Agent marks (focus)',
  el('div', { className: 'row' }, button('Show all marks', () => { workspace.annotations.clearAnnotations(AGENT_LAYER); showAgentMarks() }), button('Draw step by step', drawStepByStep),
    button('Clear', () => { for (const timer of stepTimers) window.clearTimeout(timer); workspace.annotations.setLeadGroup(null); workspace.annotations.clearAnnotations(AGENT_LAYER) })),
  el('p', { className: 'answer' },
    'Price is making ', phrase('lower highs and lower lows', pointAt({ groups: ['structure'] })), ' under the ', phrase('range high', pointAt(['range-high'])),
    '. Sellers defended the ', phrase('bearish order block', pointAt(['ob-bear'])), ' twice, and the ', phrase('falling trend', pointAt({ groups: ['trend'] })),
    ' still caps every bounce. ', phrase('The last 20 bars', () => { workspace.annotations.setRangeHighlight(lastBars(20)) }), ' stayed inside the range. Scenario: a short from the ',
    phrase('entry zone', pointAt(['entry'])), ' with the ', phrase('plan', pointAt({ groups: ['plan'] })), ' (stop above the lower high, T1 and T2 below).'),
  range('Others while focused (%)', 0, 100, focusState.dim * 100, value => { focusState.dim = value / 100; workspace.annotations.setDimming({ focus: focusState.dim }) }),
  range('Older steps while drawing (%)', 0, 100, focusState.lead * 100, value => { focusState.lead = value / 100; workspace.annotations.setDimming({ lead: focusState.lead }) }),
  range('Draw-in per mark (ms)', 0, 1500, focusState.duration, value => { focusState.duration = value; workspace.annotations.setDrawIn({ duration: value }) }),
  range('Gap between marks (ms)', 0, 600, focusState.stagger, value => { focusState.stagger = value; workspace.annotations.setDrawIn({ stagger: value }) }),
  hoverLine
)

// ---- release checklist and the error counter -----------------------------------------------------------------------
const CHECKS = [
  'Dark and light themes look right; the gold preset recolours accent and candles',
  'Left rail: group button arms a tool, the arrow opens the flyout, Escape closes it',
  'Draw a trend line, a rectangle and a brush stroke; the stroke is smooth and has no dots',
  'Select a drawing: the floating toolbar appears; change colour, width and dash; lock disables editing; Clone and Delete work',
  'Scroll vertically to zoom, then sideways to pan, and back: no sticking; drag the chart far left: history keeps loading ahead',
  'Position long and short place with one click; box tools have eight handles; two-point tools also work click, move, click',
  'Magnet and Keep drawing work; Remove all is one undo step',
  'Every timeframe loads; EMPTY shows no data; BROKEN shows an error with Retry',
  'Phone 390 and Small 320: no horizontal scroll, controls reachable',
  'Replay starts, steps and exits',
  'Indicators: add EMA, BOLL, RSI, MACD; remove one',
  'Agent marks: hovering a mark, its label or a phrase lights that step and dims the rest; step by step lets the newest lead',
  'Overrides (accent, radius, height, font size) change the chrome and reset cleanly',
  'The error counter below stays at 0 through all of the above'
]
const storageKey = `super-chart-playground:${pkg.version}`
const done = ((): boolean[] => { try { return JSON.parse(localStorage.getItem(storageKey) ?? '[]') as boolean[] } catch { return [] } })()
const errors = el('span', { id: 'errors', textContent: '0' }); errors.dataset.n = '0'
let errorCount = 0
const countError = (): void => { errorCount++; errors.textContent = String(errorCount); errors.dataset.n = String(errorCount) }
window.addEventListener('error', countError); window.addEventListener('unhandledrejection', countError)
const nativeError = console.error.bind(console)
console.error = (...args: unknown[]) => { countError(); nativeError(...args) }
group('Release check (before publishing)',
  ...CHECKS.map((text, index) => {
    const box = el('input', { type: 'checkbox', checked: done[index] === true })
    box.addEventListener('change', () => { done[index] = box.checked; try { localStorage.setItem(storageKey, JSON.stringify(done)) } catch { /* private mode: the list still works */ } })
    return el('label', { className: 'check' }, box, text)
  }),
  el('div', {}, 'Errors seen: ', errors)
)

mount(); sync()
Object.assign(window, { workspace: () => workspace })
