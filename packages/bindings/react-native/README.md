# Super Chart for React Native

A native financial chart view for iOS and Android. The application supplies OHLCV bars with Unix millisecond timestamps and gives the view a height. The host supplies React Native with Fabric, React, native SVG, Gesture Handler 3, Reanimated 4 and a matching Worklets runtime. See the exact peer ranges in the package manifest. Rebuild the app after installing native peers. Bare React Native hosts must put `react-native-worklets/plugin` last in the Babel plugins list. [Reanimated installation](https://docs.swmansion.com/react-native-reanimated/docs/fundamentals/getting-started/)

```tsx
import { SuperChart, type MarketBar } from '@supersolutions/super-chart-react-native'

export function PriceChart({ bars }: { bars: MarketBar[] }) {
  return <SuperChart symbol="BTC/USD" period="1h" bars={bars} style={{ height: 320 }} />
}
```

Drag horizontally for history, release to coast, pinch around a point of interest or hold a candle to inspect it. The automatic price range eases to fit what is in view, and the zoom handle method and the return to the latest bar glide; set nimation={false} to make them land at once (the system's reduced-motion setting does the same) or tune them with motion. Drag the price axis vertically to change its range and double-tap the axis to return to automatic scaling. During a horizontal drag, the UI thread moves a strip with one extra plot width on each side. JavaScript replenishes the strip as it approaches an edge. Set `interactionMode` for an embedded chart, provide `onInspect` for a custom quote header and use `onChartPress` for host interaction. The same core powers technical indicators, viewport math, drawings and AI annotation templates across platforms.

While placing a drawing anchor, drag to aim with the offset crosshair and magnifier. Nearby candle open, high, low and close values provide snap targets. Set `drawingMagnet={false}` for unrestricted placement.

Use `annotations` for host-owned AI marks and `markers` for time-and-price events. Avatars share stable candle-index buckets at a given zoom. Overlapping AI labels expose a count that opens the full list. Screen-reader users can focus the visible groups and annotations. `onMarkerPress` receives its members so the app can show a native sheet. Keep market selection, authentication, networking, AI prompts, persistent storage and source links in the host.

Run the [standalone Expo example](https://github.com/Super-Solution/super-chart/tree/main/examples/react-native) to try the package from a checkout.

## Depth heatmap

Pass `depthHeatmap={{ snapshots, options: { maxAgeMs: 60_000 } }}` to paint snapshots beneath the candles. Each snapshot has a millisecond `timestamp` and `levels` of `[price, size]` pairs. Use one unit per chart. Set `maxAgeMs` to limit how long the renderer carries each snapshot forward. Use `onDepthHeatmapPress` for the selected cell and its surrounding values. The chart and heatmap use the same buffered scale and coordinates.

For a grid calculated by the host, `renderUnderlay(frame)` accepts React Native SVG elements in the buffered price-pane coordinates. Draw cursor overlays through `renderOverlay`, which uses visible viewport coordinates.
