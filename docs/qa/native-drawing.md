# Android chart gestures and precision drawing

These checks used the release build of the [offline chart example](../../examples/react-native/PerformanceScenario.tsx) at `f95ed53` on a 1080 × 2400 Android 17 x86_64 emulator at 2.625 pixels per dp. The chart displayed 5,000 candles. The first four interactions used Idle mode.

| Gesture | Observed result |
| --- | --- |
| Pan with momentum | A 194 px drag over 115 ms continued moving after touch-up. The same drag over 2.2 seconds settled at a different candle. |
| Scale the price axis | Dragging vertically within the right gutter changed the scale and candle heights. Double-tapping the gutter restored the exact original pixels in both the measured price plot and the axis. |
| Place a precise anchor | The fixture candle low was 24,359.29 at pixel (174, 891). The finger held at (176, 1006). The dashed crosshair snapped to (174, 891), 115 px above the finger. The magnifier showed the candle wicks and a 24,359.29 price label on the opposite side of the chart. |
| Finish a trend line | Releasing the first anchor and tapping a second point committed the line. The host displayed `Drawing complete` and returned the tool button to `Draw`. |
| Keep receiving quotes during navigation | With a new quote and a 48 ms JS stall every 200 ms, paired screenshots showed 4,248 changed pixels in the fixed price gutter before the gesture. During a continuous drag the plot moved, with 236,838 changed plot pixels and zero changed gutter pixels. After release, 1,158 gutter pixels changed between subsequent live quotes. |

| Aiming at the candle low | Committed trend line | Price axis after a vertical drag |
| --- | --- | --- |
| <img src="./native-drawing-aim.png" width="224" alt="Crosshair anchored to the wick and a magnifier beside the chart"> | <img src="./native-drawing-complete.png" width="224" alt="The two-point trend line and host confirmation"> | <img src="./native-drawing-axis.png" width="224" alt="Candles and right-side prices after dragging the price axis"> |

To reproduce, switch the example to Idle and tap Reset. Drag the plot slowly and quickly through the same distance. Reset, drag vertically within the right price axis, then double-tap that axis. Choose Draw and hold slightly below a candle wick before placing the second anchor.
