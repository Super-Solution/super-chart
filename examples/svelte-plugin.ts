import type { Plugin } from 'vite'
import { compile, compileModule } from 'svelte/compiler'

/** Compiles `.svelte` and `.svelte.js` for the Svelte example. Published components ship as source. */
export const svelteExamples = (): Plugin => ({
  name: 'svelte-examples',
  enforce: 'pre',
  transform (code, id) {
    const file = id.split('?')[0]!
    if (file.endsWith('.svelte')) return { code: compile(code, { filename: file, css: 'injected' }).js.code, map: null }
    if (file.endsWith('.svelte.js')) return { code: compileModule(code, { filename: file }).js.code, map: null }
    return null
  }
})
