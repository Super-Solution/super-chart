import { test, expect, openHarness, pageErrors } from './fixtures'

// Navigation glides to its place when motion is on, and lands there at once when it is off or the system asks for less movement.

async function mount (page: import('@playwright/test').Page, animation: boolean): Promise<void> {
  await openHarness(page)
  await page.evaluate(async animationOn => {
    const { H } = window as any
    const { pro } = H.mount({ chart: { chart: { animation: animationOn, indicators: [] } } })
    ;(window as any).chart = await H.ready(pro)
    await H.sleep(200)
  }, animation)
}

// Pan far from the latest bar, jump back, and report where the right edge stood straight after, and once the glide had time to finish.
const jumpBack = (page: import('@playwright/test').Page): Promise<{ away: number, now: number, later: number, target: number }> => page.evaluate(async () => {
  const chart = (window as any).chart, sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
  chart.view.pan(-150); await sleep(800)
  const away = chart.view.getSnapshot().viewport.i1
  chart.view.followLatest()
  await new Promise(resolve => requestAnimationFrame(resolve))
  const now = chart.view.getSnapshot().viewport.i1
  await sleep(2000)
  const end = chart.view.getSnapshot()
  return { away, now, later: end.viewport.i1, target: end.length - 1 + 12 }
})

test('with motion on, a jump to the latest bar glides there instead of landing at once', async ({ page }) => {
  await mount(page, true)
  const r = await jumpBack(page)
  expect(r.now).toBeGreaterThan(r.away)
  expect(r.now).toBeLessThan(r.target - 20)
  expect(Math.abs(r.later - r.target)).toBeLessThan(0.05)
  expect(await pageErrors(page)).toEqual([])
})

test('with animation off the jump to the latest bar lands at once', async ({ page }) => {
  await mount(page, false)
  const r = await jumpBack(page)
  expect(r.now).toBeCloseTo(r.target, 5)
  expect(await pageErrors(page)).toEqual([])
})

test('the system asking for reduced motion lands the jump at once even with animation on', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mount(page, true)
  const r = await jumpBack(page)
  expect(r.now).toBeCloseTo(r.target, 5)
  expect(await pageErrors(page)).toEqual([])
})
