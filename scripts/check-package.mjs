#!/usr/bin/env node
// Verifies the built packages: manifest/registry agreement, layering, licence,
// banned runtime dependencies, export targets, packed contents and a plain-Node
// import of every entry that must run without a DOM.
// Usage: node scripts/check-package.mjs   (after `node scripts/build.mjs`)
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { PACKAGES, VERSION, AUTHOR, LICENSE, nameOf } from './packages.mjs'
import { build } from 'esbuild'

const root = resolve(import.meta.dirname, '..')
const problems = []
const fail = message => problems.push(message)
const BANNED = ['klinecharts', 'solid-js', 'react', 'vue', 'svelte']
const SIZE_BUDGET = { core: 1_000_000, superscript: 400_000, web: 600_000, react: 60_000, vue: 60_000, svelte: 60_000, solid: 60_000, 'chat-plugin': 200_000 }
const walk = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p] })
const importsOf = text => [...text.matchAll(/(?:from|import)\s*\(?\s*["']([^"'.][^"']*)["']/g)].map(m => m[1])

for (const pkg of PACKAGES) {
  const dir = join(root, pkg.path)
  if (!existsSync(dir)) { fail(`${pkg.name}: ${pkg.path} is missing`); continue }
  const manifestPath = join(dir, 'package.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const at = message => fail(`${pkg.name}: ${message}`)
  if (manifest.name !== pkg.name) at(`package.json name is ${manifest.name}`)
  if (manifest.version !== VERSION) at(`version ${manifest.version} != ${VERSION}`)
  if (manifest.license !== LICENSE) at(`license ${manifest.license} != ${LICENSE}`)
  if (manifest.author !== AUTHOR) at(`author ${manifest.author} != ${AUTHOR}`)
  if (manifest.private === true) at('must not be private')
  if (!existsSync(join(dir, 'LICENSE')) || !readFileSync(join(dir, 'LICENSE'), 'utf8').includes('GNU GENERAL PUBLIC LICENSE')) at('LICENSE is not the GPL text')
  const expectedDeps = [...pkg.deps.map(nameOf), ...(pkg.external ?? [])].sort()
  const actualDeps = Object.keys(manifest.dependencies ?? {}).sort()
  if (JSON.stringify(expectedDeps) !== JSON.stringify(actualDeps)) at(`dependencies ${JSON.stringify(actualDeps)} != ${JSON.stringify(expectedDeps)}`)
  const peers = pkg.peers ?? {}
  if (JSON.stringify(manifest.peerDependencies ?? {}) !== JSON.stringify(peers)) at(`peerDependencies ${JSON.stringify(manifest.peerDependencies ?? {})} != ${JSON.stringify(peers)}`)
  // A UI framework is allowed only where the registry declares it as a peer, never as a bundled dependency.
  for (const name of [...actualDeps, ...Object.keys(manifest.peerDependencies ?? {})]) if (!(name in peers) && BANNED.some(b => name === b || name.startsWith(`${b}/`))) at(`banned dependency ${name}`)
  for (const [sub, [, out]] of Object.entries(pkg.entries)) {
    const entry = manifest.exports?.[sub]
    if (entry === undefined) { at(`exports["${sub}"] missing`); continue }
    for (const key of ['types', 'import']) {
      const target = entry[key]
      if (typeof target !== 'string' || !existsSync(join(dir, target))) at(`exports["${sub}"].${key} -> ${target} does not exist (run the build first)`)
    }
    if (entry.import !== `./dist/${out}.js`) at(`exports["${sub}"].import should be ./dist/${out}.js`)
  }
  // Layering: only declared dependencies may be imported, in source and in the build.
  const allowed = new Set([...expectedDeps, ...(pkg.external ?? []), ...Object.keys(peers)])
  const sources = existsSync(join(dir, 'src')) ? walk(join(dir, 'src')).filter(f => /\.(tsx?|js|svelte)$/.test(f)) : []
  const built = existsSync(join(dir, 'dist')) ? walk(join(dir, 'dist')).filter(f => /\.(js|d\.ts|svelte)$/.test(f)) : []
  for (const file of [...sources, ...built]) {
    const rel = file.slice(root.length + 1)
    if (/\.test\.ts$/.test(file) || /testkit|legacy\.fixture/.test(file)) continue
    for (const spec of importsOf(readFileSync(file, 'utf8'))) {
      const base = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]
      if (base.startsWith('node:')) continue
      if (base === pkg.name) continue
      if (!allowed.has(base)) at(`${rel} imports "${spec}", which is not a declared dependency`)
      if (BANNED.includes(base) && !(base in peers)) at(`${rel} imports banned "${spec}"`)
    }
  }
  // Types must resolve under moduleResolution node16 as well as bundler: a relative import in a
  // published .d.ts needs a runtime extension (`./x.svelte.js` finds `x.svelte.d.ts`; `./x.svelte` does not).
  // React Native is resolved by Metro, which is a bundler.
  for (const file of pkg.name.endsWith('-react-native') ? [] : built.filter(f => f.endsWith('.d.ts'))) {
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(/(?:from|import\()\s*["'](\.[^"']*)["']/g)) {
      if (!/\.(js|mjs|cjs|json)$/.test(spec)) at(`${file.slice(root.length + 1)} imports "${spec}" without a .js extension; node16 consumers cannot resolve it`)
    }
  }
  // Packed contents and size.
  const npmCli = process.env.npm_execpath
  const packArgs = ['pack', '--dry-run', '--json', '--ignore-scripts']
  const packed = spawnSync(npmCli ? process.execPath : 'npm', npmCli ? [npmCli, ...packArgs] : packArgs, {
    cwd: dir, encoding: 'utf8', shell: !npmCli && process.platform === 'win32'
  })
  if (packed.error || packed.status !== 0) { at(`npm pack failed: ${String(packed.error ?? packed.stderr ?? '').slice(0, 300)}`); continue }
  // npm 11 returns an array; npm 12 keys the report by workspace name.
  const report = JSON.parse(packed.stdout)
  const info = Array.isArray(report) ? report[0] : report[pkg.name]
  if (!Array.isArray(info?.files)) { at('npm pack produced no file list'); continue }
  const names = info.files.map(f => f.path)
  for (const name of names) if (!/^(dist\/|LICENSE$|README\.md$|package\.json$)/.test(name)) at(`unexpected packed file ${name}`)
  if (!names.some(n => n.startsWith('dist/'))) at('no dist/ in the package')
  if (info.size > (SIZE_BUDGET[pkg.dir] ?? 500_000)) at(`tarball ${info.size} bytes exceeds the budget`)
  console.log(`ok   ${pkg.name}  ${names.length} files, ${(info.size / 1024).toFixed(0)} kB packed`)
}

// Bundle the public, built ESM entry as an application would. Ignore workspace TypeScript path aliases,
// which point at source and would hide a regression in the packaged chunks.
for (const [name, maxBytes] of [['derivePrecision', 1200], ['EngineIndicators', 26000], ['buildEngineFrame', 24000]]) {
  const { outputFiles } = await build({
    stdin: { contents: `export { ${name} } from '@supersolutions/super-chart-core'`, resolveDir: root },
    tsconfigRaw: { compilerOptions: {} }, format: 'esm', platform: 'neutral', target: 'es2022',
    bundle: true, minify: true, write: false, logLevel: 'silent'
  })
  const bytes = outputFiles[0].contents.length
  if (bytes > maxBytes) fail(`core: ${name} consumer bundle is ${bytes} bytes (budget ${maxBytes})`)
}

// Examples are never published: not a workspace, and every example manifest is private. (The packed-contents check
// above already fails if anything outside dist/ would ship.)
const rootManifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
for (const pattern of rootManifest.workspaces ?? []) if (/^examples(\/|$)/.test(pattern)) fail(`workspaces includes ${pattern}: examples must stay out of the publish set`)
if (existsSync(join(root, 'examples'))) {
  for (const entry of readdirSync(join(root, 'examples'), { withFileTypes: true })) {
    const manifestPath = join(root, 'examples', entry.name, 'package.json')
    if (!entry.isDirectory() || !existsSync(manifestPath)) continue
    const example = JSON.parse(readFileSync(manifestPath, 'utf8'))
    if (example.private !== true) fail(`examples/${entry.name}/package.json must be "private": true`)
    if (typeof example.name === 'string' && example.name.startsWith('@supersolutions/')) fail(`examples/${entry.name} must not take a published package name`)
  }
}

// Plain-Node import of the entries that must not need a DOM.
const NODE_SAFE = [['core', ''], ['core', '/native'], ['core', '/indicators'], ['core', '/sync'], ['superscript', ''], ['superscript', '/scripts']]
for (const [dir, sub] of NODE_SAFE) {
  const spec = nameOf(dir) + sub
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const m = await import(${JSON.stringify(spec)}); if (Object.keys(m).length === 0) throw new Error('no exports')`], { cwd: root, encoding: 'utf8' })
  if (r.status !== 0) fail(`plain Node cannot import ${spec}: ${r.stderr.split('\n').find(l => l.trim() !== '') ?? ''}`)
}
if (problems.length > 0) { console.error(problems.map(p => `FAIL ${p}`).join('\n')); process.exit(1) }
console.log('package checks passed')
