# @supersolutions/super-chart-core

Renderer-free chart core: market-data contracts and loader, series and TA, indicators,
drawings, frame and workspace models, bar replay, analysis detectors and the React
Native lifecycle. No DOM; runs in Node, workers and React Native.

Entries: `.` (everything renderer-free), `/native` (adds the RN lifecycle adapters),
`/indicators` (54 technical and 19 classic definitions).

```sh
npm install @supersolutions/super-chart-core
```

ESM only: from CommonJS, `require()` fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`; use `import`, or `await import('@supersolutions/super-chart-core')`.

```ts
import { TECHNICAL_INDICATOR_DEFINITIONS } from '@supersolutions/super-chart-core/indicators'
import type { Datafeed, MarketBar } from '@supersolutions/super-chart-core'

// A datafeed is the one thing you write: where bars come from.
const history: MarketBar[] = [] // timestamps are epoch milliseconds
const datafeed: Datafeed = {
  searchSymbols: async () => [{ ticker: 'SUI-USDC', pricePrecision: 4 }],
  getHistoryKLineData: async () => ({ bars: history, noData: true }),
  subscribe: () => {},
  unsubscribe: () => {}
}
console.log(TECHNICAL_INDICATOR_DEFINITIONS.map((definition) => definition.name))
```

License: GPL-3.0-or-later; commercial licence available from SUPER SOLUTION LABS INC.
See the [repository README](https://github.com/Super-Solution/super-chart#readme).
