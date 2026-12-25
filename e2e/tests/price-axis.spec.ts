import { test, expect, openHarness, pageErrors } from './fixtures'

// Price-axis scaling feels continuous: each input changes the range a little on every frame, in one direction, about
// the price under the pointer, and lands where the gesture asked; a double-click glides back to the automatic range.
// Every check reads the range the chart drew per animation frame.

interface Run { spans: number[], anchors: number[], first: number, last: number }

test('wheel notches, a trackpad stream, an axis drag and a double-click change the price range smoothly', async ({ page }) => {
  await openHarness(page)
  await page.evaluate(async () => {
    const { H } = window as any
    // Motion on (the harness turns it off by default): the double-click glides back through the automatic range's easing.
    const { pro, container } = H.mount({ chart: { chart: { animation: true } } })
    const chart = await H.ready(pro)
    await new Promise(resolve => setTimeout(resolve, 600))
    const root = container.querySelector('.sc-chart [tabindex="0"]') as HTMLElement
    const r = root.getBoundingClientRect(), g = chart.frame.model.geometry
    const w = window as any
    w.__axis = { chart, root, x: r.left + (g.right + g.width) / 2, y: r.top + g.top + (g.bottom - g.top) * 0.3, mid: r.top + (g.top + g.bottom) / 2, plotHeight: g.plotHeight }
    // Record every frame's span and the price at the pointer height.
    w.__samples = { spans: [] as number[], anchors: [] as number[] }
    const loop = (): void => {
      const s = chart.frame.panes[0].scale
      w.__samples.spans.push(s.max - s.min); w.__samples.anchors.push(s.value(w.__axis.y - r.top))
      requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
  })
  const axis = await page.evaluate(() => { const a = (window as any).__axis; return { x: a.x, y: a.y, mid: a.mid, plotHeight: a.plotHeight } })
  const record = async (input: () => Promise<void>): Promise<Run> => {
    await page.evaluate(() => { const s = (window as any).__samples; s.spans.length = 0; s.anchors.length = 0 })
    await input()
    await page.waitForTimeout(450)
    const s = await page.evaluate(() => { const s = (window as any).__samples; return { spans: s.spans.slice(), anchors: s.anchors.slice() } })
    return { ...s, first: s.spans[0], last: s.spans[s.spans.length - 1] }
  }
  // No frame scales by more than `step` (log), and the span only moves one way.
  const smooth = (run: Run, direction: 1 | -1, step: number): void => {
    let changing = 0
    for (let i = 1; i < run.spans.length; i++) {
      const log = Math.log(run.spans[i] / run.spans[i - 1])
      expect(Math.abs(log)).toBeLessThanOrEqual(step)
      expect(log * direction).toBeGreaterThanOrEqual(-1e-9)
      if (Math.abs(log) > 1e-9) changing++
    }
    expect(changing).toBeGreaterThan(3)
  }
  const fit = async (): Promise<void> => {
    await page.evaluate(() => { const c = (window as any).__axis.chart; c.setLayout({ priceScale: { ...c.getLayoutOptions().priceScale, range: undefined } }) })
    await page.waitForTimeout(700)
  }

  await page.mouse.move(axis.x, axis.y)
  // Three mouse notches up: about 16% each, glided over several frames, the price under the pointer fixed.
  const notches = await record(async () => { for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -100); await page.waitForTimeout(80) } })
  smooth(notches, -1, 0.1)
  expect(notches.last / notches.first).toBeCloseTo(Math.exp(-0.45), 2)
  const drift = Math.max(...notches.anchors) - Math.min(...notches.anchors)
  expect(drift / notches.first).toBeLessThan(0.002)

  // A trackpad stream of forty 4 px deltas: 160 px in all, in tiny steps, never compounding.
  await fit()
  const stream = await record(async () => {
    await page.evaluate(async () => {
      const a = (window as any).__axis
      for (let i = 0; i < 40; i++) {
        a.root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: a.x, clientY: a.y, deltaY: -4 }))
        await new Promise(resolve => setTimeout(resolve, 8))
      }
    })
  })
  smooth(stream, -1, 0.03)
  expect(stream.last / stream.first).toBeCloseTo(Math.exp(-160 * 0.0015), 2)

  // A line-mode wheel (Firefox) counts 16 px a line: three lines are one 48 px step.
  await fit()
  const lines = await record(async () => {
    await page.evaluate(() => { const a = (window as any).__axis; a.root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: a.x, clientY: a.y, deltaY: 3, deltaMode: 1 })) })
  })
  smooth(lines, 1, 0.05)
  expect(lines.last / lines.first).toBeCloseTo(Math.exp(48 * 0.0015), 2)

  // Dragging the axis down 150 px scales by exp(2 * 150 / plot height), however many moves it takes.
  await fit()
  const drag = await record(async () => {
    await page.mouse.move(axis.x, axis.mid); await page.mouse.down()
    for (let i = 1; i <= 15; i++) { await page.mouse.move(axis.x, axis.mid + i * 10); await page.waitForTimeout(16) }
    await page.mouse.up()
  })
  smooth(drag, 1, 0.1)
  expect(drag.last / drag.first).toBeCloseTo(Math.exp(2 * 150 / axis.plotHeight), 2)

  // A double-click glides back to the automatic range over several frames instead of jumping.
  const reset = await record(async () => { await page.mouse.dblclick(axis.x, axis.mid) })
  smooth(reset, -1, 0.15)
  expect(await page.evaluate(() => (window as any).__axis.chart.getLayoutOptions().priceScale?.range)).toBeUndefined()
  expect(await pageErrors(page)).toEqual([])
})
