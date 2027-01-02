# @supersolutions/super-chart-svelte

The [Super Chart](https://github.com/Super-Solution/super-chart) workspace for Svelte 5 or newer. No React.

```bash
npm install @supersolutions/super-chart-svelte
```

ESM only: from CommonJS, `require()` fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`; use `import`, or `await import('@supersolutions/super-chart-svelte')`.

```svelte
<script lang="ts">
  import { SuperChart, useWorkspaceEvent, type ChartWorkspace } from '@supersolutions/super-chart-svelte'
  import { createMyDatafeed } from './datafeed'

  // Create the datafeed once: a new datafeed mounts a new chart.
  const datafeed = createMyDatafeed()
  let symbol = $state({ ticker: 'AAPL', exchange: 'XNAS' })
  let workspace = $state.raw<ChartWorkspace | null>(null)

  useWorkspaceEvent(() => workspace, 'loadResult', (result) => console.log(result.status))
</script>

<div style="height: 520px">
  <SuperChart bind:workspace {datafeed} {symbol} period="15m" theme="dark"
    onMarketChange={(event) => console.log(event.requested)} />
</div>
```

- **Props that follow.** `symbol`, `period` (text such as `15m`, or a `Period`), `theme`, `locale` and `ui` update the
  mounted chart. Everything else in `ChartWorkspaceOptions` is read once.
- **Events.** `onReady`, `onDispose`, `onMarketChange`, `onLoadState`, `onLoadResult`, `onDataChange`, `onReplayChange`,
  `onDrawingsChange`, `onAnnotationIntent`, or `useWorkspaceEvent(() => workspace, type, listener)`.
- **The workspace.** `bind:workspace` is the `ChartWorkspace`, for everything imperative.
- **Size the container.** The chart fills its parent; give the parent a height. It draws in the browser.

The package ships Svelte source, so your app's Svelte compiler builds it. GPL-3.0-or-later; commercial licence
available from SUPER SOLUTION LABS INC.
