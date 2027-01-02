# @supersolutions/super-chart-chat-plugin

super-chat plugin: shows a `super-chart.chart` card and gives an agent seven tools to
read and mark the chart. Depends on the Apache-2.0 `@supersolutions/super-protocol`.
```sh
npm install @supersolutions/super-chart-chat-plugin @supersolutions/super-chat-plugin
```

ESM only: from CommonJS, `require()` fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`; use `import`, or `await import('@supersolutions/super-chart-chat-plugin')`.

```ts
import { installChatPlugin } from '@supersolutions/super-chat-plugin'
import { createChartChatPlugin } from '@supersolutions/super-chart-chat-plugin'

// `registry` is your super-chat card registry. `feeds` is optional: it lets a card name a feed instead of
// carrying its bars.
installChatPlugin(registry, createChartChatPlugin({ resolveFeed: (id) => feeds[id] }))
```

The seven tools: `chart_state`, `chart_bars`, `chart_set_market`, `chart_annotate`, `chart_clear_annotations`,
`chart_indicators`, `chart_replay`. See [docs/CHAT-PLUGIN.md](https://github.com/Super-Solution/super-chart/blob/main/docs/CHAT-PLUGIN.md).

License: GPL-3.0-or-later; commercial licence available from SUPER SOLUTION LABS INC.
