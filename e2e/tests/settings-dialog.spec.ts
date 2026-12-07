import { test, expect, openHarness, pageErrors } from './fixtures'

// The chart settings dialog: opened by a double-click on the plot, edited live, kept by Ok and undone by Cancel or Escape.

async function mount (page: import('@playwright/test').Page): Promise<void> {
  await openHarness(page)
  await page.evaluate(async () => {
    const { H } = window as any
    const { pro } = H.mount({ id: 'settings' })
    ;(window as any).pro = pro
    await H.ready(pro)
    await H.sleep(200)
  })
}

const point = (page: import('@playwright/test').Page, where: 'plot' | 'axis'): Promise<{ x: number, y: number }> => page.evaluate(where => {
  const chart = (window as any).pro.chart, r = chart.root.getBoundingClientRect(), g = chart.frame.model.geometry
  return where === 'plot' ? { x: r.left + g.left + g.plotWidth * 0.5, y: r.top + g.top + g.plotHeight * 0.4 } : { x: r.left + g.right + 20, y: r.top + g.top + 100 }
}, where)

const render = (page: import('@playwright/test').Page): Promise<any> => page.evaluate(() => {
  const o = (window as any).pro.chart.getRenderOptions()
  return { byPrevious: o.colorByPreviousClose, parts: o.candleParts, lines: o.highLowLines, pins: o.highLowPins }
})

test('a double-click on the plot opens the settings, on the price axis it does not', async ({ page }) => {
  await mount(page)
  const axis = await point(page, 'axis')
  await page.mouse.dblclick(axis.x, axis.y)
  expect(await page.evaluate(() => (window as any).pro.isSettingsOpen())).toBe(false)
  const plot = await point(page, 'plot')
  await page.mouse.dblclick(plot.x, plot.y)
  await expect(page.locator('.sc-dialog')).toBeVisible()
  expect(await page.evaluate(() => (window as any).pro.isSettingsOpen())).toBe(true)
  expect(await pageErrors(page)).toEqual([])
})

test('settings apply while editing, Escape puts them back, Ok keeps them and they survive a saved document', async ({ page }) => {
  await mount(page)
  const plot = await point(page, 'plot'), before = await render(page)
  await page.mouse.dblclick(plot.x, plot.y)
  await page.locator('.sc-dialog-panel .sc-dialog-check input').first().check()
  await page.locator('.sc-dialog-panel input[type=color]').nth(0).fill('#ffaa00')
  const live = await render(page)
  expect(live.byPrevious).toBe(true)
  expect(live.parts.body.up).toBe('#ffaa00')
  await page.keyboard.press('Escape')
  await expect(page.locator('.sc-dialog')).toBeHidden()
  expect(await render(page)).toEqual(before)

  await page.mouse.dblclick(plot.x, plot.y)
  await page.click('.sc-dialog-tab[data-tab=scales]')
  await page.locator('.sc-dialog-panel .sc-dialog-check input').first().check()
  await page.click('.sc-dialog-tab[data-tab=symbol]')
  await page.locator('.sc-dialog-panel .sc-dialog-check input').nth(1).check()
  await page.click('.sc-dialog-footer .sc-primary')
  await expect(page.locator('.sc-dialog')).toBeHidden()
  const kept = await render(page)
  expect(kept.lines).toBe(true)
  expect(kept.pins).toBe(true)

  const restored = await page.evaluate(async () => {
    const pro = (window as any).pro, saved = pro.exportDocument()
    pro.chart.setRenderOptions({ highLowLines: false, highLowPins: false })
    await pro.restoreDocument(saved)
    const o = pro.chart.getRenderOptions()
    return { lines: o.highLowLines, pins: o.highLowPins }
  })
  expect(restored).toEqual({ lines: true, pins: true })
  expect(await pageErrors(page)).toEqual([])
})

test('an invalid candle part colour is refused and leaves the chart as it was', async ({ page }) => {
  await mount(page)
  const result = await page.evaluate(() => {
    const chart = (window as any).pro.chart
    let error = ''
    try { chart.setRenderOptions({ candleParts: { body: { up: 'not-a-colour' } } }) } catch (e) { error = (e as Error).message }
    return { error, parts: chart.getRenderOptions().candleParts }
  })
  expect(result.error).toContain('candleParts.body')
  expect(result.parts).toBeUndefined()
})
