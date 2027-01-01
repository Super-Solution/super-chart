# @supersolutions/super-chart-web

Canvas chart engine and workspace for the browser: `SuperChart` / `ChartWorkspace`,
`EngineChart`, 85 drawing tools, replay, validated workspace JSON.

Entries: `.`, `/annotations` (symbol-scoped level, zone and marker layers), `/overlays`
(volume profile, fair-value gaps, order blocks). Give the host element an explicit height.

For a framework without a binding package, `mountSuperChart(element, props)` keeps one workspace in step with a
component's props (`update`, `destroy`); the React, Vue, Svelte and Solid rules for which props follow are its rules.

License: GPL-3.0-or-later; commercial licence available from SUPER SOLUTION LABS INC.

ESM only: from CommonJS, `require()` fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`; use `import`, or `await import('@supersolutions/super-chart-web')`.
