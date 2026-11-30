import { describe, expect, it } from 'vitest'
import { squeezeMomentum, connorsRsi, relativeVigor, knowSureThing, ulcerIndex, accelerator, balanceOfPower, elderRay, volumeOscillator, chaikinOscillator, chandeMomentum, choppiness, coppock, dpo, fisher, linearRegression, massIndex, ppo } from './taExtra'
import { ema, sma } from './ta'

const ramp = Array.from({ length: 40 }, (_, i) => 100 + i)

describe('ppo', () => {
  it('is the EMA gap as a percent of the slow EMA, and its hist is line minus signal', () => {
    const r = ppo(ramp, 3, 6, 4)
    const f = ema(ramp, 3), s = ema(ramp, 6)
    const i = 20
    expect(r.ppo[i]).toBeCloseTo(((f[i] as number) - (s[i] as number)) / (s[i] as number) * 100, 10)
    expect(r.hist[i]).toBeCloseTo((r.ppo[i] as number) - (r.signal[i] as number), 10)
    expect(r.ppo[0]).toBeNull()
  })
  it('gives null, not a number, where the slow EMA is zero', () => {
    expect(ppo(new Array(20).fill(0), 2, 4, 3).ppo.every(v => v === null)).toBe(true)
  })
})

describe('chaikinOscillator', () => {
  it('is zero when the close is always mid-range, since nothing accumulates', () => {
    const h = new Array(30).fill(11), l = new Array(30).fill(9), c = new Array(30).fill(10), v = new Array(30).fill(100)
    expect(chaikinOscillator(h, l, c, v, 3, 10).filter(x => x !== null).every(x => x === 0)).toBe(true)
  })
  it('turns positive when closes sit at the highs on volume', () => {
    const h = new Array(30).fill(11), l = new Array(30).fill(9), c = new Array(30).fill(11), v = Array.from({ length: 30 }, (_, i) => 100 + i * 10)
    const out = chaikinOscillator(h, l, c, v, 3, 10)
    expect(out[29]).toBeGreaterThan(0)
  })
})

describe('dpo', () => {
  it('is the price len/2+1 bars back minus the average now', () => {
    const out = dpo(ramp, 10), average = sma(ramp, 10)
    expect(out[20]).toBeCloseTo(ramp[20 - 6] - (average[20] as number), 10)
    expect(out[3]).toBeNull()
  })
  it('is flat for a straight ramp, because the trend is what it removes', () => {
    const out = dpo(ramp, 10).filter(x => x !== null) as number[]
    expect(Math.max(...out) - Math.min(...out)).toBeCloseTo(0, 10)
  })
})

describe('linearRegression', () => {
  it('follows a straight line exactly and has no width', () => {
    const r = linearRegression(ramp, 10, 2)
    expect(r.mid[39]).toBeCloseTo(139, 10)
    expect((r.upper[39] as number) - (r.lower[39] as number)).toBeCloseTo(0, 8)
    expect(r.mid[8]).toBeNull()
  })
  it('widens on noise and keeps the middle between the bands', () => {
    const noisy = ramp.map((v, i) => v + (i % 2 === 0 ? 3 : -3))
    const r = linearRegression(noisy, 10, 2)
    expect((r.upper[30] as number) - (r.lower[30] as number)).toBeGreaterThan(5)
    expect(r.mid[30]).toBeGreaterThan(r.lower[30] as number)
    expect(r.mid[30]).toBeLessThan(r.upper[30] as number)
  })
  it('skips a window with a gap', () => {
    const gap = ramp.slice(); gap[25] = null
    expect(linearRegression(gap, 10, 2).mid[30]).toBeNull()
    expect(linearRegression(gap, 10, 2).mid[39]).not.toBeNull()
  })
})

describe('fisher', () => {
  it('rises in an uptrend and its trigger is the previous value', () => {
    const high = ramp.map(v => v + 1), low = ramp.map(v => v - 1)
    const r = fisher(high, low, 9)
    expect((r.fisher[39] as number)).toBeGreaterThan(0)
    expect(r.trigger[20]).toBe(r.fisher[19])
  })
  it('stays finite on a flat market', () => {
    const r = fisher(new Array(30).fill(10), new Array(30).fill(10), 9)
    expect(r.fisher.every(v => v === null || Number.isFinite(v))).toBe(true)
  })
})

describe('choppiness', () => {
  it('is near 0 on a straight trend and near 100 when price whips inside a range', () => {
    const up = Array.from({ length: 40 }, (_, i) => 100 + i)
    const trend = choppiness(up.map(v => v + 0.5), up.map(v => v - 0.5), up, 14)
    expect(trend[39]).toBeLessThan(25)
    const wave = Array.from({ length: 40 }, (_, i) => 100 + (i % 2 === 0 ? 4 : -4))
    const chop = choppiness(wave.map(v => v + 0.5), wave.map(v => v - 0.5), wave, 14)
    expect(chop[39]).toBeGreaterThan(75)
  })
  it('gives null where the window has no range, and before len bars exist', () => {
    const flat = new Array(30).fill(10)
    expect(choppiness(flat, flat, flat, 14).every(v => v === null)).toBe(true)
    expect(choppiness(ramp, ramp, ramp, 14)[5]).toBeNull()
  })
})

describe('coppock', () => {
  it('is the weighted average of the two rates of change on a steady climb', () => {
    const out = coppock(ramp, 14, 11, 10)
    const rate = (i: number, n: number) => 100 * (ramp[i] - ramp[i - n]) / ramp[i - n]
    const sums = (i: number) => rate(i, 14) + rate(i, 11)
    let weighted = 0
    for (let k = 0; k < 10; k++) weighted += (k + 1) * sums(39 - 9 + k)
    expect(out[39]).toBeCloseTo(weighted / 55, 10)
    expect(out[10]).toBeNull()
  })
})

describe('balanceOfPower', () => {
  it('is 1 for a bar closing on its high from its low, -1 the other way, and smooths by the average', () => {
    const o = [10, 12, 10, 12], h = [12, 12, 12, 12], l = [10, 10, 10, 10], c = [12, 10, 12, 10]
    expect(balanceOfPower(o, h, l, c, 1)).toEqual([1, -1, 1, -1])
    expect(balanceOfPower(o, h, l, c, 2)).toEqual([null, 0, 0, 0])
  })
  it('has no reading for a bar with no range', () => {
    expect(balanceOfPower([5], [5], [5], [5], 1)).toEqual([null])
  })
})

describe('massIndex', () => {
  it('is the sum length when the range is steady, since both EMAs agree', () => {
    const h = new Array(60).fill(11), l = new Array(60).fill(9)
    const out = massIndex(h, l, 9, 25)
    expect(out[59]).toBeCloseTo(25, 10)
    expect(out[10]).toBeNull()
  })
  it('rises above the sum length when the range widens', () => {
    const h = Array.from({ length: 60 }, (_, i) => 11 + (i > 45 ? (i - 45) * 0.5 : 0)), l = new Array(60).fill(9)
    expect(massIndex(h, l, 9, 25)[59] as number).toBeGreaterThan(25)
  })
})

describe('chandeMomentum', () => {
  it('is 100 on a pure climb, -100 on a pure fall and 0 when gains equal losses', () => {
    expect(chandeMomentum(ramp, 9)[20]).toBe(100)
    expect(chandeMomentum([...ramp].reverse(), 9)[20]).toBe(-100)
    const zig = Array.from({ length: 30 }, (_, i) => 100 + (i % 2))
    expect(chandeMomentum(zig, 10)[20]).toBeCloseTo(0, 10)
  })
  it('gives null when nothing moved', () => {
    expect(chandeMomentum(new Array(20).fill(5), 9)[15]).toBeNull()
  })
})

describe('volumeOscillator', () => {
  it('is zero for steady volume and positive when volume is picking up', () => {
    expect(volumeOscillator(new Array(30).fill(100), 5, 10)[29]).toBeCloseTo(0, 10)
    expect(volumeOscillator(Array.from({ length: 30 }, (_, i) => 100 + i * 5), 5, 10)[29] as number).toBeGreaterThan(0)
  })
  it('gives null where the slow EMA is zero', () => {
    expect(volumeOscillator(new Array(30).fill(0), 5, 10).every(v => v === null)).toBe(true)
  })
})

describe('elderRay', () => {
  it('measures the high and the low against the EMA of the close', () => {
    const close = new Array(30).fill(10), high = new Array(30).fill(12), low = new Array(30).fill(9)
    const { bull, bear } = elderRay(high, low, close, 13)
    expect(bull[29]).toBeCloseTo(2, 10)
    expect(bear[29]).toBeCloseTo(-1, 10)
    expect(bull[5]).toBeNull()
  })
})

describe('accelerator', () => {
  it('is zero on a straight line, where the awesome oscillator is constant', () => {
    const line = Array.from({ length: 80 }, (_, i) => 100 + i)
    const out = accelerator(line.map(v => v + 1), line.map(v => v - 1), 5, 34, 5)
    expect(out[79]).toBeCloseTo(0, 8)
    expect(out[20]).toBeNull()
  })
  it('turns negative when the climb stalls and prices roll over', () => {
    const roll = Array.from({ length: 80 }, (_, i) => 100 + (i < 50 ? i : 100 - i))
    expect(accelerator(roll.map(v => v + 1), roll.map(v => v - 1), 5, 34, 5)[60] as number).toBeLessThan(0)
  })
})

describe('knowSureThing', () => {
  it('is the weighted sum of the four averaged rates of change, and null until all four exist', () => {
    const climb = Array.from({ length: 80 }, (_, i) => 100 * 1.01 ** i)
    const { kst, signal } = knowSureThing(climb, [10, 15, 20, 30], [10, 10, 10, 15], 9)
    expect(kst[30]).toBeNull()
    const roc = (n: number, i: number) => 100 * (climb[i] - climb[i - n]) / climb[i - n]
    const avg = (n: number, m: number, i: number) => { let t = 0; for (let k = 0; k < m; k++) t += roc(n, i - k); return t / m }
    const i = 79
    expect(kst[i]).toBeCloseTo(avg(10, 10, i) + 2 * avg(15, 10, i) + 3 * avg(20, 10, i) + 4 * avg(30, 15, i), 8)
    expect(signal[i]).not.toBeNull()
  })
})

describe('ulcerIndex', () => {
  it('is zero while price only rises, and grows with the depth of a drawdown', () => {
    const up = Array.from({ length: 40 }, (_, i) => 100 + i)
    expect(ulcerIndex(up, 14)[39]).toBe(0)
    const dip = [...up.slice(0, 30), ...Array.from({ length: 10 }, (_, i) => 129 - i * 2)]
    const shallow = [...up.slice(0, 30), ...Array.from({ length: 10 }, (_, i) => 129 - i)]
    expect(ulcerIndex(dip, 14)[39] as number).toBeGreaterThan(ulcerIndex(shallow, 14)[39] as number)
  })
  it('is null before a full window exists', () => {
    expect(ulcerIndex(ramp, 14)[5]).toBeNull()
  })
})

describe('relativeVigor', () => {
  it('is 1 when every bar closes on its high from its open at the low, and reads from the fourth bar on', () => {
    const open = new Array(30).fill(10), low = new Array(30).fill(10), high = new Array(30).fill(12), close = new Array(30).fill(12)
    const { rvi, signal } = relativeVigor(open, high, low, close, 10)
    expect(rvi[11]).toBeNull()
    expect(rvi[12]).toBeCloseTo(1, 10)
    expect(signal[15]).toBeCloseTo(1, 10)
  })
  it('gives null where every bar has no range', () => {
    const flat = new Array(30).fill(5)
    expect(relativeVigor(flat, flat, flat, flat, 10).rvi.every(v => v === null)).toBe(true)
  })
})

describe('connorsRsi', () => {
  it('stays within 0 to 100 and is high after a long climb, low after a long fall', () => {
    const up = Array.from({ length: 150 }, (_, i) => 100 + i * 0.5 + Math.sin(i) * 0.3)
    const down = Array.from({ length: 150 }, (_, i) => 200 - i * 0.5 + Math.sin(i) * 0.3)
    const hi = connorsRsi(up, 3, 2, 100)[149] as number, lo = connorsRsi(down, 3, 2, 100)[149] as number
    expect(hi).toBeGreaterThan(50); expect(lo).toBeLessThan(50)
    for (const v of connorsRsi(up, 3, 2, 100)) if (v !== null) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(100) }
  })
  it('is null until the rank window and the RSIs exist', () => {
    expect(connorsRsi(ramp, 3, 2, 100).every(v => v === null)).toBe(true)
    expect(connorsRsi(ramp, 3, 2, 20)[10]).toBeNull()
  })
})

describe('squeezeMomentum', () => {
  it('flags a squeeze when price goes quiet inside a wide Keltner channel, and not while it swings', () => {
    // wide bars (true range 4) around a nearly flat close: bands are narrow, channel is wide
    const n = 60
    const calm = Array.from({ length: n }, (_, i) => 100 + (i % 2) * 0.1)
    const quiet = squeezeMomentum(calm.map(v => v + 2), calm.map(v => v - 2), calm, 20, 2, 20, 1.5)
    expect(quiet.on[59]).toBe(1)
    // a steep ramp of narrow bars: the closes spread wide (stdev about 29) while each true range is only about 5
    const wild = Array.from({ length: n }, (_, i) => 100 + i * 5)
    const loud = squeezeMomentum(wild.map(v => v + 0.1), wild.map(v => v - 0.1), wild, 20, 2, 20, 1.5)
    expect(loud.on[59]).toBeNull()
    expect(quiet.on[10]).toBeNull()
  })
  it('has positive momentum on a steady climb that closes above the range middle, negative on a fall', () => {
    const up = Array.from({ length: 80 }, (_, i) => 100 + i)
    const rise = squeezeMomentum(up.map(v => v + 1), up.map(v => v - 1), up, 20, 2, 20, 1.5)
    expect(rise.momentum[79] as number).toBeGreaterThan(0)
    const down = [...up].reverse()
    const fall = squeezeMomentum(down.map(v => v + 1), down.map(v => v - 1), down, 20, 2, 20, 1.5)
    expect(fall.momentum[79] as number).toBeLessThan(0)
  })
})
