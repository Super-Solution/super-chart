# Workspace interface

The owned Web workspace ships a default look aligned with the established
trading-chart layout: a top bar (symbol, intervals, chart type, indicators,
objects, then undo/redo, view history, snapshot, fullscreen on the right), a
**left tool rail** with the drawing tools grouped under icons, the chart, and a
slim footer. Chart presentation and indicator editors open above the chart
instead of expanding the toolbar. Replay transport appears only during replay.
These are DOM-shell changes; the datafeed, raw-price calculations, indicators,
Canvas rendering and saved workspace document format keep their existing APIs.

The default is a preset, not a fixed design. Everything about it is one of three
levels, from least to most work: **tokens** (`--sc-*` CSS variables and
`registerWorkspaceTheme`), **parts** (switch pieces off), and **slots / the API**
(replace a piece with your own element). Nothing in the default needs forking.

## The left tool rail

The rail holds a cursor and one button per tool group (lines, channels,
Fibonacci & Gann, patterns & waves, shapes & curves, measurement & risk,
annotations, data studies, freehand). Each group button shows the tool you used
last in that group and arms it; pressing it again hands the pointer back to the
chart. The small arrow on its right edge, a right click, a long press on touch,
or Right Arrow opens the whole group in a flyout. The rail is one tab stop; the
arrow keys move within it, Enter or Space chooses, Escape closes the flyout and
returns focus.

Below the groups are two modes and the actions on the selection:

| Control | Does |
| --- | --- |
| Magnet | While on, a point you place or drag snaps to the open, high, low or close of a bar within 24 px (`chart.setDrawingMagnet(true)`; off by default). Whole-drawing moves never snap. Holding **Ctrl** (Command on a Mac) flips it while held: snap with the magnet off, place freely with it on. |
| Shift | While drawing or dragging the end of a straight line (segment, ray, trend line, arrow), the end snaps to horizontal, vertical or 45 degrees from the other end, measured in pixels. Other shapes ignore it. |
| Hide drawings | The eye button hides every drawing without changing the document: nothing is drawn, hit or selected, and undo history and export stay as they are (`chart.drawings.setViewHidden(true)`; `viewHidden` on the snapshot). Arming a tool shows them again. |
| Keep drawing | Re-arms the tool after each completed drawing; Escape ends it. Built on `chart.onToolComplete(reason)`, where `reason` is `'completed'` or `'cancelled'`. |
| Lock / Delete | Act on the selected drawing. |
| `Ctrl/Cmd+C`, `Ctrl/Cmd+V` | Copy the selected drawing and paste it; each paste lands 14 px further, selected. |
| Remove all | Removes every unlocked drawing in one undoable step. |

The rail shows at `regular` and `compact` widths; `narrow` keeps the Tools
button and the compact dropdown. To use the dropdown everywhere, switch the rail
off: `ui: { parts: { toolRail: false } }`. To build your own toolbox, switch it
off, set tools with `workspace.chart.setDrawingTool(type | null)` and put your
element in a slot. The rail's DOM is stable styling surface: `.sc-rail`,
`.sc-rail-group[data-group][data-tools]`, `.sc-rail-tool`, `.sc-rail-more`,
`.sc-flyout`, `.sc-flyout-item[data-tool]`.

Find the chart element with `.sc-chart`; a bare `[tabindex="0"]` now matches the
rail's tab stop first.

## The crosshair

The crosshair follows the pointer freely on both axes; it does not jump to the
nearest candle. Its price tag shows the price under the pointer (in the pane the
pointer is in; the other panes show only the vertical line), while the OHLC
readout and the time tag still name the bar beside it.

While a drawing tool is armed and the magnet is in effect (the toggle above, or
Ctrl held), the crosshair moves to the open, high, low or close the next point
would land on, so you see where it will snap before you click. It keeps following
the pointer during the press-drag and click-move-click placements. With no tool
armed Ctrl does nothing to the crosshair. `getDrawingMagnet()` reports the toggle,
not the momentary Ctrl state.

## The Powered by Super Chart badge

Every chart carries a small "Powered by Super Chart" badge in its bottom-left
corner, linking to <https://supersolution.io> (new tab, `rel="noopener"`). It is
part of the chart itself, so it is there with every layout, with `headless`, and
without the workspace chrome, and **there is no option to turn it off**.

At rest it is a faint, translucent glass bubble holding the Super Chart mark; hover
or keyboard focus opens it to show the words. It sits in the empty corner where the
price gutter meets the time axis, takes pointer events only on itself, follows the
chart's light or dark theme, and is a real focusable link with an accessible name.
Its DOM is `a.sc-powered`.

The badge shares its row with the time axis, so the chart keeps that row clear of it:
the first time label (and the crosshair's time tag) never starts left of the badge
plus a gap of its own inset, 30px from the chart's left edge. A label whose tick sits
closer to the edge than that is moved right to the clearance instead of running under
the badge. Hovering the badge opens it over the row for as long as the pointer is on it.

## The time axis

The time-axis row shows round times, as many as the width allows, not three labels. `timeAxisTicks(timestamps,
positions, options)` in `@supersolutions/super-chart-core` is the pure function behind it (no DOM, only `Intl`), so a
server or a test can ask the same question the canvas does.

- **What is a tick.** Bars sit at equal steps, so a weekend or a closed session is not a gap on the axis. A tick is
  the bar that starts a boundary: the first bar of a year, a month or a day, or the first one past a round time of day
  (12h, 6h, 3h, 1h, 30m, 15m, 5m, 1m, 30s, 15s, 10s, 5s, 1s) read in the chart's time zone. A bar that starts a new
  group of 15, 10, 5 or 2 days of the month outranks a plain new day, so a daily chart reads `Nov 16 Dec 16` instead
  of only months.
- **How many.** The coarsest boundaries come first; each finer level is added while at least 85% of its candidates
  fit the minimum spacing (the width of a `00:00` label plus 40px). A short window gets minute ticks, a long one
  months and years, and resizing moves between them. When two compete for room the higher boundary stays.
- **Which zone.** Day, week, month and year bars carry a date only, so they are read in `SymbolInfo.timezone` and
  never get a time of day; intraday bars are read in the chart's `timeZone` (half-hour zones such as Asia/Kolkata and
  daylight-saving changes are followed through `Intl`).
- **How they read.** Years, months and days are drawn heavier (`2026`, `Nov`, `25`); times are `HH:mm` (or
  `HH:mm:ss` on second bars). Month and day names follow `render.locale`, which the workspace sets from its own
  locale (`zh-TW` gives `11月`, `25日`); a bad tag falls back to `en`. A short stroke marks each tick's bar, so a label
  moved away from the badge or the edge still points at its bar.
- **Limits.** The row still keeps clear of the badge (`timeLabelCentre`). An axis whose keys are not timestamps (a
  category axis) keeps the three-label layout. Ticks are not drawn as vertical grid lines: the grid stays horizontal.
  Ticks are chosen per frame from the visible bars: measured on 1,200 bars (Node 22, this machine) 0.35 to 0.73 ms once the zone offsets are cached, and 2 to 18 ms the first time a window of bars is seen.

## The selection toolbar

Selecting a drawing shows a floating toolbar over it, like TradingView's. It is
built from what the drawing actually draws, so a trend line offers colour, width
and dash, a rectangle adds fill and opacity, a text note adds text colour, and a
brush or highlighter offers width only. Every drawing also gets lock, delete and
a "more" menu (clone, hide, reset style).

- It follows the drawing while you pan or zoom, takes itself out of the way while
  you press on the chart, flips below the drawing when there is no room above,
  and stays inside the plot. The grip on its left moves it for the rest of that
  selection.
- A locked drawing keeps the lock button and loses the editing controls.
- Style lives on the drawing: `Drawing.style` is `{ color, fillColor, fillOpacity,
  textColor, width, dash: 'solid' | 'dashed' | 'dotted' }`, every field optional
  and `#rrggbb` / `#rrggbbaa` for colours. Set it with `chart.drawings.add({ ...,
  style })` or `chart.drawings.update(id, { style })` (`style: null` resets it).
  It round-trips through the version-1 JSON export. An older reader rejects the
  unknown `style` key, so upgrade readers before writers.
- Resolution order: the drawing's `style`, then the chart's drawing options, then
  the theme. Nothing here is hard-wired to the toolbar; a host that wants its own
  editor can switch the part off and drive `style` itself.
- Off: `ui: { parts: { drawingToolbar: false } }`. DOM and CSS surface: `.sc-dt`,
  `.sc-dt-button[data-control]`, `.sc-dt-pop`, `.sc-dt-chip`, `.sc-dt-item`.
- Box tools (rectangle, ellipse and friends) have eight handles: corners resize
  both sides, edge handles resize one. Drawing a two-point tool also works as
  click, move, click; position tools place a ready-made long or short with one
  click, which you then shape with the handles.

## Host styles

Every button, select, input and summary in the chrome resets `text-transform`,
`letter-spacing`, `word-spacing` and `font-family`, so a host's global `button`
rule (uppercase, wide tracking, a monospace face) does not reach it. A rule that
is more specific than `.sc-workspace button`, or `!important`, still wins: that
is the host's choice. Set `--sc-font` for the chrome's typeface.

## Customising the chrome

The root always has `sc-workspace`. Additional classes and scoped CSS variables
can be provided at construction, or CSS variables can be inherited from the host.
No stylesheet import, UI framework or global theme/storage key is required.

```ts
const workspace = new ChartWorkspace(host, {
  symbol, period, datafeed,
  ui: {
    className: 'broker-chart',
    density: 'comfortable', // optional; default is compact
    variables: {
      '--sc-accent': '#8dbdf5',
      '--sc-focus': '#8dbdf5',
      '--sc-control-height': '32px',
      '--sc-radius': '3px'
    }
  }
})
```

Use `chart.render` and `chart.layout` for the Canvas itself. Workspace CSS tokens
style the controls and panels; they do not silently override chart price colours,
precision, scale or rendering options. `ui` is runtime presentation, not part of
an exported workspace document. Custom values must be strings and property names
must start with `--sc-`. Dark native controls are the default; a host supplying a
light palette should also set `--sc-color-scheme: light`.

| Tokens | Purpose |
| --- | --- |
| `--sc-background`, `--sc-toolbar-background`, `--sc-panel-background` | Shell surfaces |
| `--sc-text`, `--sc-muted`, `--sc-accent`, `--sc-focus`, `--sc-danger` | Text and interaction colours |
| `--sc-border`, `--sc-control-border`, `--sc-panel-border`, `--sc-hover-border` | Boundaries |
| `--sc-control-background`, `--sc-hover-background`, `--sc-active-background`, `--sc-error-background` | Control and feedback surfaces |
| `--sc-font`, `--sc-font-size`, `--sc-color-scheme` | Typography and native controls |
| `--sc-control-height`, `--sc-touch-target`, `--sc-bar-height` | Control and bar sizes (32px, 40px on coarse pointers, 44px) |
| `--sc-min-height` | The workspace's minimum height (280px) |
| `--sc-icon-size`, `--sc-rail-icon-size`, `--sc-rail-width` | Icon sizes (18px, 22px) and the rail width (48px) |
| `--sc-button-background`, `--sc-button-border` | Bar buttons are flat (transparent) by default; set these for filled or outlined buttons |
| `--sc-radius`, `--sc-radius-small`, `--sc-panel-radius`, `--sc-panel-shadow` | Shape and panel elevation (6px, 4px, 8px) |

The stable styling hooks are `.sc-marketbar`, `.sc-drawingbar`, `.sc-menu-panel`,
`.sc-indicator-list`, `.sc-stage`, `.sc-footer`, `.sc-replay-controls`, `.sc-search`,
`.sc-button`, `.sc-select`, `.sc-input`, `.sc-field`, `.sc-body`, `.sc-rail` and `.sc-history`. They are scoped under the
workspace root. A custom stylesheet can qualify them with the host's root class;
multiple workspaces can have different variables without sharing application state.

## Chart settings dialog

Double-clicking the plot (not an axis, a drawing, the time strip or while a drawing tool is armed) opens the settings dialog, as in TradingView; so do **Chart → More settings…**, the command palette entry "Open chart settings" and `workspace.openSettings(tab?)`. It has four tabs: **Symbol** (candle body, borders and wick, each with a rising and a falling colour or off; colour bars by the previous close; high and low labels on the bars), **Status line** (legend, symbol watermark), **Scales and lines** (last price: label and line, label only or hidden; high and low lines; average close line) and **Canvas** (grid lines, background, grid, crosshair and axis text colours). Changes show on the chart while the dialog is open; **Ok** (or Enter) keeps them, **Cancel**, the close button, Escape or a click outside puts every setting back as it was, and **Reset settings** returns the theme's own colours and the default switches. `closeSettings(keep?)` and `isSettingsOpen()` are the programmatic side.

The settings are the render options `candleParts` (`{ body?, border?, wick? }`, each `{ up?, down? }` or `false`), `colorByPreviousClose`, `highLowPins` (a label and dot on the bar at the highest high and lowest low in view), `crosshair` and the existing `up`, `down`, `background`, `grid`, `text`, `lastPrice`, `highLowLines`, `averageLine`, `gridLines` and `legend`; all are saved in the workspace document. Parts apply to the candle and bar types; the hollow types keep their own look.

## Motion

Navigation moves rather than jumps. A jump to the latest bar, a range button, a date, and a new bar sliding in glide there (time constant `motion.navTau`, 160 ms); the automatic price range eases to the range the visible bars need (`motion.priceTau`, 90 ms), in both directions, also under the hand; wheel zoom eases on a log scale (`motion.zoomTau`, 60 ms) and touch coasts after release (`motion.coastTau`, 220 ms). Menus, the search panel and the settings dialog fade in. `chart: { animation: false }` turns the glide and the price easing off, and the system's reduced-motion preference turns all of it off. While a glide runs, the view snapshot (and so the range the chart reports) is the range as drawn, which settles within about half a second.

### Price-axis scaling

The wheel, a trackpad, a pinch and a drag on a price axis (the price pane's or an indicator pane's) scale its range by
`exp(gain * pixels)` about the price under the pointer, which stays where it is on every frame. On a log axis the range is
scaled in log prices. A wheel notch glides to its target; a drag follows the pointer exactly (from the range at the press,
so many small moves equal one long one). Zooming in and out by the same distance returns to the same range. Tune it with
`chart: { priceAxis: { ... } }` (`PriceAxisOptions`):

| Option | Default | Meaning |
| --- | --- | --- |
| `wheelGain` | 0.002 | Zoom per pixel of wheel or trackpad scroll: a 100 px notch scales by about 18%. |
| `pinchGain` | 0.01 | Zoom per pixel of a trackpad pinch (ctrl+wheel). |
| `dragGain` | 2 | Zoom per plot height of axis drag: the whole height scales by e^2. Down zooms out. |
| `maxWheelDelta` | 240 | One wheel event counts as at most this many pixels. |
| `lineHeight` | 16 | Pixels per line for line-mode wheels (`deltaMode` 1); a page is the chart height. |
| `wheelTau` | 40 ms | Glide time constant for a mouse notch (settles in about 150 ms). |
| `trackpadTau` | 18 ms | Smoothing for a trackpad's stream of small deltas (told apart from notches by size). |
| `coastTau` | 160 ms | Coast after a flicked touch or pen drag on the axis; 0 or `inertia: false` turns it off. |
| `dragAnchor` | `pointer` | Scale a drag about the price where it started, or `center`. |
| `minSpanRatio`, `maxSpanRatio` | 1/200, 10 | How far in and out a hand-set range may go against the automatic range; the range is clamped there. |

Under reduced motion the wheel lands at once and nothing coasts. A double-click on the axis (or Auto) returns to the
automatic range, easing from the hand-set one (`motion.priceTau`).

## Navigation defaults

Web charts limit the viewport to 5–5000 visible candles (short histories remain usable), with at least 0.25px
and at most 150px per candle, 12 bars of room after the latest bar by default and scrolling up to 10,000 bars into
the future (`overscrollBars`). Touch and pen drags coast after release (`inertia: false` turns that off); mouse
drags stop where released unless `mouseInertia: true`. Hosts can change the limits with
`chart: { viewport: { minBars: 30, maxBars: 600 } }`. The same bounds apply to wheel, pinch, keyboard and
programmatic navigation; reduced-motion preference disables coasting and wheel easing. Candle body width
scales with the available slot instead of stopping at 12px.

Other navigation: the wheel over a price axis (the price pane's or an indicator pane's) scales that axis about the
pointer; `Ctrl`/`Cmd` with the up or down arrow zooms; the zoom box (`Alt+Z`, the rail's Zoom in) zooms to a dragged
rectangle in time and price; the floating buttons at the bottom right of the plot return to the latest bar and reset
the view; a new bar moves the window along when the latest bar was in view. 0.15.0 and 0.15.1 changes are listed in
`CHANGELOG.md` and `docs/OWNED-API-MIGRATION.md`.

Wheel and trackpad gestures no longer lock to one of four directions. Each event
is split into a pan part and a zoom part; the weaker part is dropped only when it
is less than about 0.41 times the stronger (a 22.5 degree cone, so eight
directions with the diagonals free). Moving from a vertical scale to a
horizontal pan, or back, takes effect on the next event with no hold-off, and a
real diagonal does both at once.

History loads ahead of the viewport. When the left edge is within about one and a
half screens of the oldest loaded bar, the next page is requested (a single
request at a time), so a pan rarely reaches the end of the data. Tune with
`prefetchBars` on `EngineChart` / `chart: { prefetchBars }` (a number of bars;
`0` waits for the edge).

## Interaction details

- Chart settings contain chart type, price mode (original prices, Heikin Ashi, Renko,
  line break, range bars, Kagi, point and figure), scale and axis
  reversal. Native selects retain keyboard operation. Failed presentation changes
  restore the controls to the actual chart state.
- Only one settings panel opens at a time. Escape closes it and returns focus to
  its summary; clicking outside closes it. Opening symbol search closes settings.
- Indicator parameters, pane and optional pane group have separate labels. Enter
  applies parameter edits. Pane grouping is enabled only for separate panes.
  Editor expansion and focus survive apply/show/hide; removing an indicator
  returns focus to the Indicators control. No indicators has an explicit state.
- A separate-pane oscillator draws its reference levels as dashed lines (RSI 30/70, Stochastic and MFI 20/80,
  CCI ±100, CHOP 38.2/61.8, a zero line for MACD, PPO, ROC and the other momentum oscillators). They come from the
  indicator definition's `levels` (at most eight finite numbers), are part of the pane's autoscale, and are not
  editable per chart.
- Band indicators (Bollinger, Keltner, Donchian, ATR Bands) shade between the upper and lower line, under the lines. A
  definition asks for it with `fillTo` on a line figure (the key of another line of the same indicator).
- An automatic price axis (the price pane's and each indicator pane's) follows the bars in view, in both directions, under the
  hand too (eased by `motion.priceTau`, so it does not jump). It keeps its range while the data still fills it (live ticks do not
  make it breathe) and fits again when the range is more than 4% looser than the data; data outside the range extends it at
  once. A hand-set
  range (price-axis drag or wheel, `priceScale.range`) is not touched; the footer's Auto button or a double-click on the
  axis returns to automatic, and changing the data, the indicators, the scale mode or the range starts a fresh fit. A hand-set range also returns to automatic when the symbol or the interval changes and when a footer range
  button (1D … all) is pressed; panning or zooming the time axis alone keeps it, except for a range a drag on the plot left
  (the drag must be at least 20 px up or down and more vertical than sideways): once zooming or panning leaves the bars in view
  filling under a quarter of that range, or mostly outside it, the range is let go and the axis fits the bars again. A range
  set on the price axis, by the zoom box or by the host is never let go this way.
- All drawing types remain available, grouped into lines, shapes, channels,
  Fibonacci/Gann, patterns, measurement/risk, annotations, studies and freehand.
  Lock state is exposed as a pressed button; a locked drawing cannot be deleted.
- Symbol results separate ticker and description/exchange. Search has explicit
  busy, empty and retry states, keeps request cancellation and supports the
  existing arrow/Home/End/Enter/Escape navigation.
- Loading, empty and failed requests are visible in the chart stage, with the
  existing retry operation retained. Repeated unchanged load messages do not
  rewrite the status DOM for each live tick.
- Replay exposes the current bar index/length, UTC time and speed. Previous/next
  stop at the available boundaries. Keyboard focus moves into the transport on
  entry and back to the start control on exit, only when a focused control hides.
- PNG export disables repeated clicks while a snapshot is pending and restores
  the button after failure or success. Fullscreen exposes its current state.
- Focus rings, disabled states, pressed states, pointer targets and forced-colour
  handling are included. Layout changes do not add animation or new network calls.

This update adds no tests, fixtures, snapshots, dependencies or CI workflows.
Browser validation and any measured gains are reported separately; styling
changes alone are not evidence of faster rendering or complete legacy parity.

## Follow-up: navigation and resource controls

The Web viewport now leaves 12 bounded future slots by default. Set
`rightPaddingBars: 0` to keep the last candle at the edge. Empty slots contain no
market data and inspection returns null. A single-bar history has no inferred
time interval for future drawing anchors.

```ts
chart: {
  viewport: {
    minBars: 5, maxBars: 5000, rightPaddingBars: 12, overscrollBars: 10000,
    minCandleSpacing: 0.25, maxCandleSpacing: 150
  },
  // Optional quality trade-off, applied separately to each live Canvas layer.
  resolution: { maxPixelRatio: 2, maxCanvasPixels: 2_000_000 },
  // Opt-in dense OHLC envelope painting; inspection still uses exact raw candles.
  render: { candleDensity: 'pixel-envelope' }
}
```

Density uses plot width and clamps the current view only when it exceeds the new
bounds. Resizing does not add navigation history. The time axis supports drag
zoom and double-click reset. Previous/next chart view controls and Alt+Left/Right
are distinct from drawing undo. Horizontal trackpad gestures pan; vertical ones
zoom. Touch long press enters persistent inspection; pinch takes over navigation.
Real touch-device acceptance remains outstanding.

The resolution options have no default cap. There are two full-size layers plus
a third only while drawings/preview exist; budget memory accordingly across
multiple charts. `maxCanvasPixels` is a **per-layer** pixel limit, not a JS heap or
GPU-allocation guarantee. PNG uses the chosen backing resolution. Reduced
resolution can blur output, so hosts must choose it explicitly.

## Optional drawing persistence

```ts
const workspace = new ChartWorkspace(host, {
  datafeed, symbol, period,
  drawingCache: {
    namespace: 'my-chart-panel',
    storage: window.localStorage,
    maxSymbols: 8,
    maxBytes: 2 * 1024 * 1024
  }
})
```

No browser storage is used by default. With an explicit host storage adapter,
completed edits are saved after 250ms of inactivity and synchronously before
changing market, reload or disposal. `saveDrawings()` lets the host flush before
its own navigation. The adapter must implement synchronous `getItem/setItem`
semantics; asynchronous adapters are rejected rather than treated as saved.
Namespaces isolate host panels; they are not an access-control mechanism.

Only acknowledged documents are evicted from the in-memory cache. A failed
write keeps the document, may exceed the memory budget and reports the error.
Handle the error/retry before disposing; disposal throws before destroying the
workspace if the current document could not be saved. The host owns retention
and quota in persistent storage. No stored drawings are deleted automatically.

Without storage, nonempty documents retain the existing in-memory lifetime;
empty market documents no longer accumulate. `getDrawingCacheStats()` reports
approximate UTF-16 string bytes, symbol count and unacknowledged documents.
This is not a whole-browser memory measurement.

## Saving drawings to a server

`drawingCache` is local and synchronous. To keep a person's drawings on a server (so they follow the person to another
device), use the workspace's three small pieces and the sync client in `@supersolutions/super-chart-core/sync`:

- `workspace.on('drawingsChange', e)` fires when the shown market's drawings change: `e.origin` is `'edit'` for the
  person's own work (draw, move, delete, undo) and `'imported'` for `importDrawings()`. Selection and hover do not fire it.
  Loading a market, and `restoreDocument()`, do not fire it either.
- `workspace.exportDrawings()` returns the shown market's drawings as one JSON document. `importDrawings(json)` replaces
  them; the whole document is checked first, and a bad one changes nothing. Both throw until a market has loaded.
- `DocumentSync` keeps a document in step with a backend that speaks [the sync protocol](SYNC-PROTOCOL.md): writes after a quiet
  moment, retries while offline, keeps unsaved edits in a journal you give it (so a reload does not lose them), and
  never overwrites a newer version: both sides' texts are handed to you as a conflict.

`bindDrawingSync` in `@supersolutions/super-chart-web/sync` connects the two and does nothing else:

```ts
import { DocumentSync, createHttpTransport, mergeDrawingDocuments } from '@supersolutions/super-chart-core/sync'
import { bindDrawingSync } from '@supersolutions/super-chart-web/sync'

const sync = new DocumentSync({
  transport: createHttpTransport({ baseUrl: 'https://api.example.com/v1/docs', headers: async () => ({ authorization: `Bearer ${await token()}` }) }),
  journal: window.localStorage, namespace: 'my-app',
  // Without this, a conflict waits for sync.resolve(id, 'local' | 'remote' | mergedText) and `sync.on('conflict', ...)`.
  conflict: c => (c.remote === null ? 'local' : mergeDrawingDocuments(c.local, c.remote))
})
const binding = bindDrawingSync(workspace, sync, { onError: error => reportToUser(error) })
// ... binding.dispose() when the workspace is destroyed; the sync (and its journal) stays yours.
```

What it does: each edit is saved under `drawings/<symbol key>`; when a market finishes loading its drawings are pulled and
shown (never over an edit that has not been saved); a device that already had drawings and finds none on the server uploads
them as the first version. `mergeDrawingDocuments` keeps both sides' drawings and prefers this device's version of one both
have; it cannot tell a drawing deleted on the other device from one never made there, so a deletion made elsewhere can
come back, and a host that must honour deletions asks the person instead (leave `conflict` at its default).

Drawings of a symbol are shared across its periods, as in `drawingCache`. Annotations written by the host (`/annotations`)
are not drawings and are not synced.

## Layout, headless mode and slots

```ts
new ChartWorkspace(host, {
  datafeed, symbol, period,
  ui: {
    layout: 'auto',        // 'auto' | 'regular' | 'compact' | 'narrow'
    intervals: 'auto',     // 'auto' | 'bar' | 'select'
    headless: false,       // canvas only
    parts: { symbol: false }, // switch single parts off
    slots: { 'header-end': myElement }
  }
})
```

- `layout` is a size class for the chrome. `regular` has labelled tools, `compact`
  shows icons and moves secondary actions into a More menu, `narrow` also folds
  the drawing tools behind a Tools button, shows the intervals as one dropdown
  and keeps the market bar to one row (see below). `auto` follows the workspace's own width (`LAYOUT_BREAKPOINTS`:
  narrow below 656px, compact below 1040px, where the labelled bar no longer fits on one row), not the window's. `getLayout()`
  returns the class in effect. With the rail, `compact` also moves undo/redo into
  More; `narrow` has no rail.
- `intervals: 'select'` renders the period list as a dropdown at any width;
  `'bar'` keeps buttons; `'auto'` picks the bar unless the layout is `narrow` or the
  bar does not fit: in `compact` the market bar never wraps and in `regular` a bar that wrapped onto a
  second row would look broken, so `auto` looks at the
  bar after the other parts are placed and uses the dropdown when the buttons would be
  clipped, scrolled out of sight or wrapped (`resolveIntervalControl(control, layout, fits)`).
  Only `'bar'` set by the host can still overflow.

**Phone widths (`narrow`).** The market bar is one row: Tools, the symbol (shortened
with an ellipsis, its search icon dropped below 340px), the interval dropdown, and
the Chart, Indicators, Objects and More menus as icons (their names stay as the
accessible name and tooltip; the Indicators count is a small badge). The command-palette
button moves into More, and the Auto and time-zone controls move into the Chart menu,
so the footer keeps only the status, the countdown, Replay and Load older. Measured
in the demo workspace (740px high, headless Chromium, Playwright): the two bars took
23.8% of the height at 390px (77 + 99 px) and 28.6% at 320px (113 + 99 px) before;
they take 10.9% at 390px (44 + 37 px) and 15.3% at 320px (44 + 69 px, where the
footer still wraps Load older to a second line) now. Below about 330px the symbol
shows only its first letters; the footer shows the full ticker.

The left tool rail, when it is taller than the chart, shows a soft shadow at the
edge that has more tools beyond it, so lock, hide and delete are not silently cut off.
- `headless: true` removes the market bar, drawing bar, footer, status, notice and
  replay controls. Loading, replay, drawings, the command palette (keyboard) and
  the API keep working. `parts` switches off one piece at a time
  (`WORKSPACE_PARTS`: `symbol`, `intervals`, `presentation`, `indicators`,
  `objects`, `drawingBar`, `toolRail`, `footer`, `scaleBar`, `commands`); `headless` is all of
  them. `toolRail: false` keeps the drawing bar but puts the tools back in its dropdown.
- `getSlot(name)` returns a host-owned element in one of six named places
  (`WORKSPACE_SLOTS`: `header-start`, `header-end`, `drawing-start`, `drawing-end`,
  `footer-start`, `footer-end`). The workspace never styles or reads its content
  and removes it on `dispose()`. `ui.slots` mounts nodes at construction.
- `ui` can change after construction with `setUi({ headless, layout, intervals,
  parts })`; `className`, `density` and `variables` stay construction-time.

## Symbol search interception

`search.onRequest(request)` is called whenever the search would open: the symbol
button, a letter typed on the chart, the command palette, or `openSymbolSearch()`.
Return `true` to say the host handled it (for example it opened its own picker and
will call `setSymbol` later); the built-in panel then stays closed. Any other
return lets the built-in panel open. A throwing handler is reported in the notice
line and the built-in panel opens, so a bug never leaves the person without
search. `request.trigger` says which entry point asked and `request.query` carries
the typed text. `ui.parts.symbol = false` hides the button when the host has its
own picker.

## Command palette, context menu and object tree

- Ctrl/Cmd+K (or `openCommandPalette(query?)`) opens a searchable list of built-in
  commands (symbol search, reload, themes, intervals, chart types, scale modes, view,
  drawing tools, undo/redo, indicators, replay, PNG) and the host's. `registerCommand(command)` returns a
  remover; registering the same `id` replaces. A command's `when()` can hide it,
  `run` may be async. `listCommands()` returns what is currently available.
  `commands: { enabled: false }` removes the palette and its shortcut;
  `shortcut: false` keeps the palette but drops Ctrl/Cmd+K. With an empty query the palette leads
  with a **Recent** group: the last five commands run in this workspace (not stored across loads). **Go to date** (`Alt+G`) opens it on the latest bar's date; a typed date such as `2026-03-01 14:30` (axis time zone) becomes a `Go to …` command that moves the view to the nearest loaded bar and says when the date is outside the loaded range. **Typing on the chart** starts a search, as on other charts: a letter opens the symbol search, a digit opens this palette with an interval command (`15` is 15 minutes, `240` is 4 hours, `4h`, `1D`, `1W`), and Enter switches to it when the feed supports that interval.
- Right-click on the chart opens a menu. Over a drawing it offers lock/unlock and
  delete (a locked drawing cannot be deleted); everywhere it offers fit the price
  scale, reset the view, jump to the latest bar, remove all drawings (when there
  are some), open the command palette and open symbol search. `contextMenu: { items }`
  appends host entries after a divider; `contextMenu: false` leaves the browser's
  own menu alone. The `target` passed to `items` carries the drawing id and the
  price/time under the pointer.
- **Lock price to bar ratio:** the scale button, the price-axis menu or `workspace.setLockBarRatio(true)` (layout `priceScale: { lockBarRatio: true }`). Zooming the time axis then scales the price range by the same factor around its centre, so candles keep their shape (TradingView's switch of the same name); the range no longer fits the data until Auto is pressed. Saved with the document.
- **Candle colours:** the Chart menu's *Rising colour* and *Falling colour* (or `workspace.setCandleColors({ up: '#2962ff', down: '#f7a600' })`, `#rrggbb` only) recolour candles, volume and the legend. A theme preset sets both again, so pick the theme first. Saved with the document.
- **Last price:** the Chart menu's *Last price* switch (palette, `workspace.setLastPriceVisible(false)`, or `render.lastPrice`: `'label-line'`, `'label'`, `'none'`) hides the newest bar's tag on the axis, its dashed line and the countdown under it. Saved with the document.
- **Export data:** the menu's *Export loaded bars as CSV* (also in the palette, and `workspace.exportCsv()`) saves the bars the chart holds
  (`time` in UTC ISO 8601, `timestamp` in ms, open, high, low, close, volume; oldest first). Scroll back or use a longer range
  first for more history. Each visible indicator adds a column per figure after the volume (named like its legend row, empty while it
  warms up), so what you see on the chart is in the file.
- **Price alerts are the host's.** The chart has no alert backend, but the menu and the drawing layer give a host what it
  needs: add an entry that creates the alert in the host's own service, and draw its level as a locked horizontal line.

  ```ts
  contextMenu: {
    items: ({ point }) => point === null ? [] : [{
      id: 'alert.add',
      label: `Add alert at ${point.price.toFixed(2)}`,
      run: () => { void myAlerts.create({ price: point.price }).then(alert => {
        workspace.chart.drawings.add({ id: `alert-${alert.id}`, type: 'horizontal', locked: true, anchors: [{ timestamp: point.timestamp, price: alert.price }] })
      }) }
    }]
  }
  ```

  A locked drawing is not removed by `remove`: unlock it first (`drawings.update(id, { locked: false })`, then `drawings.remove(id)`). Whether the alert fires is the host's server's job.
- The object tree (Objects) lists indicators, drawings and host annotations with
  show/hide, lock and remove. Host annotations are listed read-only: the host owns
  them.

## Compare with another symbol

`addCompare(symbol, { mode })` shows another market with the chart's own (palette: **Compare with another symbol…**, which
opens the built-in symbol list even when the host handles symbol search itself, with the three modes under the search box).
It is an indicator, so the Indicators list, legend and Objects tree hide or remove it, and `removeCompare(id)` /
`listCompares()` do the same from code. Up to 6.

| `mode` | What is drawn | Name |
| --- | --- | --- |
| `rebased` (default) | Its closes moved to start at the chart's own price, so the lines show relative performance | `Compare TICKER · EXCHANGE` |
| `price` | Its own closes on the chart's price axis: the gap between two venues is the gap you see | `Compare TICKER · EXCHANGE (price)` |
| `spread` | `(its close / the chart's close − 1)` in percent, in a pane below with a zero line | `Spread TICKER · EXCHANGE` |

The same market can be added once in each mode. In percentage mode a `rebased` line starts at the same 0% bar as the chart
(see below); in linear mode it starts at the first bar both markets have.

- The bars come from the host's datafeed (`getHistoryKLineData`) for the range loaded. They are fetched again when the
  market changes (a comparison that becomes the chart's own market is dropped), when older bars load, and every 30 seconds
  for the latest bars. The feed's single live subscription belongs to the chart's own market, so the chart does not stream
  a compared one.
- A host that has a live price for it calls `updateCompare(id, { timestamp, close })` with the newest bar (or a correction
  of a recent one), on the chart's period. Every mode of that market takes it, and it is not polled while bars keep coming.
- `rebased` and `price` carry the last close over a gap or a slower period; before the other market's first bar the line is
  not drawn. `spread` compares only bars with the same open time, because a carried-over price would show a spread that
  never existed.
- The legend of a `rebased` line shows the rebased value, not the other market's own price. A feed that serves fewer bars
  per request than the chart shows is asked further back (up to 12 requests) until the shown range is covered; where the
  feed has no history the line is not drawn. While replay runs the other market is not fetched again, and the chart's own
  times cut its line at the replayed bar.
- Core: `rebaseCompare`, `alignCompare` and `spreadCompare` `(main, other)` are the pure calculations.

## The percentage base

`priceScale: { mode: 'percentage' }` reads 0% at the leftmost bar in view and follows it while the reader pans and zooms,
as TradingView does. `base: <time in milliseconds>` fixes it instead: the close of the bar that time falls in is 0% (the
first loaded bar if the time is earlier). `base: 'visible'` is the default. It is saved in the workspace document.

## Several charts

`linkCharts([a, b, c], { crosshair: true, range: true })` (both on by default) makes `EngineChart`s show one moment
together, and returns a function that unlinks them. Pass `workspace.chart` for a `ChartWorkspace`. The range follows what
the reader does (pan, zoom, keyboard, going to a date), not new data arriving, and charts of different periods show the
same span of time. How the charts are arranged on the page is the host's.

`chart.onVisibleTimeRange(listener)` is the piece underneath, for any other kind of syncing.

## Your own indicators

An indicator that reads data outside the bars (a funding rate, another service) is recalculated with
`chart.invalidateIndicator(id)` when that data changes. A figure may set `precision: 1` (decimals in the legend and
readout) or `format: value => …`; `format` also labels the ticks of an indicator pane (the pane uses the first figure that
has one). A price-pane line in the units of the chart's price may set `rebase: true` to start at the same 0% as the chart on
a percentage scale.

## Corrections to closed bars

A live feed may send a bar again after the next one opened. The newest bar and the two closed before it can be replaced by
sending the same `timestamp`; indicators are recalculated. An older bar, or a time that matches no loaded bar, is ignored
with one console warning.

## Short containers

The workspace keeps at least 280px of height, so a shorter container cuts off the time axis. A dashboard of small windows
sets `--sc-min-height` (for example `ui: { variables: { '--sc-min-height': '160px' } }`, or on the host element). The
legend then covers more of the plot.

## Scale bar

Beside the chart-settings panel's percent, log and reverse options, the scale bar
has **Auto** (return to the automatic price range after a manual range) and a
**time-zone menu** for the axis and crosshair labels of intraday bars. Both are also
palette commands.

The menu is a native `<select>` (so the keyboard, type-to-select and screen readers
work as they do everywhere) with two groups: this device's zone and 14 common
financial-centre zones first, then every IANA zone the runtime reports
(`Intl.supportedValuesOf('timeZone')`, about 420 in current browsers), each with its
UTC offset as of now (`America/New_York (UTC-05:00)`), refreshed whenever the menu
takes focus so daylight saving reads true. There is no zone database in the package:
only `Intl`. The default is still `UTC`, and every value that worked before still
works, because the menu's values are the same IANA ids `render.timeZone` always took
(`UTC` and the device zone were the two old toggle states; saved workspace documents
carry the id). A zone the host set that Intl does not list (an alias such as
`Asia/Calcutta`) is added to the menu so it can be shown.

```ts
workspace.setTimeZone('Asia/Taipei')   // RangeError with code 'time_zone_unknown' (or 'time_zone_type')
workspace.getTimeZone()                // 'Asia/Taipei'
```

Palette: **Time zone: UTC / this device / each common zone** (`view.timezone.<id>`), and
the earlier `view.timezone` toggle between UTC and the device zone. Day, week, month
and year bars are unaffected: they read in `SymbolInfo.timezone` (see the time axis).
The pure pieces are exported from core for hosts and agents: `checkTimeZone(value)`
returns `{ ok: true, id }` or `{ ok: false, code: 'time_zone_type' | 'time_zone_unknown', hint }`,
`listTimeZones()`, `localTimeZone()`, `formatUtcOffset(id, at)` and `timeZoneChoices()`.

Limits: offsets in the labels are those of the moment the list was built, not of the
bars on screen, so a chart looking at last winter's bars shows today's offset in the
menu while the axis itself uses the offset of each bar. The menu is one flat list of
IANA ids (no city-name search or localised zone names).

## Locales and themes

```ts
import { registerLocale, registerWorkspaceTheme } from '@supersolutions/super-chart-web'

registerLocale('ja', { 'tool.trend-line': 'トレンドライン' /* any subset */ })
registerWorkspaceTheme('midnight', { base: 'dark', /* chrome and canvas overrides */ })
new ChartWorkspace(host, { datafeed, symbol, period, locale: 'ja', theme: 'midnight' })
```

`en` and `zh-TW` ship. A registered locale may be partial: missing keys fall back
to English, and an unknown key never throws. `setLocale` and `setTheme` change a
live workspace; the saved workspace document records the theme (`dark` or
`light`), never a host-defined theme's colours. Registries are module-global:
register before constructing, and use distinct names.

### `theme: 'auto'` follows the system

`theme: 'auto'` (or `workspace.setTheme('auto')`, or the palette command "Theme: Follow system") picks the `dark`
preset while the page's `prefers-color-scheme` is dark and `light` while it is light, and switches live when the
person changes the system setting, with no reload. `getTheme()` keeps answering `'auto'`; the saved workspace document
records the resolved `dark` or `light`, so a restored chart does not depend on the machine that saved it. Choosing any
other theme (`setTheme('dark')`, a palette command) stops following. The listener exists only while the theme is
`auto` and `dispose()` removes it. `auto` is a mode, not a preset: `registerWorkspaceTheme('auto', …)` and
`extends: 'auto'` throw. The colour-blind sets are chosen by name; `auto` does not pick them.

The default is unchanged: with no `theme` the workspace is dark and restyles through the `--sc-*` variables. Making
`auto` the default would change the look of every embedder that never set a theme, so that stays a decision for the
owner (it is one line in the constructor). In React, `<SuperChart theme="auto" />` works the same way: the prop is
compared with `getTheme()`, which stays `'auto'`, so a re-render does not reapply it. Without `matchMedia` (a
server-rendered shell, an old WebView) `auto` reads as dark.

The pieces are exported on their own for hosts and sibling libraries: `resolveThemeName(name, window)`,
`followColorScheme(window, onChange)` (returns the stop function) and `prefersDark(window)`.

### A rise in red

`theme: 'dark-red-up'` and `theme: 'light-red-up'` draw a rise in red and a fall in green, as the Taiwan, China and
Japan markets are read. Candles, volume bars, zones, annotation tones and indicator histograms change sides together;
surfaces and the meaning of the interface's success and danger colours stay. The chart does not pick this from the
language: the host chooses it, for example `theme: locale.startsWith('zh') ? 'dark-red-up' : 'dark'`.

### Colour-blind safe themes

`theme: 'dark-colorblind'` and `theme: 'light-colorblind'` (also `render.theme` on `EngineChart`, and in the
command palette) keep the dark or light surfaces and swap the green/red market colours for the Okabe-Ito
blue/orange pair, which holds in the common forms of colour-vision deficiency. The same set colours volume bars,
zones, annotation tones and the indicator lines (which move off blue and orange so they do not read as candles).
Measured on the token values: up and down hold 5.2:1 or better against the chart surface and the price text on
their fills 5.2:1 or better; simulated deuteranopia, protanopia and tritanopia (Machado 2009) put the up/down
colours 85 to 111 CIELAB units apart, against 17 to 36 for green/red under protanopia and deuteranopia.
Colour is still not the only cue: `hollow-candles` and `hollow-down-candles` separate direction by fill.

## Reading the chart without seeing it

The chart region is a focusable group with an accessible description, `describe()` on `EngineChart`
and `ChartWorkspace.chart`: how many bars are in view, the time span, the last bar's open/high/low/close and
its change against the bar before, and the visible indicators. It refreshes at most about once a second while a
feed ticks and is never announced by itself, so a live chart does not chatter.

Shift+Left / Shift+Right step the crosshair bar by bar (the first press lands on the last bar in view). Each step is
announced through a polite live region (time, open, high, low, close, change, volume), the view pans when the next bar
is out of sight, and the crosshair stays on that bar until the pointer moves or Escape is pressed. Unshifted arrows still
pan. `descriptions` on the chart options (the workspace fills it from its locale: `en`, `zh-TW`) replaces the wording.

## Hold to draw

`chart: { drawByHolding: true }` (or `{ holdMs, erase }`) turns on a pen gesture
on the chart. Press and keep the pointer still for `holdMs` (default 333ms,
within an 8px slop): the cursor changes and a status line says it is armed.
Then draw. On release the stroke is recognized into the most likely shape: trend
line, horizontal or vertical segment, ray, arrow, rectangle, ellipse, circle or
triangle. The best guess is added as an ordinary drawing (undoable); **Tab** cycles
through the other candidates and **Esc** removes it. A zig-zag scribble erases the
unlocked drawings it crosses (`erase: false` disables that). A stroke too small
or too ambiguous reports `unrecognized` and draws nothing. A press that moves
before the hold elapses stays a normal pan. Events arrive through
`onHoldDraw` / `setHoldDrawListener` for hosts that want to react. The recognizer
itself is pure (`recognizeStroke` in core) and runs without a DOM.

## Host annotations

`workspace.annotations` is the scoped annotation layer. Besides the built-in
`level`, `zone` and `marker` there are templates: `trend`, `ray`, `fibonacci`
(`params.levels`, `params.extend`, `params.prices`), `plan`, `event`, `arrow`
and `callout`. `registerTemplate` adds your own: a pure function from projected
anchors to a bounded list of figures; the layer validates, clips, themes and
paints, so a faulty template loses only its own annotation. In a figure,
`width` on a `rect` is the rectangle's width and `strokeWidth` its border.
Within one mark, words take room in the order the template lists its `text` figures, so put the one that must
stay readable first; across marks, `priority` decides.

The host owns every mark. The chart never edits or removes one; it reports what
the person did, and the host answers with `setAnnotations`:

| The person | The host hears | Notes |
| --- | --- | --- |
| clicks or taps the plot | `chart.onPlotClick(({ timestamp, price, x, y, pointerType }) => ...)` | Not for a pan, pinch or long press, nor while a drawing tool is armed |
| clicks or taps a mark or its label | `workspace.onAnnotationClick(({ id, layer, key, group }) => ...)` | Open it, or ask and then write the layer without it. Without a workspace: `onPlotClick` + `annotations.hitTest(x, y)` |
| drags a `draggable` mark | `workspace.onAnnotationIntent(event)`: `start`, `move`, `commit`, `cancel` with `key`, `anchor`, `time`, `price` | Write `anchors[event.anchor] = { time, price }` on `commit`, or nothing to refuse |

`draggable: true` works on a `level` (price only), a `marker`, and any template
with prices (`trend`, `ray`, `fibonacci`, `plan`, `arrow`, `callout`, your own),
one anchor at a time. A `plan` stop moves in price only. An `event` has no price
and is rejected with `bad_style`.

| Spec field | Does |
| --- | --- |
| `opacity` (0 to 1) | Fades the whole mark, words included |
| `priority` (number, default 0) | When labels would overlap, higher keeps its words; a label with no room is drawn as a dot, which opens on hover. A label never moves up or down: it stays level with the price it names |
| `axisTag: false` | No price-axis tags for this mark |
| `autoscale: true` | The automatic price scale widens to show the mark's prices (only while its time is in view; a hand-set range is left alone) |
| `author: 'user'` | A person's own mark: solid, with a plain chip in the mark's colour. The default, `'assistant'`, is dashed with a violet chip and diamond |

`plan` takes entry, target and stop, shows reward:risk and draws only a note for
an inconsistent plan. The area towards the targets takes the theme's up colour
and the area towards the stop its down colour, for a long and a short alike. When its words have no room, the entry
line keeps them first, then the stop, then the targets in order. `params.targets` adds further targets on the same side
(`'71000,74000'`: commas separate prices, so no thousands separators; up to 6),
and `params.targetLabel`, `stopLabel`, `longLabel`, `shortLabel`, `ratioLabel`
and `invalidLabel` replace its words.

```ts
workspace.annotations.setAnnotations('notes', [{
  key: 'setup', kind: 'plan', author: 'user', draggable: true, autoscale: true,
  anchors: [{ time: t0, price: 100 }, { time: t1, price: 112 }, { time: t1, price: 94 }],
  params: { targets: '120', targetLabel: '目標', stopLabel: '停損', longLabel: '做多', ratioLabel: '風報比' }
}])
const offClick = workspace.onAnnotationClick(({ key }) => openNote(key))
```

React Native draws the same templates, plan targets and words included. Clicks,
drags and the other spec fields above are web only. See
[API-LAYERS.md](API-LAYERS.md) and [TRADE-HEADS.md](TRADE-HEADS.md).

## Event marks

A `Datafeed` with the optional `getMarks(symbol, period, from, to, { signal })` gets earnings dates, dividends,
splits and headlines drawn on the chart. The workspace asks for the visible range plus one view-width on each side
after the view has settled, and again when the symbol or interval changes or `refreshMarks()` is called; it never
polls. Each mark lands on the bar that contains its time and is drawn as one marker through the annotation layer
(layer `datafeed:marks`, so host annotations are never touched); marks that share a bar read `A · B · C +2`.

* The tooltip opens on hover, and on a tap on touch screens. The Objects menu lists the marks in words, newest first
  (50 shown, the rest counted), for the keyboard and screen readers; the canvas markers carry only the short label.
* An "Event marks" switch in the presentation panel and the command palette entry (`Show or hide event marks`) hide
  them; the choice is the viewer's and is not saved in the workspace document. Both exist only when the feed has `getMarks`.
* `getMarksState()` returns `status` (`unsupported`, `hidden`, `idle`, `loading`, `ready`, `error`), the counts, the
  covered range and every rejected mark by stable code (`bad_label`, `duplicate_id`, `out_of_range`, `too_many_on_bar`
  ...). One faulty mark never hides the others; a failing feed leaves the chart as it was. The codes and the wire
  shape are in [DATAFEED-HTTP.md](DATAFEED-HTTP.md); `validateMarks` and `placeMarks` are exported from core and run
  without a DOM.
* Limits: 10 marks per bar, 1000 per answer; text is plain, never HTML. A host that wants its own look uses annotations
  directly. There is no filtering by category yet.

## Trading sessions

`SymbolInfo.session` is an optional weekly schedule for a symbol that does not trade around the clock. With it the
chart shades pre-market and after-hours bars, draws a faint dashed line where a new local date begins, ends the
bar-close countdown at the real session close, and says "pre-market" or "after hours" when a keyboard user steps the
crosshair onto such a bar. A symbol without `session` (most crypto) behaves exactly as before. It is a field of
`SymbolInfo`, not tied to any one product.

```ts
const symbol = {
  ticker: 'SESSION', timezone: 'America/New_York',
  session: {
    regular: '0930-1600', pre: '0400-0930', post: '1600-2000',
    closed: ['2026-11-26'],                                                   // Thanksgiving
    exceptions: { '2026-11-27': { regular: '0930-1300', post: '1300-1700' } } // early close
  }
}
```

| Member | Rule |
| --- | --- |
| `timezone` | IANA zone the times are read in (default: the symbol's `timezone`, then UTC). Daylight saving moves the times in UTC by itself |
| `regular`, `pre`, `post` | segments `HHMM-HHMM[:days]` separated by commas; `regular` is required. `days` are digits `1` Monday to `7` Sunday, default `12345`. `2400` may end a segment. An end at or before the start crosses midnight and belongs to the day it starts on (`2200-0600:12345`); `0000-0000` is refused, write `0000-2400`. Where schedules overlap, `regular` wins over `pre`, `pre` over `post` |
| `closed` | dates (`YYYY-MM-DD` in `timezone`) with no session at all |
| `exceptions` | `{ date: { regular?, pre?, post? } }`: each member replaces that field for the date, `''` means none; no `:days` here. At most 2000 dates in `closed` and `exceptions` together |

* **Checking.** `compileSession(session, fallbackZone)` (exported by core, DOM-free) returns the checked schedule or
  `session: null` with every fault listed as `{ field, code }`: `bad_session`, `bad_timezone`, `bad_segments`,
  `bad_date`, `too_many`. A schedule with any fault is ignored as a whole, so a half-right one never misleads;
  `getSessionState()` on the workspace says `none`, `active` (the zone and the kind of the newest bar: `regular`,
  `pre`, `post` or `closed`) or `invalid` with the issues. `sessionKindAt`, `sessionChangeAfter`, `sessionBarClose` and
  `sessionLayout` answer the same questions without a chart.
* **Shading.** Intraday periods only: a bar of a day or more has no time of day. Pre-market and after-hours bars get
  a wash behind them (in every pane, so volume and indicators line up); the line marks the first bar of each local
  date in the session's zone. Bars outside every segment (a feed that sends overnight or weekend bars) are left bare.
  Bars sit at equal steps, so a closed weekend is not a gap on the axis.
* **Countdown.** A host-supplied `countdown.closeTimestamp` still wins. Otherwise an intraday bar closes at its period
  or at the end of the session stretch it opened in (a 15:30 hour bar on a 16:00 close counts down to 16:00), as
  exchanges split bars at the session edge. A bar of a day or more closes at the last regular close before its
  calendar end. A bar that opened while the market was closed keeps the period estimate.
* **Limits, plainly.** The chart trusts the schedule: it does not know exchange calendars, so holidays and early
  closes exist only where the feed lists them. Daylight-saving gaps are read with the later offset. The day line is a
  calendar date, not a futures session start. There is no viewer switch to hide the shading yet, and extended-hours
  bars appear only if the datafeed sends them.

## Price-driven styles

The price mode control, `setPriceMode(mode, options)` and the command palette offer five styles that make one
mark per price move instead of one per time bar: `renko`, `line-break`, `range`, `kagi` and `point-figure`. Marks are ordinary
candles (a Renko brick has no wick; Kagi is drawn as a step line; a point and figure column is one bar drawn as X or O boxes), so indicators, volume, drawings, the crosshair and the
keyboard reading work on them. The time axis is no longer evenly spaced in time.

| Style | Rule |
| --- | --- |
| Renko | Traditional, closing prices. Bricks sit on a lattice of `size` anchored at the first close rounded down. A brick in the trend's direction needs a close one brick beyond the last brick; a reversal needs two. A close that jumps several bricks makes them all. |
| Line break | `lines` deep (default 3), closing prices. The first line joins the first two different closes. A close beyond the last line's close extends the trend; a close beyond the high or low of the last `lines` lines reverses it. Every line opens at the previous line's close, reversals included. |
| Range bars | Every finished bar spans exactly `size`. Inside each source bar the path is open, low, high, close for an up bar and open, high, low, close for a down bar (OHLC cannot say which came first, so this is an approximation; tick data would be exact). The next bar opens at the previous close. The bar still forming is the last one. |
| Kagi | Fixed reversal amount `size`, closing prices. One bar per vertical line, from the previous turning point to its current end. Line thickness (yang/yin) is not drawn. |
| Point and figure | Boxes of `size` on a lattice (box k covers `k * size` up to `(k + 1) * size`). A column of X grows upward, a column of O downward; one column is one bar. A move against the column of `reversal` boxes (default 3) from its end starts the next column beside it. `method: 'close'` (default) fills boxes from closes; `method: 'high-low'` uses the highs while X grows and the lows while O grows, and a bar never both extends and reverses a column. The first column goes whichever way price first leaves the first box. It is drawn as X and O glyphs on a box grid (a solid bar when boxes are too small to hold a glyph), and the box height follows the price scale, also a logarithmic one. |

`size` is the brick, the range, the Kagi reversal or the point and figure box in price units. Without one it is the 14-bar average true range of
the loaded bars, measured when the mode is chosen or a symbol loads and then kept, so it does not drift with every
tick. Pass `options.size` to fix it. A source bar that makes more marks than it has milliseconds throws a
`RangeError` that asks for a larger size, and a size that would make millions of marks is refused.

Limits, deliberately:

- A style is computed from the history that is loaded. It does not load older pages (older marks depend on every
  bar before them), and the view stays where it is while live ticks arrive: new marks are appended and the forming
  mark is replaced, with no reset. A tick does not re-derive the history: the adapter keeps each style's state and the
  state before the last source bar, goes back to it and feeds the changed bar, so a tick costs the same on 5,000 and on
  500,000 bars (measured about 0.6 ms or less per tick at 100,000 bars, against 5 to 29 ms before). The chart always holds
  exactly what deriving the whole history from scratch gives; the tests compare the two after every tick of a random run.
- Prices so large for the size that a level overflows, and a bad bar (non-finite price, repeated or older timestamp) are
  refused with a `RangeError`; a refused bar never enters the history.
- Replay needs the real bars: starting it in a price-driven style throws, and a style cannot be chosen during replay.
- The mode is not part of a saved workspace document.
- Volume of the source bars is shared out over the marks they made; bars that made no mark yet wait for the next one.
- The transforms are pure and exported from `@supersolutions/super-chart-core` (`toRenko`, `toLineBreak`,
  `toRangeBars`, `toKagi`, `toPointAndFigure`, `deriveBars`, `averageTrueRange`), `createDerivedBuilder` is the same
  rules as a state machine fed bar by bar, and `createDerivedSeriesPort` is the adapter the workspace uses between its
  loader and the chart, for hosts that build their own.
- The point and figure render type (`chartType: 'point-figure'`) needs `pointFigureBox`, the price height of a box, and is
  refused without it; the price mode sets both. It is left out of the chart-type select and is not saved in workspace
  documents, which also keep the chart type that Kagi borrowed (step line) out of the file.

## The default layout

A chart with no options looks and behaves like the charting tools people already know, and every part can be changed.

- **Price axis on the right** (`layout.axisSide: 'left' | 'right'`, default `'right'`). The strip is as wide as the widest
  label needs, at least 52px. `axisStrip(geometry)` in core says where it is; the labels, the last-price tag, the cursor
  tag, annotation tags and the axis hit area all read it, so a host layer that paints beside the axis should too.
- **Volume as a band** at the foot of the price pane (`pane: 'overlay'`, `layout.overlayRatio`), on its own scale and
  never part of the price range, drawn behind the candles. Any indicator that returns bars can use `'overlay'`.
- **Legend** over the plot (`render.legend`, `render.legendTitle`): title, O H L C and the change for the latest bar or
  the bar under the pointer, then one row per price-pane indicator. Below 400px of plot width it keeps the close only.
  It is drawn on the cursor layer, so a pointer move repaints only it. Real prices, whatever the axis mode. Many
  indicators make it tall: the third button beside an indicator's row (or the palette command **Fold the indicator
  list**, or `workspace.setLegendCollapsed(true)` / `render.legendCollapsed`) folds the rows into one line ("6 indicators")
  and the same button on that line unfolds them. The quote row always stays.
- **Market bar**: symbol, intervals, chart-type menu (with a picture per type), Chart settings, Indicators (search, then
  add), Replay, Objects. **Footer**: quick ranges, a live clock, time zone, `%`, `log`, Auto, and Load older.
- **Context menus**: over the plot — copy the price, draw a horizontal line there, fit, reset, latest, palette,
  search, start Replay from the bar under the pointer, copy the chart as an image (over a drawing, also lock, clone, hide and delete it); over the price axis — automatic range, linear / log / percentage, invert; over the time axis — go to date,
  reset, latest.
- **Dragging** the plot moves time and, once the drag is clearly vertical, the price range (it turns manual); dragging the
  axis scales it; a double click on the axis returns to automatic.
- **Indicators**: the workspace registers the technical and classic packs next to the seven built-ins (`indicators: { catalog:
  false }` keeps only the built-ins), about 80 in all. The menu lists them by family (trend, momentum, volatility, volume,
  levels) and searches name, long name, keywords, Chinese keywords and the name shown in the viewer's language
  (`searchIndicators(names, query, alsoNamed?)`, `indicatorInfo` in core). With `zh-TW` the menu, the on-chart list, the Objects panel
  and the palette show each indicator's Chinese name; a host names or rewords any indicator in any language with
  `registerLocale('ja', { 'indicator.SC_CHOP': '…' })` (the key is `indicator.` and the registry name), and an indicator without
  an entry keeps its English label. The legend's short names (`CHOP 14`) are not translated. An
  indicator that only repeats another (`SC_RSI` and `RSI`) is not listed twice. A bare `EngineChart` still registers a pack
  only when told to.
- **Hotkeys** (hold Alt; by physical key): T trend line, H horizontal line, J horizontal ray, V vertical line, F Fibonacci
  retracement, I pitchfork, Shift+R rectangle, R reset the view, S save a PNG. `HOTKEYS` lists them; the palette shows each
  one beside its command. They do nothing while an input or select has focus.
- **Watermark.** The symbol sits large and faint behind the candles with the market name and interval under it. It is a render option (`render.watermark`), so a host can replace the text or turn it off; the viewer can hide it from the Chart menu (Watermark) without touching the host's option, and the Chart menu also holds Grid lines (`render.gridLines`: horizontal, vertical, both or none) and Legend (`render.legend`).
- **Shortcuts.** `Alt+T` arms the trend line and so on (listed beside each command in the palette). The one-point drawings, `Alt+H` (horizontal line), `Alt+J` (horizontal ray), `Alt+V` (vertical line) and `Alt+C` (cross line: a horizontal and a vertical line through one point), are put where the mouse points at once, as in other charting tools; with the mouse off the plot they arm the tool instead. `?` opens the palette, so the list is one key away. Shortcuts do nothing while a field has focus.
- **Drawing colour.** New drawings are blue (the `drawing` token), not white, so they stand apart from price and from text. Change it for one drawing with the style bar, for all of them with the `color` render option, or per theme through a registered colour set. Violet stays the assistant's colour.
- **Quick measure.** Shift and drag on the plot (cursor tool, mouse) shows the price change, its percentage, the bars spanned and the elapsed time between the two bars, in a box tinted by direction. It is not a drawing: it is not saved or undone, stays put when you pan or zoom, and goes on the next plain press or Escape. For a measure that is kept, use the Price range tool.
- **Legend actions.** Point at an indicator's row in the legend and two buttons appear beside it: settings (opens the Indicators menu, where the parameters are edited) and remove. They show for a mouse only; on touch use the Indicators menu.


## High and low price lines

A host with its own palette can set `render.indicatorColors` (one to three CSS colours for the indicator lines without a colour of their own, in drawing order) and `render.barOpacity` (0.1 to 1, how opaque volume and histogram bars are, in the candle's colour); the theme's colours are used for what it leaves out. They are not saved in the workspace document.

The Chart menu's **High and low** button (also the command palette entry) draws a dashed line and an axis tag at the highest high and the lowest low of the bars on screen. Off by default; saved in the workspace document as `render.highLowLines`. A tag that would sit on the last-price tag is skipped. The **Average close** button does the same for the mean close of the visible bars (`render.averageLine`, `setAverageLineVisible()`). `workspace.setHighLowLinesVisible(boolean)` does the same from code.
