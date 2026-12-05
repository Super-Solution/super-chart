# Super Chart for React Native

A native financial chart view for iOS and Android. The application supplies OHLCV bars with Unix millisecond timestamps and gives the view a height. React, React Native and `react-native-svg` are peer dependencies.

```tsx
import { SuperChart, type MarketBar } from '@supersolutions/super-chart-react-native'

export function PriceChart({ bars }: { bars: MarketBar[] }) {
  return <SuperChart symbol="BTC/USD" period="1h" bars={bars} style={{ height: 320 }} />
}
```

Drag horizontally for history, pinch around the point of interest and hold a candle to inspect it. Set `interactionMode` for an embedded chart, provide `onInspect` for a custom quote header and use `onChartPress` for host interaction. The same core powers technical indicators, viewport math, drawings and AI annotation templates across platforms.

Use `annotations` for host-owned AI marks and `markers` for time-and-price events. Nearby avatars share a target. `onMarkerPress` receives its members so the app can show a native sheet. Keep market selection, authentication, networking, AI prompts, persistent storage and source links in the host.

Run the [standalone Expo example](https://github.com/Super-Solution/super-chart/tree/main/examples/react-native) to try the package from a checkout.
