# @supersolutions/super-chart-solid

The [Super Chart](https://github.com/Super-Solution/super-chart) workspace for Solid 2. No React.

```bash
npm install @supersolutions/super-chart-solid
```

ESM only: from CommonJS, `require()` fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`; use `import`, or `await import('@supersolutions/super-chart-solid')`.

```tsx
import { createSignal } from 'solid-js'
import { SuperChart, useWorkspaceEvent, type ChartWorkspace } from '@supersolutions/super-chart-solid'
import { createMyDatafeed } from './datafeed'

// Create the datafeed once: a new datafeed mounts a new chart.
const datafeed = createMyDatafeed()

export function Market() {
  const [period, setPeriod] = createSignal('15m')
  const [workspace, setWorkspace] = createSignal<ChartWorkspace | null>(null, { ownedWrite: true })
  useWorkspaceEvent(workspace, 'loadResult', result => console.log(result.status))
  return (
    <div style={{ height: '520px' }}>
      <SuperChart datafeed={datafeed} symbol={{ ticker: 'AAPL', exchange: 'XNAS' }} period={period()} theme="dark"
        ref={setWorkspace} onMarketChange={event => console.log(event.requested)} />
    </div>
  )
}
```

- **Props that follow.** `symbol`, `period` (text such as `15m`, or a `Period`), `theme`, `locale` and `ui` update the
  mounted chart. Everything else in `ChartWorkspaceOptions` is read once.
- **Events.** `onReady`, `onDispose`, `onMarketChange`, `onLoadState`, `onLoadResult`, `onDataChange`, `onReplayChange`,
  `onDrawingsChange`, `onAnnotationIntent`, or `useWorkspaceEvent(workspace, type, listener)`.
- **The workspace.** `ref` is called with the `ChartWorkspace`, and with `null` when it goes.
- **Size the container.** The chart fills its parent; give the parent a height. It draws in the browser only.

GPL-3.0-or-later; commercial licence available from SUPER SOLUTION LABS INC.
