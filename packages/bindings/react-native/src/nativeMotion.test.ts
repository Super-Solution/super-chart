import { afterEach, expect, it, vi } from 'vitest'
import { buildEngineFrame, type MarketBar } from '@supersolutions/super-chart-core'
import { createChartGestures } from './gestures'
import { snapshotForWindow } from './model'
import { useChartMotion } from './nativeMotion'

/** Drive the shipped native callbacks with a paused JS queue. Device frame time is measured separately. */
const scheduler = vi.hoisted(() => ({
  rn: [] as Array<() => void>,
  frame: () => { /* The animated reaction installs the frame callback during mount. */ },
  translate: () => 0,
  decay: vi.fn()
}))
vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof import('react')>(),
  useRef: <T>(current: T) => ({ current }),
  useCallback: <T>(callback: T) => callback,
  useLayoutEffect: (effect: () => void) => effect(),
  useEffect: vi.fn()
}))
vi.mock('react-native-gesture-handler', () => ({
  useManualGesture: (config: unknown) => config,
  GestureStateManager: { activate: vi.fn(), fail: vi.fn(), deactivate: vi.fn() }
}))
vi.mock('react-native-worklets', () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => scheduler.rn.push(() => fn(...args)),
  scheduleOnUI: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args)
}))
vi.mock('react-native-reanimated', () => ({
  useSharedValue: <T>(value: T) => ({ value }),
  cancelAnimation: vi.fn(),
  useAnimatedReaction: <T>(read: () => T, react: (state: T) => void) => { scheduler.frame = () => react(read()) },
  useAnimatedStyle: (read: () => { transform: [{ translateX: number }] }) => {
    scheduler.translate = () => read().transform[0].translateX
    return {}
  },
  withDecay: (config: { velocity: number }, complete: (finished: boolean) => void) => { scheduler.decay(config, complete); return 0 }
}))

afterEach(() => { vi.restoreAllMocks(); scheduler.rn.length = 0; scheduler.decay.mockClear() })

it('keeps a drag on the UI runtime across 120 pointer samples with JS paused, requests one refill, and passes velocity to native decay', () => {
  const bars: MarketBar[] = Array.from({ length: 750 }, (_, i) => ({ timestamp: i + 1, open: 5, high: 7, low: 4, close: 6 }))
  const view = { i0: 300, i1: 359 }
  const frame = buildEngineFrame(snapshotForWindow(bars, view, 'candles'), bars, [], 390, 600)
  const commit = vi.fn()
  const navigation = vi.fn()
  const input = createChartGestures(() => ({ frame, mode: 'chart', drawing: false, layers: {
    begin: () => false, tap: () => false, move: vi.fn(), end: vi.fn(), cancel: vi.fn(), finishPath: vi.fn()
  }, inspect: vi.fn(), reset: vi.fn(), changeViewport: commit }))
  const extra = frame.model.geometry.plotWidth
  const { gesture } = useChartMotion({ frame, input, mode: 'chart', drawing: false, regions: [],
    extra, commit, navigation, axisStart: vi.fn(), axisMove: vi.fn(), axisTap: vi.fn() })
  const event = (x: number) => {
    const finger = { x, y: 110, id: 1 }
    return { handlerTag: 1, allTouches: [finger], changedTouches: [finger] }
  }
  // The mocked RNGH registration returns the actual callbacks supplied by the binding.
  const native = gesture as unknown as Record<'onTouchesDown' | 'onTouchesMove' | 'onTouchesUp', (e: ReturnType<typeof event>) => void>
  let time = 0
  vi.spyOn(performance, 'now').mockImplementation(() => time)
  native.onTouchesDown(event(20))
  for (let i = 1; i <= 120; i++) {
    time += 8
    native.onTouchesMove(event(20 + i * 2))
    scheduler.frame()
  }
  expect(commit).not.toHaveBeenCalled()
  expect(scheduler.translate()).toBeCloseTo(240)
  // Down, navigation began, one refill. None of the 120 samples queued a React viewport update.
  expect(scheduler.rn).toHaveLength(3)
  native.onTouchesUp(event(260))
  expect(scheduler.decay).toHaveBeenCalledOnce()
  const release = scheduler.decay.mock.calls[0][0]
  expect(release.velocity).toBeCloseTo(-250)
  expect(release.velocityFactor).toBeCloseTo(59 / extra)
  // Resuming JS during a coast may refill the buffer but must not unfreeze the live inputs.
  for (const queued of scheduler.rn.splice(0)) queued()
  expect(navigation.mock.calls).toEqual([[true]])
  scheduler.decay.mock.calls[0][1](true)
  for (const queued of scheduler.rn.splice(0)) queued()
  expect(navigation.mock.calls).toEqual([[true], [false]])
  expect(commit).toHaveBeenCalledTimes(2)
})
