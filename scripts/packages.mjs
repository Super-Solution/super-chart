// Single source of truth for the package set: build order, entries, licences.
// Dependencies only point down: core <- superscript, core <- web <- chat-plugin, web <- react/vue/svelte/solid; core <- react-native.
// `peers` are runtime libraries the host app supplies; everyone else may not import a UI framework.
// `dir` is the short id used by the build; `path` is where the package lives (grouped by role:
// packages/bindings/<framework>, packages/integrations/<host>).
export const SCOPE = '@supersolutions'
export const VERSION = '0.25.1'
export const AUTHOR = 'SUPER SOLUTION LABS INC'
export const LICENSE = 'GPL-3.0-or-later'
export const REPO = 'Super-Solution/super-chart'

/** entries: subpath -> [source file, output basename] */
export const PACKAGES = [
  {
    dir: 'core', path: 'packages/core', name: `${SCOPE}/super-chart-core`,
    description: 'Renderer-free chart core: market data, loader, indicators, drawings, frame and workspace models. No DOM.',
    deps: [],
    entries: { '.': ['src/index.ts', 'index'], './native': ['src/native.ts', 'native'], './indicators': ['src/model/indicatorCatalog.ts', 'indicators'], './sync': ['src/sync.ts', 'sync'] }
  },
  {
    dir: 'superscript', path: 'packages/superscript', name: `${SCOPE}/super-chart-superscript`,
    description: 'SuperScript language runtime, AI helpers and the script-to-indicator bridge for Super Chart. Runs in plain Node.',
    deps: ['core'],
    entries: { '.': ['src/index.ts', 'index'], './scripts': ['src/scripts.ts', 'scripts'] }
  },
  {
    dir: 'web', path: 'packages/bindings/web', name: `${SCOPE}/super-chart-web`,
    description: 'Canvas chart engine and workspace for the browser: drawing tools, replay, annotations and market overlays.',
    deps: ['core'],
    global: { entry: 'src/index.ts', file: 'super-chart.global', name: 'SuperChart' },
    additionalGlobals: [{ entry: 'src/engine.ts', file: 'super-chart.engine.global', name: 'SuperChartEngine' }],
    entries: { '.': ['src/index.ts', 'index'], './engine': ['src/engine.ts', 'engine'], './annotations': ['src/annotations.ts', 'annotations'], './overlays': ['src/overlayEntry.ts', 'overlays'], './sync': ['src/syncEntry.ts', 'sync'] }
  },
  {
    dir: 'react', path: 'packages/bindings/react', name: `${SCOPE}/super-chart-react`,
    description: 'React component and hooks for the Super Chart workspace: lifecycle-safe mount, Strict Mode, market and theme props, events.',
    deps: ['core', 'web'],
    peers: { react: '>=18' },
    entries: { '.': ['src/index.ts', 'index'] }
  },
  {
    dir: 'vue', path: 'packages/bindings/vue', name: `${SCOPE}/super-chart-vue`,
    description: 'Vue component and event helper for the Super Chart workspace: market and theme props, events. No React.',
    deps: ['core', 'web'],
    peers: { vue: '^3.5.0' },
    // Its types need a newer compiler than the workspace's, so the package brings its own.
    ownTsc: true,
    entries: { '.': ['src/index.ts', 'index'] }
  },
  {
    dir: 'svelte', path: 'packages/bindings/svelte', name: `${SCOPE}/super-chart-svelte`,
    description: 'Svelte component and event helper for the Super Chart workspace: market and theme props, events. No React.',
    deps: ['core', 'web'],
    peers: { svelte: '^5.0.0' },
    // Svelte libraries ship their source and the app compiles it.
    source: true,
    entries: { '.': ['src/index.js', 'index'] }
  },
  {
    dir: 'solid', path: 'packages/bindings/solid', name: `${SCOPE}/super-chart-solid`,
    description: 'Solid component and event helper for the Super Chart workspace: market and theme props, events. No React.',
    deps: ['core', 'web'],
    peers: { 'solid-js': '^2.0.0' },
    ownTsc: true,
    entries: { '.': ['src/index.ts', 'index'] }
  },
  {
    dir: 'react-native', path: 'packages/bindings/react-native', name: `${SCOPE}/super-chart-react-native`,
    description: 'Native financial charts and touch interaction for iOS and Android.',
    deps: ['core'],
    peers: { react: '>=19', 'react-native': '>=0.81 <1', 'react-native-svg': '>=15 <16', 'react-native-gesture-handler': '>=3.3 <4', 'react-native-reanimated': '>=4.7 <5', 'react-native-worklets': '>=0.13 <1' },
    entries: { '.': ['src/index.ts', 'index'] }
  },
  {
    dir: 'chat-plugin', path: 'packages/integrations/chat-plugin', name: `${SCOPE}/super-chart-chat-plugin`,
    description: 'super-chat plugin: shows and drives Super Chart charts as chat cards, with an agent tool surface.',
    deps: ['core', 'web'],
    external: [`${SCOPE}/super-protocol`],
    entries: { '.': ['src/index.ts', 'index'] }
  }
]
export const nameOf = dir => PACKAGES.find(p => p.dir === dir).name
