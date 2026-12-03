import { test, expect, openHarness, pageErrors } from './fixtures'

// The viewer's appearance choices (last price, candle colours) and the data export. They read options and files, not pixels.

async function mount (page: import('@playwright/test').Page): Promise<void> {
  await openHarness(page)
  await page.evaluate(async () => {
    const { H } = window as any
    const { pro } = H.mount({ id: 'appearance' })
    ;(window as any).pro = pro
    await H.ready(pro)
  })
}

test('last price off is saved in the document and comes back on restore; on is the default', async ({ page }) => {
  await mount(page)
  const result = await page.evaluate(async () => {
    const pro = (window as any).pro
    const initial = pro.chart.getRenderOptions().lastPrice
    pro.setLastPriceVisible(false)
    const off = pro.chart.getRenderOptions().lastPrice
    const saved = pro.exportDocument()
    pro.setLastPriceVisible(true)
    await pro.restoreDocument(saved)
    return { initial, off, restored: pro.chart.getRenderOptions().lastPrice }
  })
  expect(result.initial).toBeUndefined()
  expect(result.off).toBe('none')
  expect(result.restored).toBe('none')
})

test('high and low lines: the button toggles them, the choice is saved, and they are off by default', async ({ page }) => {
  await mount(page)
  const initial = await page.evaluate(() => (window as any).pro.chart.getRenderOptions().highLowLines)
  expect(initial).toBeUndefined()
  const pressed = await page.evaluate(() => {
    const button = [...document.querySelectorAll('button')].find(node => node.textContent === 'High and low')
    button?.click()
    return { found: button !== undefined, pressed: button?.getAttribute('aria-pressed'), on: (window as any).pro.chart.getRenderOptions().highLowLines }
  })
  expect(pressed).toEqual({ found: true, pressed: 'true', on: true })
  const restored = await page.evaluate(async () => {
    const pro = (window as any).pro
    const saved = pro.exportDocument()
    pro.setHighLowLinesVisible(false)
    await pro.restoreDocument(saved)
    return pro.chart.getRenderOptions().highLowLines
  })
  expect(restored).toBe(true)
})

test('average close line: the button toggles it and the choice is saved', async ({ page }) => {
  await mount(page)
  const result = await page.evaluate(async () => {
    const pro = (window as any).pro
    const button = [...document.querySelectorAll('button')].find(node => node.textContent === 'Average close')
    const before = pro.chart.getRenderOptions().averageLine
    button?.click()
    const on = pro.chart.getRenderOptions().averageLine, pressed = button?.getAttribute('aria-pressed')
    const saved = pro.exportDocument()
    pro.setAverageLineVisible(false)
    await pro.restoreDocument(saved)
    return { found: button !== undefined, before, on, pressed, restored: pro.chart.getRenderOptions().averageLine }
  })
  expect(result).toEqual({ found: true, before: undefined, on: true, pressed: 'true', restored: true })
})

test('candle colours accept #rrggbb only, apply to the chart and survive a save and restore', async ({ page }) => {
  await mount(page)
  const result = await page.evaluate(async () => {
    const pro = (window as any).pro
    let bad = ''
    try { pro.setCandleColors({ up: 'red' }) } catch (error) { bad = String(error) }
    pro.setCandleColors({ up: '#2962ff', down: '#f7a600' })
    const now = pro.chart.getRenderOptions()
    const saved = pro.exportDocument()
    pro.setCandleColors({ up: '#000000', down: '#000000' })
    await pro.restoreDocument(saved)
    const after = pro.chart.getRenderOptions()
    const inputs = [...document.querySelectorAll('input.sc-color')].map(input => (input as HTMLInputElement).value)
    return { bad, now: [now.up, now.down], after: [after.up, after.down], inputs }
  })
  expect(result.bad).toContain('#rrggbb')
  expect(result.now).toEqual(['#2962ff', '#f7a600'])
  expect(result.after).toEqual(['#2962ff', '#f7a600'])
  expect(result.inputs).toEqual(['#2962ff', '#f7a600'])
})

test('exportCsv saves the loaded bars: a header, one row per bar, oldest first', async ({ page }) => {
  await mount(page)
  const bars = await page.evaluate(() => (window as any).pro.chart.dataPort.getDataList().length)
  const [download] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { (window as any).pro.exportCsv() })])
  expect(download.suggestedFilename()).toMatch(/\.csv$/)
  const stream = await download.createReadStream()
  let text = ''
  for await (const chunk of stream) text += chunk
  const lines = text.trimEnd().split('\n')
  expect(lines[0]).toBe('time,timestamp,open,high,low,close,volume')
  expect(lines.length).toBe(bars + 1)
  const stamps = lines.slice(1).map(line => Number(line.split(',')[1]))
  expect(stamps).toEqual([...stamps].sort((a, b) => a - b))
})

test('lock price to bar ratio: zooming in time rescales the price range, and the lock is saved', async ({ page }) => {
  await mount(page)
  const result = await page.evaluate(async () => {
    const pro = (window as any).pro
    const frame = (): { span: number, height: number } => {
      const v = pro.chart.view.getSnapshot().viewport, m = pro.chart.frame.model
      return { span: v.i1 - v.i0, height: m.max - m.min }
    }
    pro.chart.view.zoom(0.7)
    await new Promise(resolve => setTimeout(resolve, 100))
    const button = [...document.querySelectorAll('button')].find(node => node.textContent === 'Lock price to bar ratio')
    button?.click()
    await new Promise(resolve => setTimeout(resolve, 100))
    const pressed = button?.getAttribute('aria-pressed')
    const a = frame()
    pro.chart.view.zoom(0.5)
    await new Promise(resolve => setTimeout(resolve, 150))
    const b = frame()
    const saved = pro.exportDocument()
    pro.setLockBarRatio(false)
    await pro.restoreDocument(saved)
    return { a, b, pressed, restored: pro.chart.getLayoutOptions().priceScale?.lockBarRatio }
  })
  expect(Math.abs(result.b.span - result.a.span)).toBeGreaterThan(1)
  expect(result.b.height / result.b.span).toBeCloseTo(result.a.height / result.a.span, 1)
  expect(result.pressed).toBe('true')
  expect(result.restored).toBe(true)
})

test('lock price to bar ratio: a resize keeps the candle width and so leaves the price range alone', async ({ page }) => {
  await mount(page)
  const range = (): Promise<number> => page.evaluate(() => { const m = (window as any).pro.chart.frame.model; return m.max - m.min })
  await page.evaluate(async () => {
    const pro = (window as any).pro
    pro.chart.view.zoom(0.7)
    await new Promise(resolve => setTimeout(resolve, 100))
    pro.setLockBarRatio(true)
    pro.chart.view.zoom(1.3)
    await new Promise(resolve => setTimeout(resolve, 150))
  })
  const before = await range()
  const plot = (): Promise<number> => page.evaluate(() => (window as any).pro.chart.frame.model.geometry.plotWidth)
  const wide = await plot()
  await page.evaluate(() => {
    const root = (window as any).pro.chart.root as HTMLElement
    const host = root.parentElement as HTMLElement
    host.style.width = `${Math.round(host.getBoundingClientRect().width * 0.7)}px`
  })
  await page.waitForTimeout(500)
  expect(await plot()).toBeLessThan(wide - 50)
  expect(await range()).toBeCloseTo(before, 1)
})

test('exportCsv names a technical-pack indicator column like its legend row, without the SC_ prefix', async ({ page }) => {
  await mount(page)
  await page.evaluate(() => { (window as any).pro.chart.addIndicator({ name: 'SC_CHOP' }); (window as any).pro.chart.addIndicator({ name: 'SC_PVO' }) })
  await page.waitForTimeout(200)
  const [download] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { (window as any).pro.exportCsv() })])
  const stream = await download.createReadStream()
  let text = ''
  for await (const chunk of stream) text += chunk
  const header = text.split('\n')[0]
  expect(header).toBe('time,timestamp,open,high,low,close,volume,CHOP 14,PVO 12 26 9 Histogram,PVO 12 26 9 PVO,PVO 12 26 9 Signal')
})

test('the spoken chart description names a technical-pack indicator without its SC_ prefix', async ({ page }) => {
  await mount(page)
  await page.evaluate(() => { (window as any).pro.chart.addIndicator({ name: 'SC_CHAIKIN_OSC' }) })
  await page.waitForTimeout(200)
  const description: string = await page.evaluate(() => (window as any).pro.chart.describe())
  expect(description).toContain('CHAIKIN OSC(3,10).')
  expect(description).not.toContain('SC_')
})

test('exportCsv adds a column per indicator figure, empty during its warm-up', async ({ page }) => {
  await mount(page)
  await page.evaluate(() => { (window as any).pro.chart.addIndicator({ name: 'MA', params: [5] }) })
  await page.waitForTimeout(200)
  const [download] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { (window as any).pro.exportCsv() })])
  const stream = await download.createReadStream()
  let text = ''
  for await (const chunk of stream) text += chunk
  const lines = text.trimEnd().split('\n')
  expect(lines[0]).toBe('time,timestamp,open,high,low,close,volume,MA 5')
  expect(lines[1].split(',').length).toBe(8)
  expect(lines[1].endsWith(',')).toBe(true)
  const last = lines[lines.length - 1].split(',')
  expect(Number.isFinite(Number(last[7])) && last[7] !== '').toBe(true)
})

test('the Indicators menu names indicators in the chosen language and falls back to English', async ({ page }) => {
  await mount(page)
  const state = await page.evaluate(async () => {
    const pro = (window as any).pro
    const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))
    const menu = [...document.querySelectorAll('details')].find(item => item.querySelector('summary')?.textContent?.includes('Indicators'))!
    menu.open = true
    await sleep(80)
    const label = (name: string): string | undefined => document.querySelector(`.sc-indicator-result[data-name="${name}"] .sc-label`)?.textContent ?? undefined
    const english = [label('SC_CHOP'), label('MA')]
    pro.setLocale('zh-TW')
    await sleep(80)
    const chinese = [label('SC_CHOP'), label('MA')]
    pro.setLocale('en')
    await sleep(80)
    return { english, chinese, back: label('SC_CHOP') }
  })
  expect(state.english).toEqual(['Choppiness Index', 'Moving Average'])
  expect(state.chinese).toEqual(['盤整指數(CHOP)', '移動平均線'])
  expect(state.back).toBe('Choppiness Index')
})

test('an indicator editor row is labelled with the legend name, not the registry name (no SC_ prefix)', async ({ page }) => {
  await mount(page)
  const labels = await page.evaluate(async () => {
    const pro = (window as any).pro
    pro.chart.addIndicator({ name: 'SC_KST' })
    const menu = [...document.querySelectorAll('details')].find(item => item.querySelector('summary')?.textContent?.includes('Indicators'))!
    menu.open = true
    await new Promise(resolve => setTimeout(resolve, 100))
    return [...document.querySelectorAll('[aria-label]')].map(node => node.getAttribute('aria-label') ?? '').filter(label => /KST/.test(label))
  })
  expect(labels.length).toBeGreaterThanOrEqual(4)
  expect(labels.some(label => label.includes('SC_'))).toBe(false)
  expect(labels).toContain('KST parameters')
})

test('in Traditional Chinese the Indicators search finds an indicator by the Chinese name shown for it', async ({ page }) => {
  await mount(page)
  const found = await page.evaluate(async () => {
    const pro = (window as any).pro
    const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))
    const menu = [...document.querySelectorAll('details')].find(item => item.querySelector('summary')?.textContent?.includes('Indicators'))!
    menu.open = true
    pro.setLocale('zh-TW')
    await sleep(80)
    const input = document.querySelector('.sc-indicator-search') as HTMLInputElement
    const search = async (text: string): Promise<string[]> => {
      input.value = text; input.dispatchEvent(new Event('input', { bubbles: true })); await sleep(80)
      return [...document.querySelectorAll('.sc-indicator-result')].map(node => (node as HTMLElement).dataset.name ?? '')
    }
    return { hull: await search('赫爾'), kaufman: await search('考夫曼') }
  })
  expect(found.hull).toEqual(['SC_HMA'])
  expect(found.kaufman).toEqual(['SC_KAMA'])
})

test('a technical-pack indicator with a bad setting is refused when added or changed, and the chart keeps drawing', async ({ page }) => {
  await mount(page)
  const state = await page.evaluate(async () => {
    const chart = (window as any).pro.chart
    const message = (run: () => void): string => { try { run(); return 'accepted' } catch (error) { return String(error) } }
    const refusedAdd = message(() => chart.addIndicator({ name: 'SC_KST', params: [0] }))
    chart.addIndicator({ name: 'SC_KST' })
    const id = chart.listIndicators().find((item: any) => item.name === 'SC_KST').id
    const refusedUpdate = message(() => chart.updateIndicator(id, { params: [-1] }))
    await new Promise(resolve => setTimeout(resolve, 200))
    return { refusedAdd, refusedUpdate, kst: chart.listIndicators().filter((item: any) => item.name === 'SC_KST').map((item: any) => item.params.join(',')) }
  })
  expect(state.refusedAdd).toContain('positive safe integers')
  expect(state.refusedUpdate).toContain('positive safe integers')
  expect(state.kst).toEqual(['10,15,20,30,10,10,10,15,9'])
  expect(await pageErrors(page)).toEqual([])
})

test('render options that name a choice, a colour or a precision are checked when set, so a typo is not silently ignored', async ({ page }) => {
  await mount(page)
  const result = await page.evaluate(async () => {
    const chart = (window as any).pro.chart
    const refused = (options: object): string => { try { chart.setRenderOptions(options); return 'accepted' } catch (error) { return String(error) } }
    const out = {
      grid: refused({ gridLines: 'diagonal' }), last: refused({ lastPrice: 5 }), flag: refused({ highLowLines: 'yes' }),
      colour: refused({ up: 'notacolor' }), precision: refused({ pricePrecision: -1 }), fraction: refused({ pricePrecision: 2.5 }), locale: refused({ locale: '' }),
      good: refused({ gridLines: 'both', lastPrice: 'label', up: 'rgb(10, 20, 30)', down: '#f7a600', pricePrecision: 3, locale: 'zh-TW' })
    }
    await new Promise(resolve => setTimeout(resolve, 150))
    return { out, kept: chart.getRenderOptions().gridLines }
  })
  for (const key of ['grid', 'last', 'flag', 'colour', 'precision', 'fraction', 'locale'] as const) expect(result.out[key], key).not.toBe('accepted')
  expect(result.out.colour).toContain('CSS colour')
  expect(result.out.good).toBe('accepted')
  expect(result.kept).toBe('both')
  expect(await pageErrors(page)).toEqual([])
})

test('the Chart menu fits a 360px box even when the host sets a wide uppercase font on the controls', async ({ page }) => {
  await openHarness(page)
  await page.addStyleTag({ content: '.sc-workspace .sc-button,.sc-workspace .sc-select{font-family:ui-monospace,monospace;text-transform:uppercase;letter-spacing:0.06em}' })
  await page.evaluate(async () => {
    const { H } = window as any
    const { pro, container } = H.mount({ id: 'narrow-menu' })
    container.style.width = '360px'
    ;(window as any).pro = pro
    await H.ready(pro)
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  await page.locator('#narrow-menu .sc-marketbar summary', { hasText: 'Chart' }).click()
  const fit = await page.evaluate(() => {
    const panel = document.querySelector('#narrow-menu .sc-menu[open] .sc-menu-panel') as HTMLElement
    const edge = panel.getBoundingClientRect().right
    const out = [...panel.querySelectorAll('button, select, input, label')].filter(el => el.getBoundingClientRect().right > edge + 0.5).map(el => el.className)
    return { scroll: panel.scrollWidth - panel.clientWidth, out }
  })
  // No control runs past the panel, which would clip it (or sit under the chart's own layer) and need a sideways scroll.
  expect(fit).toEqual({ scroll: 0, out: [] })
  expect(await pageErrors(page)).toEqual([])
})
