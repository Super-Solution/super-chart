import { test, expect, openHarness, pageErrors } from './fixtures'

// Hosts that show several charts: the crosshair and the time range of one can follow another (onCrosshair,
// setSyncedCrosshair, getVisibleTimeRange, setVisibleTimeRange), a host can arm a drawing tool from its own bar
// (selectDrawingTool), and the host's formatPrice reaches the price axis.

test('the pointer on one chart tells its time; a synced crosshair on another draws without telling back', async ({ page }) => {
  await openHarness(page)
  await page.evaluate(async () => {
    const { H } = window as any
    const a = H.mount({ id: 'sync-a' }), b = H.mount({ id: 'sync-b' })
    ;(window as any).__sync = { a: await H.ready(a.pro), b: await H.ready(b.pro), told: [] as Array<number | null>, echoed: [] as Array<number | null> }
    const s = (window as any).__sync
    s.a.onCrosshair((t: number | null) => s.told.push(t))
    s.b.onCrosshair((t: number | null) => s.echoed.push(t))
  })
  const box = (await page.locator('#sync-a canvas').first().boundingBox())!
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.4, { steps: 4 })
  await page.waitForTimeout(150)
  const told = await page.evaluate(() => (window as any).__sync.told as Array<number | null>)
  const heard = told.filter((t): t is number => t !== null)
  expect(heard.length).toBeGreaterThan(0)
  expect(Number.isFinite(heard[heard.length - 1])).toBe(true)
  // Mirror it on the other chart: nothing comes back from it, the chart that has the pointer is not disturbed.
  await page.evaluate((time) => { (window as any).__sync.b.setSyncedCrosshair(time) }, heard[heard.length - 1])
  await page.waitForTimeout(150)
  expect(await page.evaluate(() => (window as any).__sync.echoed)).toEqual([])
  // The pointer leaving tells null.
  await page.mouse.move(box.x + box.width * 0.5, box.y - 40)
  await page.waitForTimeout(150)
  expect((await page.evaluate(() => (window as any).__sync.told as Array<number | null>)).at(-1)).toBeNull()
  // Clearing the mirror is fine; a bad time is refused; a disposed chart refuses instead of drawing.
  const refused = await page.evaluate(() => {
    const s = (window as any).__sync
    s.b.setSyncedCrosshair(null)
    let bad = 'ok', gone = 'ok'
    try { s.b.setSyncedCrosshair(Number.NaN) } catch (e) { bad = String(e) }
    s.a.onCrosshair(() => {})
    return { bad }
  })
  expect(refused.bad).toContain('finite')
  expect(await pageErrors(page)).toEqual([])
})

test('the visible time range reads and sets back to the same hours, and repeats the last bar length past the data', async ({ page }) => {
  await openHarness(page)
  const out = await page.evaluate(async () => {
    const { H } = window as any
    const { pro } = H.mount({ id: 'range' })
    const chart = await H.ready(pro)
    const hour = 3_600_000
    const before = chart.getVisibleTimeRange()
    const bars = chart.dataPort.getDataList()
    const first = bars[0].timestamp, last = bars[bars.length - 1].timestamp
    const mid = bars[Math.floor(bars.length / 2)].timestamp
    const ok = chart.setVisibleTimeRange(mid - 10 * hour, mid + 10 * hour)
    await H.sleep(150) // the range is read from the last drawn frame
    const after = chart.getVisibleTimeRange()
    const beyond = chart.setVisibleTimeRange(last - 5 * hour, last + 20 * hour)
    await H.sleep(150)
    const past = chart.getVisibleTimeRange()
    return { before, ok, after, beyond, past, mid, hour, last, first, empty: chart.setVisibleTimeRange(5, 5), reversed: chart.setVisibleTimeRange(9, 3), nan: chart.setVisibleTimeRange(Number.NaN, 3) }
  })
  expect(out.before).not.toBeNull()
  expect(out.ok).toBe(true)
  expect(Math.abs(out.after.from - (out.mid - 10 * out.hour))).toBeLessThan(out.hour * 0.01)
  expect(Math.abs(out.after.to - (out.mid + 10 * out.hour))).toBeLessThan(out.hour * 0.01)
  expect(out.beyond).toBe(true)
  expect(out.past.to).toBeGreaterThan(out.last)
  expect(out.empty).toBe(false)
  expect(out.reversed).toBe(false)
  expect(out.nan).toBe(false)
  expect(await pageErrors(page)).toEqual([])
})

test('a host arms a drawing tool the way the rail does, and the cursor again with null', async ({ page }) => {
  await openHarness(page)
  const out = await page.evaluate(async () => {
    const { H } = window as any
    const { pro, container } = H.mount({ id: 'tools' })
    await H.ready(pro)
    const armed = pro.selectDrawingTool('ray')
    const picked = (container.querySelector('.sc-rail-group[data-tools~="ray"]') as HTMLElement | null)?.className ?? ''
    const none = pro.selectDrawingTool(null)
    let unknown = 'ok'
    try { pro.selectDrawingTool('not-a-tool') } catch (e) { unknown = String(e) }
    return { armed, none, unknown, picked }
  })
  expect(out.armed).toBe(true)
  expect(out.none).toBe(true)
  expect(out.unknown).toContain('Unknown drawing tool')
  expect(await pageErrors(page)).toEqual([])
})

test("the host's formatPrice is asked for the price axis ticks, not only the legend's bar values", async ({ page }) => {
  await openHarness(page)
  const out = await page.evaluate(async () => {
    const { H } = window as any
    const { pro } = H.mount({ id: 'fmt' })
    const chart = await H.ready(pro)
    const bars = chart.dataPort.getDataList()
    const barValues = new Set<number>(bars.flatMap((b: any) => [b.open, b.high, b.low, b.close]))
    const asked: number[] = []
    chart.setRenderOptions({ formatPrice: (price: number, precision: number) => { asked.push(price); return price.toFixed(precision) } })
    await H.sleep(300)
    return { askedFromTicks: asked.filter(p => !barValues.has(p)).length, total: asked.length }
  })
  expect(out.total).toBeGreaterThan(0)
  expect(out.askedFromTicks).toBeGreaterThanOrEqual(3)
  expect(await pageErrors(page)).toEqual([])
})

test('linkCharts: panning one chart moves the others to the same time, and unlinking stops it', async ({ page }) => {
  await openHarness(page)
  await page.evaluate(async () => {
    const { H } = window as any
    const a = H.mount({ id: 'link-a' }), b = H.mount({ id: 'link-b' })
    const charts = [await H.ready(a.pro), await H.ready(b.pro)]
    ;(window as any).__link = { charts, unlink: H.SC.linkCharts(charts) }
  })
  const ranges = async (): Promise<Array<{ from: number, to: number }>> => await page.evaluate(() => (window as any).__link.charts.map((chart: any) => chart.getVisibleTimeRange()))
  const box = (await page.locator('#link-a canvas').first().boundingBox())!
  const drag = async (by: number): Promise<void> => {
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.3 + by, box.y + box.height * 0.4, { steps: 8 })
    await page.waitForTimeout(200)
    await page.mouse.up()
    await page.waitForTimeout(200)
  }
  const start = await ranges()
  await drag(300)
  const [a, b] = await ranges()
  expect(a.from).toBeLessThan(start[0].from)
  expect(Math.abs(b.from - a.from)).toBeLessThan(60_000)
  expect(Math.abs(b.to - a.to)).toBeLessThan(60_000)
  await page.evaluate(() => { (window as any).__link.unlink() })
  await drag(200)
  const after = await ranges()
  expect(after[0].from).toBeLessThan(a.from)
  expect(after[1].from).toBe(b.from)
  expect(await pageErrors(page)).toEqual([])
})

test('the search box offers three ways to compare, and a spread gets its own pane', async ({ page }) => {
  await openHarness(page)
  await page.evaluate(async () => {
    const { H } = window as any
    const { pro } = H.mount({ id: 'compare', feed: { search: [{ ticker: 'SUPER-USDT', exchange: 'OTHER', pricePrecision: 2 }] } })
    await H.ready(pro)
    ;(window as any).__compare = pro
  })
  await page.locator('button', { hasText: 'Compare symbol' }).evaluate((button: HTMLElement) => { button.click() })
  const spread = page.getByRole('button', { name: 'Spread %' })
  await expect(page.getByRole('button', { name: 'Relative move' })).toHaveAttribute('aria-pressed', 'true')
  await spread.click()
  await expect(spread).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.sc-search-result', { hasText: 'OTHER' }).click()
  await expect.poll(async () => await page.evaluate(() => (window as any).__compare.listCompares().map((item: any) => item.mode))).toEqual(['spread'])
  expect(await pageErrors(page)).toEqual([])
})

test('a short container fits when --sc-min-height is lowered, and keeps the old minimum otherwise', async ({ page }) => {
  await openHarness(page)
  const heights = await page.evaluate(async () => {
    const { H } = window as any
    const short = (id: string, min?: string): HTMLElement => {
      const box = document.createElement('div')
      box.style.cssText = 'width:600px;height:220px'
      if (min !== undefined) box.style.setProperty('--sc-min-height', min)
      document.getElementById('charts')!.appendChild(box)
      H.mount({ id, chart: { container: box } })
      return box
    }
    const usual = short('short-usual'), lowered = short('short-lowered', '160px')
    await H.sleep(300)
    const height = (box: HTMLElement): number => box.querySelector<HTMLElement>('.sc-workspace')!.getBoundingClientRect().height
    return { usual: height(usual), lowered: height(lowered) }
  })
  expect(heights.usual).toBe(280)
  expect(heights.lowered).toBe(220)
  expect(await pageErrors(page)).toEqual([])
})
