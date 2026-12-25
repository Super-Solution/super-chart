import { describe, expect, it } from 'vitest'
import { linkCharts, type LinkableChart } from './linkCharts'

interface Fake extends LinkableChart { point: (time: number | null) => void, move: (from: number, to: number) => void, crosshairs: Array<number | null>, ranges: Array<[number, number]> }

function fake (): Fake {
  const pointers = new Set<(time: number | null) => void>(), movers = new Set<(range: { from: number, to: number }) => void>()
  const crosshairs: Array<number | null> = [], ranges: Array<[number, number]> = []
  return {
    crosshairs,
    ranges,
    onCrosshair: listener => { pointers.add(listener); return () => { pointers.delete(listener) } },
    setSyncedCrosshair: time => { crosshairs.push(time) },
    onVisibleTimeRange: listener => { movers.add(listener); return () => { movers.delete(listener) } },
    setVisibleTimeRange: (from, to) => { ranges.push([from, to]); return true },
    point: time => { for (const listener of pointers) listener(time) },
    move: (from, to) => { for (const listener of movers) listener({ from, to }) }
  }
}

describe('linkCharts', () => {
  it('passes the crosshair and the time range to the other charts, never back to the source', () => {
    const a = fake(), b = fake(), c = fake()
    linkCharts([a, b, c])
    a.point(5); b.move(1, 2)
    expect([a.crosshairs, b.crosshairs, c.crosshairs]).toEqual([[], [5], [5]])
    expect([a.ranges, b.ranges, c.ranges]).toEqual([[[1, 2]], [], [[1, 2]]])
  })

  it('links only what is asked, and unlinking stops both and clears the mirrored crosshair', () => {
    const a = fake(), b = fake()
    linkCharts([a, b], { range: false })
    a.move(1, 2)
    expect(b.ranges).toEqual([])
    const c = fake(), d = fake()
    const unlink = linkCharts([c, d])
    unlink()
    c.point(9); c.move(3, 4)
    expect(d.crosshairs).toEqual([null])
    expect(d.ranges).toEqual([])
  })

  it('a chart that was disposed does not stop the others', () => {
    const a = fake(), gone = fake(), c = fake()
    gone.setSyncedCrosshair = () => { throw new Error('disposed') }
    const unlink = linkCharts([a, gone, c])
    a.point(7)
    expect(c.crosshairs).toEqual([7])
    expect(unlink).not.toThrow()
  })
})
