# @supersolutions/super-chart-vue

The [Super Chart](https://github.com/Super-Solution/super-chart) workspace for Vue 3.5 or newer. No React.

```bash
npm install @supersolutions/super-chart-vue
```

ESM only: from CommonJS, `require()` fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`; use `import`, or `await import('@supersolutions/super-chart-vue')`.

```vue
<script setup lang="ts">
import { shallowRef } from 'vue'
import { SuperChart, useWorkspaceEvent, type SuperChartExposed } from '@supersolutions/super-chart-vue'
import { createMyDatafeed } from './datafeed'

// Create the datafeed once: a new datafeed mounts a new chart.
const datafeed = createMyDatafeed()
const symbol = shallowRef({ ticker: 'AAPL', exchange: 'XNAS' })
const chart = shallowRef<SuperChartExposed | null>(null)

useWorkspaceEvent(() => chart.value?.workspace, 'loadResult', result => console.log(result.status))
</script>

<template>
  <div style="height: 520px">
    <SuperChart ref="chart" :datafeed="datafeed" :symbol="symbol" period="15m" theme="dark"
      @market-change="event => console.log(event.requested)" />
  </div>
</template>
```

- **Props that follow.** `symbol`, `period` (text such as `15m`, or a `Period`), `theme`, `locale` and `ui` update the
  mounted chart. A reactive `symbol` can be changed in place. Everything else in `ChartWorkspaceOptions` is read once.
- **Events.** `@ready`, `@dispose`, `@market-change`, `@load-state`, `@load-result`, `@data-change`, `@replay-change`,
  `@drawings-change`, `@annotation-intent`, or `useWorkspaceEvent(() => chart.value?.workspace, type, listener)`.
- **The workspace.** A template ref gives `chart.value?.workspace`, the `ChartWorkspace`, for everything imperative:
  `annotations`, `registerCommand`, `exportDocument`, `restoreDocument`, replay.
- **Size the container.** The chart fills its parent; give the parent a height. It draws in the browser.

GPL-3.0-or-later; commercial licence available from SUPER SOLUTION LABS INC.
