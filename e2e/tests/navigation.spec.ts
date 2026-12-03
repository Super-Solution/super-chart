import { test, expect, openHarness, pageErrors } from './fixtures'

// Terminal-style navigation: the zoom box, the keyboard zoom, scrolling past the latest bar and staying with the latest bar.
// They read the viewport and the price scale, not pixels.

test('the zoom box zooms to the dragged rectangle, Back returns the time range, Escape cancels', async ({ page }) => {
  await openHarness(page)
  await page.evaluate(async () => {
    const { H } = window as any
    const { pro } = H.mount()
    ;(window as any).__chart = await H.ready(pro)
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  const box = await page.evaluate(() => {
    const chart = (window as any).__chart, r = chart.root.getBoundingClientRect(), g = chart.frame.model.geometry
    const v = chart.view.getSnapshot().viewport, s = chart.frame.panes[0].scale
    return { left: r.left, top: r.top, g, v: { ...v }, min: s.min, max: s.max }
  })
  const x0 = box.left + box.g.left + box.g.plotWidth * 0.3, x1 = box.left + box.g.left + box.g.plotWidth * 0.6
  const y0 = box.top + box.g.top + box.g.plotHeight * 0.25, y1 = box.top + box.g.top + box.g.plotHeight * 0.6
  await page.evaluate(() => { (window as any).__chart.armZoomBox() })
  expect(await page.evaluate(() => (window as any).__chart.isZoomBoxArmed())).toBe(true)
  await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 5 }); await page.mouse.up()
  await page.waitForTimeout(200)
  const after = await page.evaluate(() => {
    const chart = (window as any).__chart, v = chart.view.getSnapshot().viewport, s = chart.frame.panes[0].scale
    return { v: { ...v }, min: s.min, max: s.max, armed: chart.isZoomBoxArmed(), canBack: chart.view.getNavigationHistory().canUndo }
  })
  const reach = box.v.i1 - box.v.i0
  expect(after.armed).toBe(false)
  expect(after.v.i0).toBeCloseTo(box.v.i0 + 0.3 * reach, 0)
  expect(after.v.i1).toBeCloseTo(box.v.i0 + 0.6 * reach, 0)
  // Price: the box's top and bottom fill the pane.
  expect(after.max - after.min).toBeLessThan((box.max - box.min) * 0.5)
  expect(after.canBack).toBe(true)
  await page.evaluate(() => { const chart = (window as any).__chart; chart.view.undoNavigation() })
  const back = await page.evaluate(() => ({ ...(window as any).__chart.view.getSnapshot().viewport }))
  expect(back.i0).toBeCloseTo(box.v.i0, 3)
  // Escape cancels an armed box and a bare click does nothing.
  await page.evaluate(() => { (window as any).__chart.armZoomBox() })
  await page.keyboard.press('Escape')
  expect(await page.evaluate(() => (window as any).__chart.isZoomBoxArmed())).toBe(false)
  await page.evaluate(() => { (window as any).__chart.armZoomBox() })
  await page.mouse.click(x0, y0)
  expect(await page.evaluate(() => (window as any).__chart.isZoomBoxArmed())).toBe(false)
  expect(await page.evaluate(() => ({ ...(window as any).__chart.view.getSnapshot().viewport }))).toEqual(back)
  expect(await pageErrors(page)).toEqual([])
})

test('Ctrl+Up zooms in, the plot scrolls past the latest bar, and a new bar keeps the view with the latest', async ({ page }) => {
  await openHarness(page)
  const result = await page.evaluate(async () => {
    const { H } = window as any
    const { pro, container, feed } = H.mount()
    const chart = await H.ready(pro)
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const root = container.querySelector('.sc-chart [tabindex="0"]') as HTMLElement
    root.focus()
    const span = () => { const v = chart.view.getSnapshot().viewport; return v.i1 - v.i0 }
    const before = span()
    root.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'ArrowUp', ctrlKey: true }))
    const zoomed = span()
    // Scroll far into the future: only the latest candle (and empty room) remains.
    chart.view.pan(100000)
    const length = chart.view.getSnapshot().length
    const far = chart.view.getSnapshot().viewport
    const last = chart.dataPort.getDataList().at(-1)
    const step = chart.dataPort.getDataList().at(-1).timestamp - chart.dataPort.getDataList().at(-2).timestamp
    chart.view.followLatest(); chart.view.zoom(1.5, 1)
    const nearEdge = chart.view.getSnapshot().viewport
    feed.tick({ ...last, timestamp: last.timestamp + step, open: last.close, high: last.close + 1, low: last.close - 1, close: last.close })
    await H.sleep(250)
    const next = chart.view.getSnapshot()
    return { before, zoomed, length, far: { ...far }, nearEdge: { ...nearEdge }, nextViewport: { ...next.viewport }, nextLength: next.length }
  })
  expect(result.zoomed).toBeLessThan(result.before)
  expect(result.far.i0).toBeGreaterThan(result.length - 2)
  expect(result.far.i1).toBeGreaterThan(result.length + 12)
  // The latest bar was in view: the window advanced with the new bar.
  expect(result.nextLength).toBe(result.length + 1)
  expect(result.nextViewport.i1 - result.nearEdge.i1).toBeCloseTo(1, 5)
  expect(await pageErrors(page)).toEqual([])
})

test('the wheel over the price axis scales price about the pointer, not time', async ({ page }) => {
  await openHarness(page)
  const out = await page.evaluate(async () => {
    const { H } = window as any
    const { pro, container } = H.mount()
    const chart = await H.ready(pro)
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const root = container.querySelector('.sc-chart [tabindex="0"]') as HTMLElement
    const r = root.getBoundingClientRect(), g = chart.frame.model.geometry
    const y = r.top + g.top + g.plotHeight * 0.25
    const price = () => chart.frame.panes[0].scale
    const atY = (value: number) => price().y(value)
    const before = { min: price().min, max: price().max, span: chart.view.getSnapshot().viewport.i1 - chart.view.getSnapshot().viewport.i0 }
    const anchorValue = price().value(y - r.top)
    for (let i = 0; i < 3; i++) root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: r.right - 10, clientY: y, deltaY: -100 }))
    await H.sleep(150)
    return { before, after: { min: price().min, max: price().max, span: chart.view.getSnapshot().viewport.i1 - chart.view.getSnapshot().viewport.i0 }, anchorKept: atY(anchorValue) - (y - r.top) }
  })
  expect(out.after.max - out.after.min).toBeLessThan((out.before.max - out.before.min) * 0.6)
  expect(out.after.span).toBe(out.before.span)
  // The price under the pointer stays under the pointer.
  expect(Math.abs(out.anchorKept)).toBeLessThan(1.5)
  expect(await pageErrors(page)).toEqual([])
})

test('an indicator pane has its own price axis: drag or wheel scales it, a double-click returns it to automatic', async ({ page }) => {
  await openHarness(page)
  await page.evaluate(async () => {
    const { H } = window as any
    const { pro } = H.mount()
    const chart = await H.ready(pro)
    chart.addIndicator({ name: 'RSI', params: [14] })
    await H.sleep(300)
    ;(window as any).__chart = chart
  })
  const read = async () => await page.evaluate(() => {
    const chart = (window as any).__chart
    return chart.frame.panes.map((pane: any) => ({ id: pane.id, top: pane.top, min: pane.scale.min, max: pane.scale.max, g: pane.frame.model.geometry }))
  })
  const before = await read()
  const where = await page.evaluate(() => { const chart = (window as any).__chart, r = chart.root.getBoundingClientRect(), g = chart.frame.model.geometry; return { left: r.left, top: r.top, axis: (g.right + g.width) / 2 } })
  const sub = before[1], x = where.left + where.axis, y = where.top + sub.top + (sub.g.top + sub.g.bottom) / 2
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 50, { steps: 4 }); await page.mouse.up()
  await page.waitForTimeout(150)
  const dragged = await read()
  const scales = await page.evaluate(() => JSON.parse(JSON.stringify((window as any).__chart.getLayoutOptions().paneScales ?? {})))
  await page.mouse.dblclick(x, y)
  await page.waitForTimeout(150)
  const after = await read()
  // The price pane is untouched; the indicator pane's range follows the drag and returns on double-click.
  expect(dragged[0].min).toBe(before[0].min)
  expect(Object.keys(scales)).toEqual([before[1].id])
  expect(dragged[1].max - dragged[1].min).not.toBeCloseTo(before[1].max - before[1].min, 3)
  expect(after[1].min).toBeCloseTo(before[1].min, 6)
  expect(await page.evaluate(() => (window as any).__chart.getLayoutOptions().paneScales)).toEqual({})
  expect(await pageErrors(page)).toEqual([])
})

// The price axis holds still while a hand is on the chart: it may grow to keep every candle in view, but it never shrinks
// or breathes under a pan or a zoom, and it fits to what is in view again once the hand lets go.
test('an automatic price axis holds still while panning and zooming and fits again on release', async ({ page }) => {
  await openHarness(page)
  await page.evaluate(async () => {
    const { H } = window as any
    const { pro } = H.mount()
    ;(window as any).__chart = await H.ready(pro)
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  const state = (): Promise<{ min: number, max: number, low: number, high: number, bars: number }> => page.evaluate(() => {
    const chart = (window as any).__chart, s = chart.frame.panes[0].scale, v = chart.view.getSnapshot()
    const shown = v.bars as Array<{ high: number, low: number }>
    return { min: s.min, max: s.max, low: Math.min(...shown.map(b => b.low)), high: Math.max(...shown.map(b => b.high)), bars: shown.length }
  })
  const box = await page.evaluate(() => { const chart = (window as any).__chart, r = chart.root.getBoundingClientRect(), g = chart.frame.model.geometry; return { left: r.left + g.left, top: r.top + g.top, width: g.plotWidth, height: g.plotHeight } })
  // Pan towards older bars with the plot dragged in small steps.
  const x0 = box.left + box.width * 0.3, y = box.top + box.height * 0.5
  await page.mouse.move(x0, y); await page.mouse.down()
  const seen: Array<{ min: number, max: number }> = [await state()]
  for (let i = 1; i <= 20; i++) { await page.mouse.move(x0 + i * 14, y); await page.waitForTimeout(30); seen.push(await state()) }
  for (let i = 1; i < seen.length; i++) {
    expect(seen[i].min, `step ${i} lower bound`).toBeLessThanOrEqual(seen[i - 1].min + 1e-9)
    expect(seen[i].max, `step ${i} upper bound`).toBeGreaterThanOrEqual(seen[i - 1].max - 1e-9)
  }
  await page.mouse.up()
  await page.waitForTimeout(450)
  const fitted = await state()
  // Back to a fit: every candle in view, with no more than the padding and the hysteresis spare.
  expect(fitted.min).toBeLessThanOrEqual(fitted.low)
  expect(fitted.max).toBeGreaterThanOrEqual(fitted.high)
  expect(fitted.max - fitted.min).toBeLessThan((fitted.high - fitted.low) * 1.5)
  // Zooming in: the range stays put while the wheel turns, then tightens.
  await page.mouse.move(box.left + box.width * 0.5, y)
  const before = await state()
  for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(30) }
  const during = await state()
  expect(during.min).toBeLessThanOrEqual(before.min + 1e-9)
  expect(during.max).toBeGreaterThanOrEqual(before.max - 1e-9)
  expect(during.bars).toBeLessThan(before.bars)
  await page.waitForTimeout(500)
  const tight = await state()
  expect(tight.max - tight.min).toBeLessThanOrEqual(during.max - during.min + 1e-9)
  expect(tight.min).toBeLessThanOrEqual(tight.low)
  expect(tight.max).toBeGreaterThanOrEqual(tight.high)
})

test('a hand-set price range goes back to Auto when the interval changes or a range button is pressed', async ({ page }) => {
  await openHarness(page)
  await page.evaluate(async () => {
    const { H } = window as any
    const { pro } = H.mount()
    ;(window as any).__pro = pro
    ;(window as any).__chart = await H.ready(pro)
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  const state = (): Promise<{ range: number[] | null, auto: string | null, min: number, max: number, low: number, high: number }> => page.evaluate(() => {
    const chart = (window as any).__chart, s = chart.frame.panes[0].scale, v = chart.view.getSnapshot()
    const shown = v.bars as Array<{ high: number, low: number }>
    return {
      range: chart.getLayoutOptions().priceScale?.range ?? null,
      auto: [...document.querySelectorAll('.sc-scalebar button')].find(b => b.textContent?.trim() === 'Auto')?.getAttribute('aria-pressed') ?? null,
      min: s.min, max: s.max, low: Math.min(...shown.map(b => b.low)), high: Math.max(...shown.map(b => b.high))
    }
  })
  const dragPlotUp = async (): Promise<void> => {
    const box = await page.evaluate(() => { const chart = (window as any).__chart, r = chart.root.getBoundingClientRect(), g = chart.frame.model.geometry; return { left: r.left + g.left, top: r.top + g.top, width: g.plotWidth, height: g.plotHeight } })
    const x = box.left + box.width * 0.5, y = box.top + box.height * 0.5
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 8, y + 120, { steps: 12 }); await page.mouse.up()
    await page.waitForTimeout(200)
  }
  const fitted = async (label: string): Promise<void> => {
    const s = await state()
    expect(s.range, `${label}: no hand-set range`).toBeNull()
    expect(s.auto, `${label}: Auto is pressed`).toBe('true')
    expect(s.min, `${label}: lowest candle in view`).toBeLessThanOrEqual(s.low)
    expect(s.max, `${label}: highest candle in view`).toBeGreaterThanOrEqual(s.high)
    expect(s.max - s.min, `${label}: candles fill the pane`).toBeLessThan((s.high - s.low) * 1.5)
  }

  await fitted('start')
  await dragPlotUp()
  expect((await state()).range, 'the drag set a range').not.toBeNull()
  expect((await state()).auto).toBe('false')

  // The interval changes: the daily bars get their own fit, not the hourly range.
  await page.evaluate(async () => { await (window as any).__pro.setPeriod({ multiplier: 1, timespan: 'day', text: 'D' }) })
  await page.waitForTimeout(700)
  await fitted('after the interval changed')

  // A range button asks to see that stretch of time.
  await dragPlotUp()
  expect((await state()).range).not.toBeNull()
  await page.evaluate(() => { (window as any).__pro.showRange('1M') })
  await page.waitForTimeout(500)
  await fitted('after a range button')

  // Panning in time alone keeps a hand-set range (the reader's choice), and the footer's Auto still returns it.
  await dragPlotUp()
  const kept = (await state()).range
  expect(kept).not.toBeNull()
  await page.evaluate(() => { (window as any).__chart.view.pan?.(-5) })
  expect((await state()).range).toEqual(kept)
  await page.locator('.sc-scalebar button', { hasText: 'Auto' }).click()
  await page.waitForTimeout(500)
  await fitted('after Auto')
})
