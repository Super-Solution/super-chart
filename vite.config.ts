/// <reference types="vite/client" />
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import { svelteExamples } from './examples/svelte-plugin'

// Development server for demo/*.html only. The packages are built with
// scripts/build.mjs; here the demos import the package sources directly.
const src = (path: string): string => fileURLToPath(new URL(path, import.meta.url))
export default defineConfig({
  // Only the React example has .tsx files.
  esbuild: { jsx: 'automatic' },
  plugins: [svelteExamples()],
  // Vue's bundler build expects these from the app's build tool.
  define: { __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' },
  resolve: {
    alias: [
      { find: /^@supersolutions\/super-chart-core\/native$/, replacement: src('./packages/core/src/native.ts') },
      { find: /^@supersolutions\/super-chart-core\/indicators$/, replacement: src('./packages/core/src/model/indicatorCatalog.ts') },
      { find: /^@supersolutions\/super-chart-core\/sync$/, replacement: src('./packages/core/src/sync.ts') },
      { find: /^@supersolutions\/super-chart-core$/, replacement: src('./packages/core/src/index.ts') },
      { find: /^@supersolutions\/super-chart-superscript\/scripts$/, replacement: src('./packages/superscript/src/scripts.ts') },
      { find: /^@supersolutions\/super-chart-superscript$/, replacement: src('./packages/superscript/src/index.ts') },
      { find: /^@supersolutions\/super-chart-web\/annotations$/, replacement: src('./packages/bindings/web/src/annotations.ts') },
      { find: /^@supersolutions\/super-chart-web\/sync$/, replacement: src('./packages/bindings/web/src/syncEntry.ts') },
      { find: /^@supersolutions\/super-chart-web\/overlays$/, replacement: src('./packages/bindings/web/src/overlayEntry.ts') },
      { find: /^@supersolutions\/super-chart-react$/, replacement: src('./packages/bindings/react/src/index.ts') },
      { find: /^@supersolutions\/super-chart-vue$/, replacement: src('./packages/bindings/vue/src/index.ts') },
      { find: /^@supersolutions\/super-chart-solid$/, replacement: src('./packages/bindings/solid/src/index.ts') },
      { find: /^@supersolutions\/super-chart-svelte$/, replacement: src('./packages/bindings/svelte/src/index.js') },
      { find: /^@supersolutions\/super-chart-web$/, replacement: src('./packages/bindings/web/src/index.ts') }
    ]
  }
})
