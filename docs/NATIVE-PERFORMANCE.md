# React Native chart performance

## Reproducing the Android pan benchmark

Build the release version of the React Native example with `EXPO_PUBLIC_CHART_BENCHMARK=1`. The benchmark is an offline scene with 5,000 OHLCV candles, 1,069 synthetic calls and 12 closely spaced AI levels. The fixture uses initials for community markers so network fetch and photo decoding do not affect the comparison. In Streaming mode it replaces the last quote every 200 ms and deliberately occupies JavaScript for 48 ms each time. Idle mode stops the synthetic stream. Let the Activity finish launching and displaying candles before attaching the probe. Reset the viewport before each run.

Run the probe from a computer with Python 3, a JDK, an Android SDK and a connected device. Set `JAVA_HOME` and `ANDROID_HOME`. Supply the foreground application's package and two physical screen points inside its plot. Use the same release host, device, screen mode, scene and coordinates for each revision.

```sh
python scripts/bench-native-android.py --serial emulator-5554 --package io.supersolutions.chartbench --scenario stream --swipe 230 1150 720 1150 --output before.json
python scripts/bench-native-android.py --serial emulator-5554 --package io.supersolutions.chartbench --scenario stream --swipe 230 1150 720 1150 --baseline before.json --output after.json
```

The probe warms up in both directions, then runs six alternating 800 ms swipes. A small Java helper times the Android input command on the device using its monotonic clock. SurfaceFlinger supplies actual presentation timestamps for the app window. FPS is the number of frames presented during the commands divided by their elapsed time. The gap measurements include the gaps between the command boundaries and the first and last presented frames. These are whole-window measurements and include any quote-driven repaints. Visually confirm the candles pan in both directions. [Android FrameTracker](https://android.googlesource.com/platform/frameworks/native/+/refs/heads/main/services/surfaceflinger/FrameTracker.cpp)

The JSON retains frame counts, elapsed time and every gap. A candidate fails the optional comparison when FPS falls by more than 15%, or the 95th-percentile gap rises by more than 15% plus one display refresh. Use repeated paired runs to investigate differences near either threshold. The native motion test independently pauses JS, drives the actual gesture callbacks and checks that translation advances without a React viewport update for each event.

During horizontal dragging and inertia, the UI thread moves a pre-rendered plot strip. The chart holds the active candles, markers and AI annotations until navigation settles or is interrupted, then applies the latest snapshot. A mid-drag buffer refill uses the held data. Drawing, inspection and manual price-scale updates still involve JavaScript.

## Android release results

Android 17 x86_64 emulator, 1080 × 2400, 60 Hz. Both release APKs used the same scene and host dependencies. The baseline used `b43806e` and the candidate used `f95ed53`. Each workload was warmed in both directions.

| Android emulator workload | Previous FPS | Updated FPS | Previous p95 gap | Updated p95 gap |
| --- | ---: | ---: | ---: | ---: |
| Quotes and simulated JS load | 6.84 | 27.79 | 233.4 ms | 62.9 ms |
| Static quotes | 8.60 | 31.89 | 182.3 ms | 40.3 ms |

The measured interval includes Android input command dispatch, and the counter includes all frames presented by the window. These numbers characterize this emulator and workload. [Per-swipe counts, elapsed time and frame gaps](qa/native-pan-android.json)

## Cost of live indicators

A live quote replacement or append retains the shared engine's historical indicator checkpoints. Supported built-ins recompute the affected suffix. Corrected or prepended history triggers a full recalculation. Opaque user formulas still receive the complete series because a formula can depend on a future candle or arbitrary extension fields. The native adapter checks the input prefix and copies row references when making a new React snapshot.

A Windows Node 22.23.5 comparison used 23 paired warm updates to the last candle. Each input was already normalized, with MA, EMA, RSI, MACD, BOLL, KDJ and VOL enabled. Times include the adapter, kernels and result rows. React rendering and native presentation are measured separately by the Android probe.

| Bars | Previous p50 / p95 | Incremental p50 / p95 |
| ---: | ---: | ---: |
| 1,000 | 1.52 / 2.33 ms | 0.17 / 0.49 ms |
| 25,000 | 33.46 / 100.91 ms | 1.61 / 2.63 ms |

The 25,000-bar regression test checks row reuse and numerical parity with a full calculation. The package check bundles individual exports from the actual built ESM entry. Core JavaScript in the package fell from 474,906 to 349,065 bytes. Its sum of individually gzipped files fell from 118,595 to 102,754 bytes. A minified consumer importing only `derivePrecision` went from 28,332 to 397 bytes.

## Community markers

Using 1,069 synthetic calls and 45 one-candle pans at a fixed zoom in a 400 × 540 chart, compare the portrait nearest each previously visible interior group after subtracting one candle's displacement. Use a 24-point matching radius and exclude groups entering or leaving the chart. In this fixture the previous layout changed representative in 270 of 270 matched comparisons. The candle-index layout changed representative in 0 of 273. Changing zoom can still change group membership.

## Interaction checks

The Android release also ran [precision drawing and axis gestures](qa/native-drawing.md) and [TalkBack with standard and enlarged text](qa/native-accessibility.md).
