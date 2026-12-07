// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The chart settings dialog, opened by double-clicking the plot (TradingView's way in). Settings are grouped in tabs
 * (Symbol, Status line, Scales and lines, Canvas), take effect while they are edited so the chart shows the result
 * behind the dialog, and Ok keeps them while Cancel (or Escape) puts every one back. Colours are `#rrggbb`.
 */
import type { EngineRenderOptions } from '@supersolutions/super-chart-core'
import { colors as themeColors } from './tokens'

const HEX_COLOR = /^#[0-9a-f]{6}$/i
const PARTS = ['body', 'border', 'wick'] as const
type Part = typeof PARTS[number]
interface PartColors { up?: string, down?: string }
const TABS = ['symbol', 'status', 'scales', 'canvas'] as const
type Tab = typeof TABS[number]

/** Every render option the dialog edits; Cancel restores exactly these. */
const MANAGED = ['up', 'down', 'candleParts', 'colorByPreviousClose', 'highLowPins', 'highLowLines', 'averageLine', 'lastPrice', 'legend', 'gridLines', 'watermark', 'background', 'grid', 'crosshair', 'text'] as const satisfies ReadonlyArray<keyof EngineRenderOptions>

export interface SettingsDialogHost {
  readonly doc: Document
  t (key: string, params?: Readonly<Record<string, string | number>>): string
  render (): EngineRenderOptions
  /** Apply render options (an unset key goes back to the theme's). Returns false when the chart refused them. */
  patch (options: EngineRenderOptions): boolean
  /** Show or hide the symbol watermark. */
  setWatermark (visible: boolean): void
  /** Put the theme's own colours and the default switches back. */
  reset (): void
}

export interface SettingsDialog {
  readonly element: HTMLElement
  readonly isOpen: boolean
  open (tab?: Tab): void
  /** Close it; `keep` false puts the settings back as they were when it opened. */
  close (keep: boolean): void
  /** Build the text again, after the language changed. */
  refresh (): void
  dispose (): void
}

export function createSettingsDialog (host: SettingsDialogHost): SettingsDialog {
  const doc = host.doc
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] => {
    const node = doc.createElement(tag); if (className !== undefined) node.className = className; return node
  }
  const backdrop = make('div', 'sc-dialog-backdrop'); backdrop.hidden = true
  const dialog = make('div', 'sc-dialog'); dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.tabIndex = -1
  const header = make('div', 'sc-dialog-header'), title = make('h2', 'sc-dialog-title'); title.id = `sc-dialog-title-${Math.random().toString(36).slice(2, 8)}`
  dialog.setAttribute('aria-labelledby', title.id)
  const closeButton = make('button', 'sc-button sc-dialog-close'); closeButton.type = 'button'; closeButton.textContent = '×'
  header.append(title, closeButton)
  const body = make('div', 'sc-dialog-body'), nav = make('div', 'sc-dialog-tabs'); nav.setAttribute('role', 'tablist'); nav.setAttribute('aria-orientation', 'vertical')
  const panel = make('div', 'sc-dialog-panel'); panel.setAttribute('role', 'tabpanel')
  body.append(nav, panel)
  const footer = make('div', 'sc-dialog-footer')
  const resetButton = make('button', 'sc-button'), cancelButton = make('button', 'sc-button'), okButton = make('button', 'sc-button sc-primary')
  for (const button of [resetButton, cancelButton, okButton]) button.type = 'button'
  const spacer = make('span', 'sc-dialog-spacer')
  footer.append(resetButton, spacer, cancelButton, okButton)
  dialog.append(header, body, footer); backdrop.append(dialog)

  const tabButtons = new Map<Tab, HTMLButtonElement>()
  for (const tab of TABS) {
    const button = make('button', 'sc-dialog-tab'); button.type = 'button'; button.setAttribute('role', 'tab'); button.dataset.tab = tab
    button.addEventListener('click', () => { show(tab) })
    tabButtons.set(tab, button); nav.append(button)
  }

  let current: Tab = 'symbol', opened = false, snapshot: EngineRenderOptions = {}, returnFocus: HTMLElement | null = null

  const baseOf = (): ReturnType<typeof themeColors> => themeColors(host.render().theme)
  const colorValue = (value: string | undefined, fallback: string): string => value !== undefined && HEX_COLOR.test(value) ? value : HEX_COLOR.test(fallback) ? fallback : '#000000'

  const row = (labelKey: string, ...controls: HTMLElement[]): HTMLDivElement => {
    const node = make('div', 'sc-dialog-row'), label = make('span', 'sc-dialog-label'); label.textContent = host.t(labelKey)
    const group = make('span', 'sc-dialog-controls'); group.append(...controls)
    node.append(label, group); return node
  }
  const checkbox = (labelKey: string, checked: boolean, change: (value: boolean) => void): HTMLDivElement => {
    const input = make('input'); input.type = 'checkbox'; input.checked = checked
    const label = make('label', 'sc-dialog-check'), text = make('span'); text.textContent = host.t(labelKey)
    label.append(input, text)
    input.addEventListener('change', () => { change(input.checked) })
    const node = make('div', 'sc-dialog-row'); node.append(label); return node
  }
  const colorInput = (titleKey: string, value: string, change: (value: string) => void): HTMLInputElement => {
    const input = make('input', 'sc-color'); input.type = 'color'; input.value = value; input.title = host.t(titleKey); input.setAttribute('aria-label', host.t(titleKey))
    input.addEventListener('input', () => { change(input.value) })
    return input
  }
  const selectInput = (labelKey: string, values: ReadonlyArray<readonly [string, string]>, value: string, change: (value: string) => void): HTMLDivElement => {
    const select = make('select', 'sc-select'); select.setAttribute('aria-label', host.t(labelKey))
    for (const [id, text] of values) { const option = make('option'); option.value = id; option.textContent = text; select.append(option) }
    select.value = value
    select.addEventListener('change', () => { change(select.value) })
    return row(labelKey, select)
  }

  const parts = (): NonNullable<EngineRenderOptions['candleParts']> => host.render().candleParts ?? {}
  const setPart = (part: Part, value: PartColors | false | undefined): void => {
    const next = { ...parts() }
    if (value === undefined) delete next[part]; else next[part] = value
    host.patch({ candleParts: next })
  }

  const symbolTab = (): HTMLElement[] => {
    const render = host.render(), base = baseOf()
    const up = render.up ?? base.up, down = render.down ?? base.down
    const nodes: HTMLElement[] = []
    nodes.push(checkbox('settings.colorByPrevious', render.colorByPreviousClose === true, value => { host.patch({ colorByPreviousClose: value }) }))
    for (const part of PARTS) {
      const value = parts()[part]
      const enabled = value !== false
      const colors: PartColors = value === false || value === undefined ? {} : value
      const upInput = colorInput(`settings.${part}.up`, colorValue(colors.up, up), color => { const now = parts()[part]; setPart(part, { ...(now === false || now === undefined ? {} : now), up: color }) })
      const downInput = colorInput(`settings.${part}.down`, colorValue(colors.down, down), color => { const now = parts()[part]; setPart(part, { ...(now === false || now === undefined ? {} : now), down: color }) })
      upInput.disabled = downInput.disabled = !enabled
      const check = make('input'); check.type = 'checkbox'; check.checked = enabled; check.setAttribute('aria-label', host.t(`settings.${part}`))
      check.addEventListener('change', () => {
        setPart(part, check.checked ? {} : false)
        upInput.disabled = downInput.disabled = !check.checked
        if (check.checked) { upInput.value = colorValue(undefined, host.render().up ?? baseOf().up); downInput.value = colorValue(undefined, host.render().down ?? baseOf().down) }
      })
      const node = row(`settings.${part}`, check, upInput, downInput)
      nodes.push(node)
    }
    nodes.push(checkbox('settings.highLowPins', render.highLowPins === true, value => { host.patch({ highLowPins: value }) }))
    const note = make('p', 'sc-dialog-note'); note.textContent = host.t('settings.partsNote'); nodes.push(note)
    return nodes
  }

  const statusTab = (): HTMLElement[] => {
    const render = host.render()
    return [
      checkbox('settings.legend', render.legend !== false, value => { host.patch({ legend: value }) }),
      checkbox('settings.watermark', render.watermark !== null, value => { host.setWatermark(value) })
    ]
  }

  const scalesTab = (): HTMLElement[] => {
    const render = host.render()
    return [
      selectInput('settings.lastPrice', [['label-line', host.t('settings.lastPrice.labelLine')], ['label', host.t('settings.lastPrice.label')], ['none', host.t('settings.lastPrice.none')]], render.lastPrice ?? 'label-line', value => { host.patch({ lastPrice: value as 'label-line' | 'label' | 'none' }) }),
      checkbox('settings.highLowLines', render.highLowLines === true, value => { host.patch({ highLowLines: value }) }),
      checkbox('settings.averageLine', render.averageLine === true, value => { host.patch({ averageLine: value }) })
    ]
  }

  const canvasTab = (): HTMLElement[] => {
    const render = host.render(), base = baseOf()
    const grid = selectInput('settings.gridLines', (['horizontal', 'vertical', 'both', 'none'] as const).map(name => [name, host.t(`gridLines.${name}`)] as const), render.gridLines ?? 'horizontal', value => { host.patch({ gridLines: value as 'horizontal' | 'vertical' | 'both' | 'none' }) })
    const colour = (key: 'background' | 'grid' | 'crosshair' | 'text', labelKey: string, fallback: string): HTMLElement =>
      row(labelKey, colorInput(labelKey, colorValue(render[key], fallback), value => { host.patch({ [key]: value }) }))
    return [grid, colour('background', 'settings.background', base.surface), colour('grid', 'settings.gridColor', base.line), colour('crosshair', 'settings.crosshair', base.lineStrong), colour('text', 'settings.text', base.inkMuted)]
  }

  const build = (): void => {
    title.textContent = host.t('settings.title'); closeButton.title = closeButton.ariaLabel = host.t('settings.cancel')
    resetButton.textContent = host.t('settings.reset'); cancelButton.textContent = host.t('settings.cancel'); okButton.textContent = host.t('settings.ok')
    for (const [tab, button] of tabButtons) {
      button.textContent = host.t(`settings.tab.${tab}`)
      const active = tab === current
      button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1
    }
    const nodes = current === 'symbol' ? symbolTab() : current === 'status' ? statusTab() : current === 'scales' ? scalesTab() : canvasTab()
    panel.replaceChildren(...nodes)
  }
  const show = (tab: Tab): void => {
    current = tab; build()
    tabButtons.get(tab)?.focus({ preventScroll: true })
  }

  const focusables = (): HTMLElement[] => [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled])')].filter(node => node.tabIndex >= 0)
  const close = (keep: boolean): void => {
    if (!opened) return
    opened = false
    if (!keep) {
      const restore: Record<string, unknown> = {}
      for (const key of MANAGED) restore[key] = snapshot[key]
      host.patch(restore as EngineRenderOptions)
    }
    backdrop.hidden = true
    const target = returnFocus; returnFocus = null
    if (target !== null && target.isConnected) target.focus({ preventScroll: true })
  }
  closeButton.addEventListener('click', () => { close(false) })
  cancelButton.addEventListener('click', () => { close(false) })
  okButton.addEventListener('click', () => { close(true) })
  resetButton.addEventListener('click', () => { host.reset(); build() })
  // A click on the dim area outside the dialog cancels, like Escape.
  backdrop.addEventListener('pointerdown', event => { if (event.target === backdrop) close(false) })
  backdrop.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(false); return }
    if (event.key === 'Enter') {
      const target = event.target
      if (target instanceof HTMLButtonElement || target instanceof HTMLSelectElement) return
      event.preventDefault(); event.stopPropagation(); close(true); return
    }
    const target = event.target
    if (target instanceof HTMLElement && target.getAttribute('role') === 'tab' && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : TABS.length - 1
      show(TABS[(TABS.indexOf(current) + step) % TABS.length]); return
    }
    if (event.key === 'Tab') {
      const items = focusables(); if (items.length === 0) return
      const first = items[0], last = items[items.length - 1], active = doc.activeElement
      if (event.shiftKey && (active === first || active === dialog)) { event.preventDefault(); last.focus() } else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus() }
    }
    event.stopPropagation()
  })
  // Keys typed in the dialog are the dialog's; they must not reach chart shortcuts.
  backdrop.addEventListener('keyup', event => { event.stopPropagation() })
  backdrop.addEventListener('dblclick', event => { event.stopPropagation() })

  return {
    element: backdrop,
    get isOpen () { return opened },
    open (tab = current) {
      if (opened) return
      const render = host.render(); snapshot = {}
      for (const key of MANAGED) (snapshot as Record<string, unknown>)[key] = render[key]
      returnFocus = doc.activeElement instanceof HTMLElement ? doc.activeElement : null
      opened = true; backdrop.hidden = false; current = tab; build()
      tabButtons.get(tab)?.focus({ preventScroll: true })
    },
    close,
    refresh () { if (opened) build(); else { title.textContent = host.t('settings.title') } },
    dispose () { opened = false; backdrop.remove() }
  }
}
