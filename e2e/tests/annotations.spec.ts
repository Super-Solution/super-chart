import { test, expect, openHarness, pageErrors, pickTool } from './fixtures'
import type { Page } from '@playwright/test'

// Marks the person can act on: a click on the plot or on a mark is reported, a drag is reported as intent, and the
// chart itself changes nothing.

/** A chart with one level, one marker and a two-target trade plan, and every report collected on `window.__seen`. */
async function setup (page: Page): Promise<void> {
  await openHarness(page)
  await page.evaluate(async () => {
    const w = window as any
    const { pro, container } = w.H.mount()
    const chart = await w.H.ready(pro)
    const root = container.querySelector('.sc-chart [tabindex="0"]') as HTMLElement
    const bars = chart.frame.snapshot.bars
    const at = (back: number): { time: number, price: number } => ({ time: bars[bars.length - back].timestamp, price: bars[bars.length - back].close })
    const marker = at(30), level = at(1)
    const entry = at(60), target = { time: at(45).time, price: entry.price + 4 }, stop = { time: at(45).time, price: entry.price - 4 }
    pro.annotations.setAnnotations('mine', [
      { key: 'level', kind: 'level', anchors: [level], text: 'level' },
      { key: 'marker', kind: 'marker', anchors: [marker], text: 'note', author: 'user', draggable: true },
      { key: 'plan', kind: 'plan', anchors: [entry, target, stop], draggable: true, params: { targets: String(entry.price + 8), stopLabel: '停損' } }
    ])
    await new Promise(resolve => setTimeout(resolve, 200))
    const seen = { plot: [] as any[], clicks: [] as string[], intents: [] as any[] }
    chart.onPlotClick((event: any) => { seen.plot.push(event) })
    pro.onAnnotationClick((hit: any) => { seen.clicks.push(hit.key) })
    pro.onAnnotationIntent((event: any) => { seen.intents.push(event) })
    w.__seen = seen
    w.__marks = { pro, chart, root, marker, level, entry, target, stop }
  })
}
/** Page coordinates of a time and price. */
async function pointOf (page: Page, time: number, price: number): Promise<{ x: number, y: number }> {
  return await page.evaluate(([time, price]) => {
    const { chart, root } = (window as any).__marks
    const p = chart.frame.project(time, price), r = root.getBoundingClientRect()
    return { x: r.left + p.x, y: r.top + p.y }
  }, [time, price])
}
const marks = async (page: Page): Promise<any> => await page.evaluate(() => { const { marker, level, entry, target, stop } = (window as any).__marks; return { marker, level, entry, target, stop } })
const seen = async (page: Page): Promise<{ plot: any[], clicks: string[], intents: any[] }> => await page.evaluate(() => (window as any).__seen)

test('a click on the plot gives its time and price; a pan and an armed drawing tool do not', async ({ page }) => {
  await setup(page)
  const { entry } = await marks(page)
  // Well above every mark, at the entry's bar.
  const spot = await pointOf(page, entry.time, entry.price)
  const y = await page.evaluate(() => { const { root, chart } = (window as any).__marks; return root.getBoundingClientRect().top + chart.frame.model.geometry.top + 40 })
  await page.mouse.click(spot.x, y)
  let now = await seen(page)
  expect(now.plot).toHaveLength(1)
  expect(now.plot[0].pointerType).toBe('mouse')
  // The time under the pointer, not snapped to a bar: the mouse lands within a pixel of the bar it aimed at.
  expect(Math.abs(now.plot[0].timestamp - entry.time)).toBeLessThan(10 * 60_000)
  expect(Number.isFinite(now.plot[0].price)).toBe(true)
  expect(now.clicks).toEqual([])

  await page.mouse.move(spot.x, y); await page.mouse.down(); await page.mouse.move(spot.x + 60, y, { steps: 5 }); await page.mouse.up()
  expect((await seen(page)).plot).toHaveLength(1)

  await pickTool(page, '.chart', 'segment')
  await page.mouse.click(spot.x, y); await page.mouse.click(spot.x + 80, y + 20)
  now = await seen(page)
  expect(now.plot).toHaveLength(1)

  // With the tool put away, a click on the drawing selects it and is not a plot click; a click beside it is.
  await page.evaluate(() => { (window as any).__marks.chart.setDrawingTool(null) })
  await page.mouse.click(spot.x + 40, y + 10)
  expect((await seen(page)).plot).toHaveLength(1)
  await page.mouse.click(spot.x + 300, y + 60)
  expect((await seen(page)).plot).toHaveLength(2)
  expect(await pageErrors(page)).toEqual([])
})

test('a click on a mark or its label names it, draggable or not, and changes nothing', async ({ page }) => {
  await setup(page)
  const { level, marker, entry } = await marks(page)
  const onLevel = await pointOf(page, entry.time, level.price)
  await page.mouse.click(onLevel.x - 150, onLevel.y)
  const onMarker = await pointOf(page, marker.time, marker.price)
  await page.mouse.click(onMarker.x, onMarker.y)
  const now = await seen(page)
  expect(now.clicks).toEqual(['level', 'marker'])
  expect(now.intents.map(event => event.phase)).toEqual(['start', 'cancel'])
  expect(await page.evaluate(() => (window as any).__marks.pro.annotations.getAnnotations('mine').length)).toBe(3)
  expect(await pageErrors(page)).toEqual([])
})

test('a marker drags in time and price, a plan stop in price only, and only the host moves them', async ({ page }) => {
  await setup(page)
  const { marker, entry, stop } = await marks(page)
  const from = await pointOf(page, marker.time, marker.price)
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + 80, from.y - 50, { steps: 5 }); await page.mouse.up()
  let commit = (await seen(page)).intents.find(event => event.phase === 'commit')
  expect(commit.key).toBe('marker')
  expect(commit.anchor).toBe(0)
  expect(commit.time).toBeGreaterThan(marker.time)
  expect(commit.price).toBeGreaterThan(marker.price)
  expect(commit.fromTime).toBe(marker.time)
  expect(await page.evaluate(() => (window as any).__marks.pro.annotations.getAnnotations('mine')[1].anchors[0])).toEqual(marker)

  await page.evaluate(() => { (window as any).__seen.intents.length = 0 })
  const handle = await pointOf(page, entry.time, stop.price)
  await page.mouse.move(handle.x, handle.y); await page.mouse.down(); await page.mouse.move(handle.x + 60, handle.y + 30, { steps: 5 }); await page.mouse.up()
  commit = (await seen(page)).intents.find(event => event.phase === 'commit')
  expect(commit.key).toBe('plan')
  expect(commit.anchor).toBe(2)
  expect(commit.time).toBe(stop.time)
  expect(commit.price).toBeLessThan(stop.price)
  expect((await seen(page)).plot).toEqual([])
  expect(await pageErrors(page)).toEqual([])
})

test('autoscale widens the price scale to a far mark, and removing it narrows it again', async ({ page }) => {
  await setup(page)
  const top = async (): Promise<number> => await page.evaluate(async () => { await new Promise(resolve => setTimeout(resolve, 200)); return (window as any).__marks.chart.frame.panes[0].scale.max })
  const before = await top()
  await page.evaluate(() => {
    const { pro, level } = (window as any).__marks
    pro.annotations.setAnnotations('far', [{ key: 'far', kind: 'level', anchors: [{ time: level.time, price: 400 }] }])
  })
  expect(await top()).toBe(before)
  await page.evaluate(() => {
    const { pro, level } = (window as any).__marks
    pro.annotations.setAnnotations('far', [{ key: 'far', kind: 'level', anchors: [{ time: level.time, price: 400 }], autoscale: true }])
  })
  expect(await top()).toBeGreaterThanOrEqual(400)
  await page.evaluate(() => { (window as any).__marks.pro.annotations.setAnnotations('far', []) })
  expect(await top()).toBe(before)
  expect(await pageErrors(page)).toEqual([])
})

test.describe('touch', () => {
  test.use({ hasTouch: true })

  test('a tap gives the plot point and names the mark under it', async ({ page }) => {
    await setup(page)
    const { marker, level, entry } = await marks(page)
    const onLevel = await pointOf(page, entry.time, level.price)
    await page.touchscreen.tap(onLevel.x - 150, onLevel.y + 8)
    const onMarker = await pointOf(page, marker.time, marker.price)
    await page.touchscreen.tap(onMarker.x + 6, onMarker.y + 6)
    const now = await seen(page)
    expect(now.clicks).toEqual(['level', 'marker'])
    expect(now.plot.map(event => event.pointerType)).toEqual(['touch'])
    expect(await pageErrors(page)).toEqual([])
  })
})
