# Changelog

Releases of the `@supersolutions/super-chart-*` packages, which share one version. Older releases are in the git
history (`git log --oneline`, one commit per release). Nothing here is published by this repository's commits.

## 0.27.0

### Changed

- The chat plugin pins `@supersolutions/super-protocol` 0.8.0.
- Install lines, a first snippet and `llms.txt` in the packages' docs.

### Fixed

- The Svelte package's types resolve under `moduleResolution: node16`.

## 0.26.0

### Added

- **`@supersolutions/super-chart-vue`, `-svelte` and `-solid`**: `<SuperChart>` for Vue 3.5+, Svelte 5+ and Solid 2, with the props, events and disposal of the React component, access to the workspace (template ref, `bind:workspace`, `ref`) and `useWorkspaceEvent`. No React. The Solid package is the one place Solid is a peer dependency.
- `mountSuperChart(element, props)` in `super-chart-web`: keeps a workspace in step with a component's props. The three new packages are built on it.

## 0.25.1

Two changes to how the built-in `plan` looks:

- **Profit and loss keep their colours, long or short.** The area towards the targets takes the theme's up colour and the area towards the stop its down colour. A short used to draw them the other way round.
- **Entry and stop keep their words first.** When a plan's labels have no room, the targets shrink to dots before the stop, and the stop before the entry line (React Native hides them instead). It was the reverse.

## 0.25.0

Three behaviour changes to check before upgrading:

- **A label with no room is drawn as a dot** instead of over another label; hovering the dot or its mark opens it. `priority` decides which labels keep their words.
- **A `rect` figure's `width` is only its width.** It was also used as the border thickness, which filled the block. A custom template that wants a thicker border sets `strokeWidth` (0.5 to 8, default 1.5).
- **`draggable` is accepted on marks other than `level`** (before, `bad_style`), and `onAnnotationIntent` events now carry `anchor`, `time` and `fromTime`. A host that assumes every intent is a level's price should check `anchor` and the mark's kind.

Also:

- **Clicks and taps.** `chart.onPlotClick(listener)` gives the time and price on the price plot; `workspace.onAnnotationClick(listener)` gives the mark that was hit.
- **Drag markers and template anchors**, time and price. The chart still only reports intent.
- **Per-mark `opacity`, `priority`, `axisTag`, `autoscale` and `author`** (`user` draws solid with a plain chip, apart from the assistant's marks).
- **Trade plan:** further targets (`params.targets`) and replaceable words (`params.targetLabel`, `stopLabel`, `longLabel`, `shortLabel`, `ratioLabel`, `invalidLabel`). Custom templates can declare `prices` and `handle`.
- **Chat plugin:** `chart_annotate` describes the new plan params and warns on targets that are on the wrong side or not numbers.
- Fixed: `registerTemplate` dropped a template's `priceless` flag.

## 0.24.1

- `@supersolutions/super-chart-chat-plugin` depends on `@supersolutions/super-protocol` 0.6.0 (it was 0.5.0), the version Super Chat 0.11.0 uses, so a project with the plugin and Super Chat installs one copy of the protocol. No chart behaviour changes.

## 0.24.0

Two behaviour changes to check before upgrading:

- **A percentage scale now reads 0% at the leftmost bar in view**, as TradingView does, and follows it while you pan and zoom. It used to read 0% at the first loaded bar, however far off screen. For a fixed point, set `priceScale.base` to a time in milliseconds (the close of the bar it falls in is 0%); a rebased comparison starts at the same 0%.
- **A live bar may now correct one of the two bars closed before the newest.** Feeds that revise a candle after the next one opened were ignored before; the revised bar is applied and the indicators recalculated. Older bars, and times that match no bar, are still ignored.

Also:

- **Red for up.** Themes `dark-red-up` and `light-red-up` draw a rise in red and a fall in green (candles, volume, zones and tones together).
- **Compare three ways.** `addCompare(symbol, { mode })`: `rebased` (default, as before), `price` (the other market at its own price on the same axis, for two venues of one market) and `spread` (its distance from the chart's close in percent, in a pane below; only bars with the same open time are compared). The search box offers the three; core adds `alignCompare` and `spreadCompare`. `listCompares()` now reports each `mode`, and a comparison is named with its venue.
- **`workspace.updateCompare(id, bar)`** takes a compared market's newest bar from your own live feed; a market fed this way is not polled.
- **`chart.invalidateIndicator(id)`** recalculates an indicator that reads data of your own.
- **`linkCharts(charts, options)`** makes charts share their crosshair and time range; it returns an unlink function. Built on the new `chart.onVisibleTimeRange(listener)`, which reports navigation by the reader, not data arriving.
- **Indicator figures take `precision` or `format`** for the legend and readout (`format` also labels the indicator pane's axis).
- **Short containers**: `--sc-min-height` (default 280px) lowers the workspace's minimum height.
- Fixed: the 30-second comparison refresh could discard the result of a fetch already running after older bars loaded.

## 0.23.0

- **Scaling the price axis no longer jumps.** A drag on the axis and a burst of wheel events scaled the range the previous frame had already scaled by the factor of the whole gesture so far, so the factor compounded: a 150 px drag scaled the range ten times instead of one and a half, a trackpad stroke of 160 px shrank it 160-fold, and each further mouse notch scaled more than the last. Each gesture now scales the range it started from (a drag) or a target that each event multiplies (the wheel), by `exp(gain * pixels)`, about the price under the pointer, in the axis's own space (log prices on a log axis), so zooming in and out by the same distance returns to the same range and the price under the pointer stays put on every frame.
  - The wheel glides to its target instead of jumping a step per event: a mouse notch (about 18%) over about 150 ms, a trackpad's stream of small deltas with only a short smoothing, a pinch (ctrl+wheel) with its own gain. Line and page deltas are converted to pixels and one event is clamped, so Firefox and fast spins behave like Chrome. Under reduced motion the range lands at once.
  - The zoom limits (1/200 to 10 times the automatic range) now clamp the range instead of ignoring the input, so the axis no longer stalls at a limit.
  - A flicked touch or pen drag on the axis coasts briefly after release (not a mouse; `inertia: false` turns it off).
  - A double-click on the axis, or Auto, eases from the hand-set range to the automatic one instead of jumping.
  - **The automatic price range no longer stops part-way.** Its easing step marked the frame for a rebuild and then cleared the mark, so the range froze after one step until the next tick or pan, then jumped the rest.
  - **Price labels and their grid lines fade when a zoom changes the tick density** instead of popping: the in-between values leave over about 105 ms (ease-out) and new ones arrive over about 140 ms; labels that stay are opaque and move with the scale. A tick keeps its identity by value, a reversal mid-fade continues from its opacity (no flicker at a threshold), ticks that scroll in or out with an unchanged step appear at once, and reduced motion or `animation: false` shows them at once. Core exports `TickFader`; the time axis is unchanged (different tick code).
  - New chart option `priceAxis` (`PriceAxisOptions`, defaults in `DEFAULT_PRICE_AXIS`), and core exports the scale math (`AxisZoomGlide`, `dragAxisRange`, `normalizeWheelDelta`, `wheelKind`, `unpaddedRange`). The React Native axis drag uses the same drag gain.

- **Annotations focus what is being read.** A crowded analysis (levels, zones, a trend and a plan on one chart) was a pile of equally loud marks. Now, when something points at marks, they draw bolder with a glow and every other annotation dims to 22% (`focusDim`), its axis tag to half:
  - Hovering a mark or its label on the chart lights it, or its whole `group` when it has one. The workspace does this by default (`attachAnnotationFocus` for a host that uses `EngineAnnotations` directly) and tells `workspace.onAnnotationHover(listener)`, so a chat card or legend can light its matching row.
  - New optional spec field `group` (one step of an analysis, one trade plan). `setEmphasis` also takes `{ keys, groups }`. A highlighted range (`setRangeHighlight`) dims the marks outside it. The chat plugin's `ref:` links get the dimming without a change.
  - `setLeadGroup(group, layer?)` lets the newest group read first while an agent is still drawing; the others stay at 55% (`leadDim`). `setDimming({ focus, lead })` changes both at runtime.
  - Focused marks paint last and place their labels first, so they keep their spot and the others move aside. `hitTest(x, y)` finds the mark under a point (its label first, then the nearest line or marker, then the smallest band).
  - **Marks draw in the way a hand draws them** with `setAnnotations(layer, specs, { animate: true })`: a band grows from its first anchor's corner to the opposite one as if dragged, a level runs out both ways from its anchor, a trend runs from its first point to its second and on along its extension, a box or path grows along its length, a marker pops with a small overshoot, and the words fade in as the shape lands. A glowing tip rides each growing edge. Every frame is painted (`requestAnimationFrame`), only keys new to the layer draw in, one after another (`drawIn: { duration: 560, stagger: 160 }`, `setDrawIn` at runtime, `isDrawingIn()`), and reduced motion shows them at once. The chat plugin's `chart_annotate` draws the agent's new marks in; restoring a card shows them at once. The geometry and timing are exported from core (`drawInBox`, `drawInCorners`, `drawInLine`, `drawInPolyline`, `drawInMarkerScale`, `drawInWords`, `drawInProgress`, `drawInTotal`, `DEFAULT_DRAW_IN`), so an app's own overlay can draw in the same way.
  - The playground has an "Agent marks (focus)" section: a four-step crowded analysis, an answer whose phrases point at its marks, step-by-step drawing, and sliders for both opacities and the draw-in timing.

## 0.22.0

- **The host's `render.formatPrice` now reaches the price axis, the last-price tag and the high and low pins**, not only the legend. Before, the chart replaced it with the scale's own label when it painted the price pane, so an app that wrote prices with thousands separators (`48,455.90`) got them in the legend and plain digits (`48455.90`) everywhere else. A percentage scale keeps its own labels (its numbers are percentages), and so do the indicator panes (their numbers are not prices). Without `formatPrice` nothing changes.
- **The heatmap's blocks no longer shimmer when you pan or scale the chart.** The grid was cut to fit the window (columns split the visible bars evenly from a fractional start, rows split the visible price range evenly), so every pan or scale step re-cut every cell and re-binned the book into different blocks. The grid is now anchored to the data: column edges fall on multiples of a round number of bars (1, 2, 5, 10, ...) and row edges on multiples of a round price step (a round ratio on a log scale, steps of 1, 1.25, 1.6, 2, 2.5, 3.2, 4, 5, 6.5, 8), so a cell keeps its bars, its price band and its size while the window moves, and the grid re-cuts only when the zoom crosses a round number. Rows are 4 to about 6.5 px tall. The grid reaches up to one cell past each edge of the plot. `DepthHeatmapFrame` gains `columnEdges` and `rowEdges` (pixel positions of the cell edges), `inspectDepthHeatmap` finds the cell by them, and the layer draws the image at the grid's own place. A frame's `columns` and `rows` are no longer a function of the window alone; code that mapped a pixel to a cell by `(x - left) / width * columns` must use the edges.
- **Charts can follow each other.** `chart.onCrosshair(listener)` tells the timestamp of the bar under the pointer (`null` when it leaves); `chart.setSyncedCrosshair(timestamp | null)` shows a vertical crosshair at that time while the pointer is elsewhere (it tells nothing back, so two charts mirror each other without an echo); `chart.getVisibleTimeRange()` and `chart.setVisibleTimeRange(from, to)` read and set the time the plot shows, past the loaded bars by repeating the end bar's length. The host decides what syncs with what; nothing is stored or fetched.
- **`legendAmplitude` render option** adds the bar's amplitude (high minus low over the previous close) after the change in the legend. Off by default; skipped in the compact one-price legend.
- **`workspace.selectDrawingTool(tool | null)`** arms a drawing tool the way the rail does (the rail and the dropdown show it), for a host that builds its own bar of favourite tools. Returns false when the tool is not available.
## 0.21.1

- **The native chart redraws far less while you pan and pinch.** A report from a Pixel 9a (120 Hz) showed 16% janky frames (p90 113 ms), nearly all with a slow UI thread and a slow bitmap upload: each React redraw re-rasterises the SVG strip (three plot widths wide) and uploads it.
  - A pinch now scales the drawn strip on the UI thread. JS redraws it at most every 120 ms, once it has been stretched or squeezed by more than about 12%, and once when the fingers lift. Before, it redrew on every finger move.
  - The price range no longer slides while a finger is down or a fling coasts, so a buffer refill during a pan is one redraw again, as in 0.20. It slides after release, and while it slides only the visible plot is drawn, not the strip three plot widths wide.
  - The strip is a hardware layer on Android, so moving or scaling it reuses its GPU texture.
  - Marker portraits (`markers` with `avatarUri`) are native images above the SVG instead of SVG images, which react-native-svg decoded again on every redraw.
## 0.21.0

- **The native chart eases like the web chart.** In `@supersolutions/super-chart-react-native` the automatic price range now slides to fit the bars instead of jumping, after a pinch, a fling that comes to rest, a new bar or a different chart type, and it holds steady across small moves as on the web (4% slack). A range set by dragging the price axis still follows the finger; double-tapping the axis eases back to automatic. The `zoom` handle method and the return to the latest bar (`resetViewport` and a double tap on the plot) glide to their place; a drag or pinch interrupts them. New props `animation` (default true; off when the system asks for reduced motion) and `motion` (`zoomTau`, `navTau`, `priceTau`, the same time constants as the web chart). The glide after a flicked drag was already native and is unchanged.
## 0.20.0

- **The depth heatmap has an explicit intensity window.** `DepthHeatmapOptions.floor` hides cells below a size and `ceiling` sets the size that reads as full brightness, both in the snapshots' own unit. Unlike `clip` they do not move with the data on screen, so two charts, or two moments, can be compared on one scale. `DepthHeatmapFrame` now also carries `sizes`, `columnTimes`, `rowLow` and `rowHigh`.
- **Heatmap colours and smoothing.** New render options `palette` (`viridis` by default, `magma`, `ice`, `lava`, or your own two to sixteen `[r, g, b]` stops; a bad palette fails when the layer is created) and `smooth` (blend neighbouring cells instead of drawing blocks). Faint cells stay faint so the candles underneath stay readable.
- **Read the heatmap at a point, and find its walls.** `inspectDepthHeatmap(frame, x, y, radius)` returns the cell under a plot position and its neighbourhood (for a tooltip or magnifier), and `findDepthWalls(frame, options)` returns the largest levels above and below a reference price in the newest column that holds anything. Both are pure functions of the projected frame.
- `docs/LIQUIDATION-HEATMAP-STUDY.md`: study of Coinglass-style liquidation and order-book heatmaps, what belongs in this library, and the plan for data. The heatmap is still an engine layer fed by the host; nothing in the workspace UI or any data source ships with this release.

## 0.19.0

- **The chart opens, and zooms, at a scale like other charts.** With no `count`, the web chart opens at about 8 px a bar (the plot width / 8, 60 to 400 bars) instead of a fixed 160, which made candles huge on a wide screen. A wheel notch (100 px) now zooms by about 10% (was 22%), and one event can zoom at most as much as 120 px of wheel (was 400 px, more than 2x), so a fast spin or a large trackpad delta cannot leap across the range; trackpad pinch is unchanged. Core: `openingBarsForWidth(plotWidth)`, `RealtimeView.setOpeningCount(count)`.
- **The automatic price axis follows the bars in view both ways.** It used to widen while you dragged or zoomed and tighten only after you let go, and only when it had become 15% too loose, so it looked as if it only ever grew. It now tightens as well as widens under the hand (eased, not jumping), and fits again at 4% looseness. `ScaleHold.interacting` is ignored.
- **A drag on the plot no longer fixes the price range by accident, and a range it fixed lets go.** The drag must now be at least 20 px up or down and more vertical than sideways (was 10 px and half as vertical as sideways). Once zooming or panning in time leaves the bars in view filling under a quarter of a range such a drag set, or mostly outside it, the range is let go and the axis fits the bars again. A range from the price axis, the zoom box or the host is never let go this way.

## 0.18.0

- **Navigation and the price axis move instead of jumping.** The latest-bar button, the range buttons, go-to-date and a new bar sliding in glide to their place; the automatic price range eases to fit and still only widens while you drag, then fits on release; wheel zoom is a little smoother. One small motion module in the core (`resolveMotion`, `approachShare`, time constants `zoomTau`, `coastTau`, `navTau`, `priceTau`) drives them frame-rate independently. `chart: { animation: false }` or the system's reduced-motion setting turns the new motion off; `chart: { motion: { ... } }` tunes it. Menus, the search panel and the dialog fade in.
- **Double-click the plot to open chart settings, grouped in tabs.** Symbol, Status line, Scales and lines and Canvas, with live preview, Ok and Cancel, in English and Traditional Chinese. Also under Chart → More settings…, in the command palette and as `workspace.openSettings()`.
- **Candle parts and colours.** New render options `candleParts` (body, border and wick, each with a rising and a falling colour or off), `colorByPreviousClose` (TradingView's "Color bars based on previous close"), `highLowPins` (the high and low labelled on the bars themselves) and `crosshair` (the crosshair colour). All are saved in the workspace document.

## 0.17.0

- **New package `@supersolutions/super-chart-react-native`: interactive native charts for iOS and Android.** It renders candles, indicators, drawings, agent annotations and time-stamped community events with `react-native-svg`, and shares one model with the web chart through the core. A horizontal drag pans (on the UI thread, through Gesture Handler and Reanimated), a two-finger pinch zooms around the midpoint, a long press inspects a candle, and dragging the price axis scales around the finger (double-tap restores automatic scale). Community portraits cluster by candle index so a pan does not reshuffle them, and every record stays selectable through its cluster. Peers: `react` >= 19, `react-native` >= 0.81, `react-native-svg` 15, `react-native-gesture-handler` 3.3+, `react-native-reanimated` 4.7+, `react-native-worklets` 0.13+. Device evidence so far is Android (emulator and a signed-in host); iOS has Hermes export checks only.
- **The core now carries the annotation templates and a smaller, faster shared engine.** The annotation templates moved from the web package into `@supersolutions/super-chart-core` so the native chart draws the same marks; the web exports are unchanged. Live tail updates reuse the indicator engine's checkpoints (last-bar update on 25,000 bars with seven built-ins: 1.61 ms median, was 33.46 ms), and the minified core is 349 kB (was 475 kB).
- The release is now six packages, all at 0.17.0.

## 0.16.3

- **A host can set the colours of the indicator lines and how opaque the volume bars are.** Two new render options, for `chart.render` and `setRenderOptions`: `indicatorColors` (one to three CSS colours for the lines that have none of their own, in drawing order: MA, EMA, ...; the theme's for any not given) and `barOpacity` (0.1 to 1, the opacity of the volume and histogram bars in the colour of the candle or sign). Until now both came only from the theme, so a host with its own palette had candles in its colours and a moving average in the engine's blue. Both are checked like the other render options and are not saved in a workspace document (the host sets them). Nothing changes for a host that does not pass them.

## 0.16.2

- **The Chart menu fits a narrow box when the host's font is wide.** In a 360px box with a wide uppercase monospace font on the controls (as FirstFa sets), the settings grid grew past its panel: the Price scale and Chart type fields and "Lock price to bar ratio" ran 72px beyond the right edge, were clipped, and the part outside sat under the chart's own layer (not clickable). The two columns now share the panel's width whatever their content, and a long button label wraps. Found when FirstFa moved to 0.16.1 and its 360px chart-controls test failed on it.

## 0.16.1

- **A hand-set price range no longer outlives the market or interval it was set on.** Dragging the plot up or down, the price axis or the zoom box turns the price scale to a range of the reader's own; changing the interval then kept it, so a daily range stayed over minute bars (the candles drawn as a thin line in a wide empty axis, or cut off at its edge) with nothing to say why. Changing the interval now gives the scale back to Auto, as changing the symbol already did, and clears hand-set ranges of indicator panes too. The footer's range buttons (1D, 5D, 1M …) do the same, since they ask to see that stretch of time. Panning and zooming the time axis alone still keeps a hand-set range, as before; the footer's Auto button, the floating reset button and a double-click on the axis return to automatic.

## 0.16.0

- **The chat plugin can mark an event day, draw an arrow and add a callout.** `chart_annotate` gains three kinds, drawn by new built-in annotation templates and validated by `@supersolutions/super-protocol` 0.5.0 (the plugin now depends on it):
  - `event`: a vertical line through the whole pane at one time with its `text` as a label (a rate decision, an earnings day). The anchor needs only a `time`; the price is optional and never drawn.
  - `arrow`: a line with an open head from the first priced anchor to the second, `text` optional.
  - `callout`: `text` in a label at the second priced anchor with a leader line and a dot at the first.
  The engine's annotation templates gain `priceless: true`: a template that places its figures by time alone may take anchors with no `price`; `project` then works from the last close, which the template must not draw at. Every other template, and `level`, `zone` and `marker`, still refuse an anchor without a price. No existing mark changes.

## 0.15.16

- **The chat plugin depends on `@supersolutions/super-protocol` 0.4.2** (it was 0.4.1), the version Super Chat 0.5.1 uses, so a project with the plugin and Super Chat installs one copy of the protocol. No chart, validation or rendering behaviour changes.

- **The workspace toolbar is no longer cut off in a box 564 to 644px wide.** The compact market bar needs 655px, but the phone layout started at 560px, so in a side panel or half-width column the More menu and the command-palette button ran out of the box and could not be reached. The phone layout (`LAYOUT_BREAKPOINTS.narrow`) now starts at 656px. Found by sweeping the demo's width from 1,100 to 300px and measuring whether the bar fits. The React example page is also no longer 927px wide on a phone (the grid column could not shrink; example only).

- **An indicator registered under a name like `constructor` or `toString` no longer breaks the indicator list.** `indicatorInfo` and `searchIndicators` looked the name up in a plain table, so such a name found `Object.prototype`'s member and `searchIndicators` threw while reading its label. Now only the table's own entries count, and the name reads like any other custom indicator.

## 0.15.15

- **The automatic price axis holds still while you pan or zoom.** It used to re-fit to the visible candles on every step of a pan and every turn of the wheel, so the labels and candles slid under the hand (a ten-step wheel zoom moved the axis from 95.8–136.5 to 118.5–134.8 before the wheel stopped). Now, while a pointer is down, the wheel turns or a navigation key is pressed, the range may only grow, so every candle stays in view; when the hand lets go (a moment after the last wheel turn or key) it fits to what is in view once. An idle chart also keeps its range through live ticks and window changes while the data still fills it, and only fits again when the range has become more than 15% looser than the data; data outside the range extends it at once. A hand-set range (dragging or wheeling on the price axis, or `priceScale.range`) is untouched, and the footer's Auto button or a double-click on the axis still returns to automatic. Indicator panes hold the same way. Core: `buildEngineFrame(..., hold?: ScaleHold)` takes the previous frame's `envelopes` back; `holdEnvelope` is exported.
- **Test only:** the magnet e2e test searched the last 30 bars for an isolated high and failed on some wall-clock hours of the harness's synthetic prices; it now looks at the last 120.

## 0.15.14

- **Band indicators shade the area between their bands.** Bollinger Bands, Keltner Channel, Donchian Channel and ATR Bands draw a light fill between the upper and lower line, as other charting tools do, instead of three bare lines. A figure declares it with `fillTo` (the key of another line of the same indicator; refused for itself, a missing key or a bar), the shading sits under the lines, and a gap in either line is a gap in the fill.
- **The MACD, PPO and PVO histograms read in four shades.** A bar is bright when it moved away from zero since the bar before and dim when it moved back (green above zero, red below), the way MACD is usually read, instead of one green and one red. A bar figure asks for it with `momentum: true` (refused on a line); an explicitly coloured histogram is unchanged.
- **The Ichimoku cloud is drawn.** The area between Span A and Span B is shaded green where A is above B and red where it is below, changing colour at the crossing, instead of two bare lines. A figure with `fillTo` can also give `fillColors` (above, below).
- **Awesome Oscillator and Accelerator Oscillator colour by change.** A bar is green when it rose from the bar before and red when it fell, wherever it sits against zero (they were coloured by sign, which is not how either is read). A bar figure asks for it with `byChange: true`; refused on a line or together with `momentum`.

## 0.15.13

- **Oscillators draw their reference lines.** RSI shows 30 and 70, Stochastic, StochRSI and MFI 20 and 80, CCI ±100, Williams %R −80/−20, Choppiness 38.2 and 61.8, and the momentum oscillators (MACD, PPO, ROC, TSI, CMO, AO, Force …) a zero line, dashed and quieter than any series, as other charting tools do. The lines stay inside the pane's scale even when the indicator never reaches them. A custom indicator can declare its own with `levels` (at most eight finite numbers) on its definition; the result and the pane frame carry them.
- **Classic indicators (CCI, WR, DMI, SAR, BIAS, PSY …) check their settings when given.** `addIndicator({ name: 'CCI', params: [0] })` was accepted and then threw on every redraw; the same settings are now refused at once, as the technical pack's are.
- **KAMA's fast and slow periods are checked when given.** `addIndicator({ name: 'SC_KAMA', params: [10, 30, 2] })` (a fast period longer than the slow one) was accepted and the indicator then threw on every redraw; it is refused at once now. A fuzz over all 80 indicators (empty to ordinary data, odd settings) found no other setting that is accepted and then fails.
- **Many panes no longer squeeze the candles away.** With nine or more separate-pane indicators on a 700 px chart the price pane shrank to a strip (15 px at twenty) and the lowest pane's plot to 2 px because its time-axis room came out of the same minimum. The price pane now keeps at least the 30% the layout allows it, and the lowest pane's minimum includes its axis room, so it reads like the others. Dragged pane sizes are unchanged, and far more panes than pixels still divide the height evenly.

## 0.15.12

- **Search the Indicators menu by the Chinese name it shows.** With `zh-TW` the menu listed "赫爾移動平均線" but typing 赫爾 or 考夫曼 found nothing (47 of the indicators could not be found by their own Chinese name); the search now also matches the name in the viewer's language, in the menu and the command palette. In core, `searchIndicators(names, query, alsoNamed?)` takes that second name.
- **A bad setting on a technical-pack indicator is refused when it is given.** `addIndicator({ name: 'SC_KST', params: [0] })` and `updateIndicator(id, { params: [-1] })` were accepted, and the indicator then threw on every redraw (an uncaught error each frame, the setting stuck in the list). They now throw at once, as the classic indicators already did, and the Indicators editor shows the message.
- **Render options are checked when set.** `setRenderOptions` accepted `gridLines: 'diagonal'`, `lastPrice: 5`, a colour such as `'notacolor'` (drawn in whatever colour was last used), a negative or fractional `pricePrecision` and an empty `locale`, and ignored them silently. They now throw a `RangeError`/`TypeError` naming the option, like the options that were already checked; every accepted value behaves as before.

## 0.15.11

- **CSV export column names match the legend.** A technical-pack indicator's column was headed with its registry name (`SC_CHOP 14`) while the legend says `CHOP 14`; the prefix is dropped (and an underscore becomes a space), so the file reads like the chart. Classic and built-in indicators are unchanged.
- **The spoken chart description drops the `SC_` prefix too.** A screen reader heard "SC_CHAIKIN_OSC(3,10)" in the chart summary (`chart.describe()`, the chart region's accessible description); it now says "CHAIKIN OSC(3,10)", as the legend reads.
- **Indicator names in Traditional Chinese.** With `zh-TW` (or `zh`) the Indicators menu, the on-chart list, the Objects panel and the command palette name every indicator in Chinese ("盤整指數(CHOP)", "指數移動平均線") instead of English; the catalogue key is `indicator.<registry name>`, so a host can translate or reword any of them with `registerLocale`, and a language with no entry keeps the English label. The legend short names (`CHOP 14`) and the registry names in documents are unchanged.
- **The indicator editor's controls are named like the legend.** A screen reader heard "SC_KST parameters", "SC_KST pane", "Remove SC_KST (…)" for a technical-pack indicator; they now say "KST parameters" and so on. Classic indicators ("MA parameters") read as before.

## 0.15.10

- **Six more technical-pack indicators.** `SC_PVO` (percentage volume oscillator), `SC_KST` (know sure thing), `SC_ULCER` (ulcer index), `SC_RVI` (relative vigor index), `SC_CRSI` (Connors RSI) and `SC_SQUEEZE` (squeeze momentum: momentum bars with dots on the zero line while the Bollinger bands are inside the Keltner channel), each in its own pane, searchable in the indicator list.
- **Docs.** The migration guide counts the indicator catalogue as about 80 (was about 60); the engine doc lists every new indicator.
- **Tests.** Every technical-pack indicator is run on six kinds of odd bars (none, one, a flat market, missing volume, NaN closes, huge and tiny prices) and must keep one row per bar with only null or finite numbers; the roughly 5-second hostile-input fuzz test of the derived price styles carries a 30 s limit, so a parallel full run no longer times out on it.

## 0.15.9

- **Arrow marker drawing tool.** Two points: a shaded block arrow from the first to the second, shaft and head scaled to its length, tip on the second point. Under Annotations in the rail.
- **Eight more technical-pack indicators.** `SC_CHOP` (choppiness index), `SC_COPPOCK` (Coppock curve), `SC_BOP` (balance of power), `SC_MASS` (mass index), `SC_CMO` (Chande momentum oscillator), `SC_VOLOSC` (volume oscillator), `SC_ELDER` (Elder ray, bull and bear power) and `SC_AC` (accelerator oscillator), each in its own pane, searchable in the indicator list.
- **Docs.** README, API layers and the web README now count 85 drawing tools; the engine doc lists the new indicators.

## 0.15.8

- **Trend-based fib time drawing tool.** Three points: the time from the first to the second is the unit, and vertical lines stand at 0, 0.382, 0.618, 1, 1.382, 1.618, 2 and 2.618 of it counted from the third. Under Fibonacci in the rail.
- **Fib time zone labels** (and the new tool's) sit below the chart legend instead of under its text, and a label too near the one before it drops to a second row so the numbers do not print over each other.
- **Time cycles are cheaper when narrow.** An arch uses about one segment per 4 px of width (6 to 24, was always 24): a plot full of narrow arches paints with half the work (75 mixed new-tool drawings: 88 ms to 45 ms per frame on a software canvas).
- **zh-TW object list.** A drawing with text (note, callout, label) is named with a full-width colon (`{type}：{text}`); that one string had no zh-TW entry.
- **Docs.** README, API layers and the web README now count 84 drawing tools.

## 0.15.7

- **Tool catalogue test.** Every drawing tool must have an English and a zh-TW name and its own icon, and the tool list must have no duplicates.
- **Time cycles drawing tool.** Two points set the cycle: half-ellipses stand on the first point's price, one per time distance between the points, both ways across the plot (at most 200); the second point's price sets their height and side. Under Lines in the rail.
- **Fib wedge drawing tool.** Three points: the centre, the end of the first ray (its length is the unit) and a point on the second ray. Arcs at 0.236, 0.382, 0.5, 0.618, 0.786, 1 and 1.618 of the unit sweep between the two rays, which run out to the last arc. Under Fibonacci in the rail.
- **Bars pattern drawing tool.** The loaded bars between the first two points are copied to start at the third point: spacing in time is kept and the copy is shifted so the first copied bar's close lands on the third point's price. Hollow bars, at most 300. Under Measurement in the rail.
- **Docs.** README, API layers and the web README now count 83 drawing tools.

## 0.15.6

- **Elliott wave tools.** Correction (0, A, B, C), double combo (0, W, X, Y), triple combo (0, W, X, Y, X, Z) and triangle (0, A to E with trend lines A–C–E and B–D), under Patterns in the rail.
- **Triangle pattern drawing tool.** Four points A to D joined in order; the trend lines through A–C and B–D run on to their apex and the converging area is shaded when they meet ahead of D. Under Patterns in the rail.
- **Polyline drawing tool.** An open path through every clicked point, 2 to 256 points, with no numbering (the unlabelled sibling of Any waves). Enter or a double click completes it. New `isPathDrawing()` in core names the click-by-click path tools.

## 0.15.5

- **High and low price lines.** New `highLowLines` render option and a Chart-menu button, palette command and `setHighLowLinesVisible()`: dashed lines and axis tags at the highest high and lowest low of the visible bars, as in TradingView. Off by default, saved in the document.
- **Average close price line.** New `averageLine` render option with a Chart-menu button, palette command and `setAverageLineVisible()`: a dashed line and axis tag at the mean close of the visible bars. Off by default, saved in the document.
- **CSV export includes indicators:** `workspace.exportCsv()` (and the palette and right-click entries) now add a column for every figure of each visible indicator, named like its legend row (`MA 20`, `MACD 12 26 9 DIF`), after the volume; values are empty while an indicator warms up. Headers that hold a comma or quote are quoted. New `chart.getIndicatorResults()` returns the same values.
- **Info line shows bars and angle:** the line is labelled mid-way with the bars it spans and its angle on screen (the time when the bars are not loaded); the end label keeps the price change and its percentage.

## 0.15.4

- **Fib channel:** a three-point Fibonacci drawing (`'fibonacci-channel'`): lines parallel to the first two points at the Fibonacci levels (0 to 2.618), level 1 through the third point.
- **Cypher and Three drives patterns:** two more pattern drawings in the Patterns group: *Cypher* (five points X to D, shaded like the XABCD tool) and *Three drives* (seven points, marked 0, 1, A, 2, B, 3, C).
- **Sine line:** a two-point drawing (`'sine-line'`, in the Lines group): a wave with one point at its top and the other at its bottom, repeating both ways across the plot.

## 0.15.3

- **Lock price to bar ratio:** new `priceScale.lockBarRatio` (a Scale-group button, right-click menu on the price axis, palette command, `workspace.setLockBarRatio(locked)`). While on, zooming the time axis scales the price range by the same factor around its centre, so candles keep their shape; the range stops fitting itself to the data until you press Auto. Saved with the document.
- **Cross line:** a new one-point drawing (`'cross-line'`, in the Lines group, `Alt+C` puts it where the mouse points) draws a horizontal and a vertical line through one price and time, as TradingView's tool of the same name.
- **Info line:** a new two-point drawing (`'info-line'`, in the Lines group) is a segment that reads out the price change, its percentage and the time it spans, as TradingView's Info line (bars and angle are not shown).
- **Trend angle and Cyclic lines:** two more TradingView drawings in the Lines group. *Trend angle* is a line labelled with its angle on screen; *Cyclic lines* repeats vertical lines at the time distance between its two points, both ways across the plot.
- **Head and shoulders:** a seven-point pattern drawing (`'head-and-shoulders'`, in the Patterns group) joins start, left shoulder, left trough, head, right trough, right shoulder and end, marks `(LS)`, `(H)` and `(RS)`, and runs the neckline through the two troughs.

## 0.15.2

- **Candle colours:** the Chart menu has *Rising colour* and *Falling colour* pickers, and `workspace.setCandleColors({ up, down })` takes `#rrggbb`. They drive candles, volume and the legend and are saved with the document; choosing a theme sets them again.
- **Last price on/off:** new render option `lastPrice` (`'label-line'` default, `'label'`, `'none'`), a Chart-menu switch, palette command and `workspace.setLastPriceVisible(visible)`. Off hides the price tag on the axis, the dashed line and the bar-close countdown under the tag. It is saved with the workspace document.
- **Export the loaded bars as CSV:** `workspace.exportCsv()`, the palette command and the right-click menu entry save `time` (UTC, ISO 8601), `timestamp` (ms), open, high, low, close and volume, oldest first, for the bars loaded in the chart. Indicator values are not included.

## 0.15.1

- **Zoom out further:** the web chart's default window limits are now `maxBars` 5000 and `minCandleSpacing` 0.25 (were 3000 and 1), so a 1,300px plot can show up to 5,000 bars (before, no more than about one bar per pixel, 1,300). Bars under a pixel wide draw as a dense band, as on other charts. Set `chart: { viewport: { maxBars: 3000, minCandleSpacing: 1 } }` for the 0.15.0 limits.
- **Faster dense charts:** bodies and volume bars that overlap (a zoomed-out chart) were one path of thousands of rectangles; on a canvas without GPU 5,000 bars with the default volume and moving average took about 210ms a frame, now about 35ms. Overlapping bars are painted in runs of 64 (a bar at a run's edge may be composited twice when its colour is translucent).
- **The empty future has times:** scrolled past the newest bar, the time axis keeps labelling (the next bars' times, stepped by the recent interval, or by the calendar for month and year bars) and the crosshair's time tag names the slot under the pointer. `RealtimeViewSnapshot.tailTimes` (new, optional) carries the newest bar times while the view reaches past them; `futureBarTime` is exported from core.
- **Escape** disarms the zoom box when its rail button has the keyboard focus (the key was only heard on the plot).
- **Focus returns to the plot** after the floating "latest" and "reset" buttons and the pane close button, which hide themselves, so the keyboard keeps working.

## 0.15.0

Navigation brought in line with what people coming from TradingView expect (zoom, scroll, zoom box, price axes, last price). **Defaults that change for existing hosts** are in `docs/OWNED-API-MIGRATION.md`, "Defaults that changed after 0.14":

- **Wheel over a price axis scales the price**, about the pointer, instead of zooming time. The same works on an indicator pane's own axis: drag or wheel scales that pane (`layout.paneScales`, saved with the workspace), a double-click returns it to automatic. A hand-set range stays within 1/200 to 10 times the automatic span.
- **Zoom box** (`chart.armZoomBox()`, rail button, `Alt+Z`, palette): drag a rectangle on the plot and the time range and price range become the box's; one use per arming, Escape or a bare click cancels, and Back returns the time range. `armZoomBox`, `disarmZoomBox`, `isZoomBoxArmed`, `onZoomBoxChanged` on the chart.
- **Scroll past the latest bar**: new viewport limit `overscrollBars` (default 10000 in the web chart; never less than `rightPaddingBars`). A new bar keeps the view with the latest when the latest bar was in view (`i1 >= length - 1`); scrolled back in history, the view stays where it is.
- `Ctrl`/`Cmd` + `ArrowUp`/`ArrowDown` zoom in and out. Trackpad pinch (`ctrlKey` wheel) is five times faster than before, as on other charts. The zoom range is wider (`minBars` 5, `maxBars` 3000, candle spacing 1 to 150px).
- **Floating buttons** at the bottom right of the plot: "latest" while the newest bar is off screen, "reset" once the view, a price range or an indicator range was moved. "Reset chart view" (`Alt+R`, menu, palette, `workspace.resetView()`) now also clears hand-set price ranges.
- **Last price** is the newest bar's, also when scrolled into history, and its tag stays on the axis at the nearer edge when that price is off screen.
- **Resize keeps the candle width and the right edge** (`RealtimeView.resize(ratio)`), instead of stretching the bars.
- **Mouse drags stop dead** on release (touch and pen keep their glide). Opt back in with `mouseInertia: true`. A grabbing cursor shows while panning; the plot cursor is crosshair by default (`cursor` option, `setCursorMode`: cross, dot, arrow; palette commands).
- **Per-pane buttons**: maximize/restore for any pane while there are several, and close for an indicator pane (removes that indicator).
- `getNavigationState()` reports following, latest visible, manual price ranges and pane geometry for hosts that draw their own controls. `snapshot.latestBar` carries the newest bar when the viewport does not show it.
- **Time axis** keeps quarter and half-year months ("2024 Apr Jul Oct 2025") when twelve labels do not fit.
- **Faster software rendering:** candle bodies, volume bars and columns are drawn with `fillRect` instead of one path of hundreds of rectangles (about 80ms down to under 1ms for 800 bars on a canvas without GPU); a path is kept only when bars overlap.

## 0.14.1

Found on a live chart with ten indicators: the Indicators menu gave no sign that a click had worked, so one indicator was added again and again.

- **The Indicators menu:** an indicator with the same name, settings and pane as one already on the chart is not added a second time (it would draw exactly over the first); the existing row opens and is marked instead. The chart API (`addIndicator`) still adds as many as it is told to. Each catalogue row shows how many of that indicator are on the chart, the added indicators sit under an "On the chart (n)" heading, the list keeps its scroll position and the focused row when it changes, and its first view ends on a whole row. The command palette adds the same way.
- **Several indicator panes** are no longer squeezed to strips with no scale: the shares are of the plots (the time-axis room is under the lowest pane only, not 34px in each), each further pane adds 30% to the panes' total share, and a one-pane layout is unchanged. Pane drag and `layout.paneWeights` are unchanged.
- **Price-axis ticks** follow the pane's height (about one per 70px, 3 to 8, with a 2.5 step) instead of four however tall. A tall price pane has more labels than before. Both layout changes are listed in `docs/OWNED-API-MIGRATION.md`, "Defaults that changed after 0.13".

## 0.14.0

**Defaults that change for existing hosts** (details in `docs/OWNED-API-MIGRATION.md`, "Defaults that changed after 0.13"):

- A drawing with no colour of its own takes the `drawing` theme token (blue; ink in the colour-blind themes). Pass `color` in `render` or on the drawing to keep a brand colour.
- **Fibonacci agent marks (chat plugin `chart_annotate`, kind `fibonacci`) now measure like the drawing tool:** level 0 sits at the second anchor (where the move ended) and level 1 at the first, so a retracement of a leg anchored start-then-end reads 0.382 as a 38.2% pullback from the end. Before, level 0 was at the first anchor. Agents that already send start-then-end anchors need no change; hosts that drew the opposite way should swap the anchors.
- The `compact` size class starts at 1040px instead of 780px, so the market bar is one row at every width; an `auto` interval bar that would wrap yields to the dropdown. A host that sets `ui.layout` explicitly is unaffected.
- A faint watermark (`render.watermark`, off with `null`), the full indicator catalogue registered by default, the first Lines tool and `Alt+T` draw a segment, price axis on the right and volume as an overlay band (the rest of the list is in the migration guide).

- Saving a workspace with more than 64 indicators said only "Invalid workspace indicators"; it now says the limit and how many there are.

- **No more two-row market bar**: between about 780 and 1150px wide the regular layout wrapped its last buttons (the command palette button, then Replay and Objects) onto a second row. The `compact` breakpoint moves from 780 to 1040px, and in the regular layout an `auto` interval bar that would wrap now gives way to the dropdown, so the market bar is one row at every width. Hosts that set `ui.layout` explicitly are unaffected.

- **Fixed: a workspace could not save itself**: `exportDocument()` threw "Unknown or missing render options property" because the legend title, legend fold label and watermark the workspace itself puts on the canvas were treated as unknown saved options, and a restore dropped them. They are now rebuilt for the restored market (and the fold is kept); a saved document carries only the viewer's choices: `gridLines`, `legend` and a hidden watermark (`watermark: null`). A restored document with no `watermark` key shows the watermark.

- **Replay from this bar**: right-clicking the plot offers "Replay from this bar", which starts replay at the bar under the pointer (the way TradingView's bar picker does) instead of only a count from the end. It is left out while replaying, before data is ready and in a price-driven style.

- **Appearance settings in the Chart menu**: a Grid lines choice (horizontal, vertical, both, none) and Watermark and Legend switches, as in TradingView's chart settings, with matching palette commands and `setWatermarkVisible()` / `setLegendVisible()` on the workspace. New core render option `gridLines` (default `'horizontal'`, the previous look); vertical lines sit at the time-axis ticks and are left off indicator panes. A hidden watermark stays hidden across symbol and interval changes; a watermark the host supplied is not touched.

- **Shift keeps a line straight**: holding Shift while placing or dragging the end of a segment, ray, trend line or arrow snaps it to horizontal, vertical or 45 degrees from its other end.

- `Alt+H`, `Alt+J` and `Alt+V` draw the horizontal line, horizontal ray and vertical line at the mouse position at once (selected), as other charting tools do, instead of arming the tool and waiting for a click. Off the plot they arm the tool as before.

- **Type an interval on the chart**: with the chart focused, a digit now opens the command palette with an interval command (`15`, `240`, `4h`, `1D`, `1W`; a bare number is minutes and 60 or more that divide evenly become hours) and Enter switches to it when the feed supports it. A letter still opens the symbol search. Before, a digit started a symbol search too.

- Chat plugin: `chart_annotate` told an agent that sent a date string as an anchor time only "anchors need a finite time"; it now adds that time is milliseconds since the epoch, as a number.

- **Copy and paste a drawing**: `Ctrl/Cmd+C` with a drawing selected, `Ctrl/Cmd+V` puts a copy 14 px further each time, selected (one undo step per paste). Nothing happens without a selected drawing, so the browser's own copy still works elsewhere.

- The pointer cursor says what is under it: a crosshair while a drawing tool is armed or a shape is being placed, a hand over a drawing, a grab over one of its points (and while one is dragged). The axes keep their resize cursors.

- **Fold the legend**: with many indicators the legend can fold its indicator rows into one line ("6 indicators"): a third button beside an indicator's row, a palette command, `workspace.setLegendCollapsed(collapsed)` / `isLegendCollapsed()`, or `render.legendCollapsed` (core; `legendCollapsedLabel` sets the words, `{count}` for the number).

- Compare lines use colours that read on the light theme too (the yellow and light green were under 2:1 on white; all six are now at least 3:1 on both surfaces), and a new line takes the first colour not already in use after one was removed.

- **Changed:** an agent `fibonacci` mark now measures from the second anchor (level 0) back to the first (level 1), the way the Fibonacci tool and other charting tools do. It used to put 0 at the first anchor, so an agent that anchored on a leg's start and end got every pullback level mirrored (0.382 read as 61.8%). Anchor the first point on where the move began and the second where it ended; the tool description says so.

- Compare: a feed that serves fewer bars per request than the chart shows is asked further back until the shown range is covered (the line used to stop short), and starting replay no longer refetches the other market (its line disappeared while replaying). The chart's own times still cut the line at the replayed bar, so nothing from the future shows.

- Drawings: **Clone** and **Hide** are in the drawing's right-click menu, and a clone is now placed 14 px to the side (it used to land exactly on the original, so cloning looked like nothing happened). Web: `chart.offsetAnchors(anchors, dx?, dy?)`.

- Chat plugin: `chart_state` lists `notShown` marks (outside the view, with the reason) too, not only `chart_annotate`.

- A `plan` whose entry and target share one time now says so ("entry and target need different times") instead of blaming the stop; the chat plugin warns `plan_no_width` and the tool description says the plan spans from the entry time to the target time.

- Agent marks read cleaner: the labels of fibonacci levels and other template marks stay clear of the legend and of each other (moved sideways, level with their price), and two marks at one price share one axis tag instead of a stack of identical ones.

- Chat plugin: new `draft` tool `chart_compare` (`add`, `remove`, `list`) overlays another market on a chart that has a feed.

- **Copy chart image** (right-click menu and palette): the same picture as the camera button, put on the clipboard as a PNG. A browser without image clipboard access says so.

- **Compare with another symbol**: `workspace.addCompare(symbol)`, `removeCompare(id)`, `listCompares()` and a palette command lay another market over the chart, rebased to start at the chart's price (relative performance on one scale). It is a line indicator, so it can be hidden or removed like one. Fetched from the datafeed for the loaded range; refreshed on market change, on older bars and every 30 seconds (not streamed). Core: `rebaseCompare`.

- Chat plugin: new read tool `chart_swings` returns the latest swing highs and lows (time and price of real bars, alternating) and the last leg, so trend lines, fibonacci retracements and plans are anchored on real turning points. Core: `swingPivots(bars, { strength, lookback })`, exported next to `supportResistance`.

- Chat plugin: `chart_annotate` warns `near_duplicate` when two `level` marks of one call sit within 0.1% of each other.

- Right-clicking the time axis opens a time menu (go to date, reset, latest) instead of the price commands. The palette lists **Hide drawings**.

- **Go to date** (`Alt+G`, or the palette command): opens the palette on the latest bar's date, selected; type `2026-03-01` or `2026-03-01 14:30` (axis time zone) and Enter to move the view to the nearest loaded bar. A date outside the loaded bars says so. Running any palette command now returns focus to the chart first, so shortcuts keep working afterwards.

- The command palette leads with a **Recent** group (the last five commands run) when the query is empty. The demo workspace takes `?locale=zh-TW`.

- **Hide drawings** (eye button in the rail, and a palette command): hides every drawing at once without changing the document, undo history or export. Arming a drawing tool shows them again. Core: `DrawingStore.setViewHidden()` and `viewHidden` on the snapshot. On windows shorter than 860 px the rail's buttons shrink (34 px, then 30 px) so every tool stays in reach.

- Six more indicators in the technical pack: `SC_PPO`, `SC_CHAIKIN_OSC`, `SC_DPO`, `SC_LINREG` (regression channel), `SC_FISHER`, `SC_STDEV`; kernels in `taExtra.ts`, built on `ta.ts`. The catalogue is now 66 names. They exist in the TypeScript engine only (the Go and Python servers keep their 33 kernels).

- Hovering an indicator's row in the legend shows **settings** (opens the Indicators menu) and **remove** beside it. Core: price-pane legend entries now carry the indicator `id`. The replay bar uses icon buttons (previous, next, play or pause) and a clearer Exit.

- Quick measure: hold **Shift** and drag on the plot to measure between two bars: price change, percentage, bars and time, in a tinted box with a label. It stays (glued to its bars when the view moves) until the next ordinary press or Escape. Nothing is drawn into the document.

- Chat plugin: `chart_annotate` warns (`invalid_plan`, `flat_range`) about marks that draw as a note or with no height. A level chip that would sit under the legend moves to the right end of its line.

- New colour token `drawing` (TradingView-style blue, `#2962ff` on light and `#4d86ff` on dark; the colour-blind themes keep ink, since blue is their up colour). A drawing with no colour of its own takes it, replacing the ink colour used before. A drawing's own style, the chart's `color` option and a registered theme's token still win. Held at 3:1 on the surface by a test.

- The first tool of the Lines group, and `Alt+T`, now draw a **trend line** (a segment between two points), as in other charting tools. The line that runs on past both points is labelled **Extended line**; both still exist and keep their types (`segment`, `trend-line`).
- `?` opens the command palette, which lists every command with its shortcut.

- `supportResistance(bars, options)` (core): swing pivots clustered into support and resistance levels, ranked by distance from the last close. Pure, OHLC only. It backs the new `SC_SR` indicator (three lines each side, family "levels") and the chat plugin's `chart_levels` read tool, so an agent draws at prices where price turned.
- Indicator rows in the workspace read `Moving Average (20)` rather than `Moving Average 20`.

- `render.watermark` (`{ title, subtitle? }` or `null`): a faint background ticker like TradingView's. The workspace sets it to the symbol and "name, interval" by default; pass `render: { watermark: null }` to switch it off. Indicator panes do not paint it.

Changed (default behaviour; every item has a setting to get the old look back)

* **The price axis is on the right** (`layout.axisSide`, `'left'` restores it) and the time axis keeps its row.
* **Volume is a bottom band of the price pane** (indicator pane `'overlay'`, `layout.overlayRatio` 0.05–0.5, default
  0.2) with its own scale, not a separate pane. `{ pane: 'separate' }` on the VOL indicator restores the pane.
* **A legend sits over the plot at all times**: symbol and interval, open, high, low, close and the change for the latest
  bar (or the bar under the pointer), then one row per price-pane indicator in the colour of its line. It reads real
  prices in log and percentage scales. `render.legend: false` removes it; `render.legendTitle` names the chart.
* **Candles are solid** (hollow styles stay available as chart types).
* **Replay moved to the market bar**; the footer holds the quick ranges, a live clock, the time-zone menu and the
  `%` / `log` / `auto` scale switches.
* The bar-close countdown is a second tag under the last-price tag (`chart.setLastPriceCaption(text)`).

Added

* **Quick ranges** (1D, 5D, 1M, 3M, 6M, YTD, 1Y, 5Y, All): `workspace.showRange(range)`, `WORKSPACE_RANGES`,
  `isWorkspaceRange`, palette commands `view.range.*`. Month and year ranges are calendar ranges; older pages are
  requested until the range is covered.
* **Chart-type menu** with a picture of each type, **searchable indicator list**, `Copy price` and `Draw a horizontal line
  at <price>` in the plot's context menu, a context menu for the price axis (automatic range, scale mode, invert).
* **Dragging the plot up or down moves the price range** (the range turns manual; the Auto switch or a double click on the
  axis brings it back).
* **The workspace registers the indicator packs by default** (about 50 indicators; `indicators: { catalog: false }` for the
  built-ins only), grouped by family and searchable by name, long name, keyword or Chinese name. Core exports
  `INDICATOR_INFO`, `indicatorInfo`, `indicatorLabel`, `indicatorShortName`, `searchIndicators`. The chat plugin no longer
  registers the packs itself, and legend rows and pane titles use the short name (`ATR 14`, not `SC_ATR`).
* **Alt hotkeys** like other charting tools: Alt+T trend line, Alt+H horizontal line, Alt+J horizontal ray, Alt+V vertical
  line, Alt+F Fibonacci, Alt+I pitchfork, Alt+Shift+R rectangle, Alt+R reset the view, Alt+S save a PNG (by physical key, shown
  in the palette).
* **Each indicator pane has a legend** with its short title and the value of every line at the latest bar or under the pointer.
* **Agent marks**: times written as Unix seconds are corrected to milliseconds (and the agent is told), `chart_annotate`
  returns `notShown` with a reason for any mark outside the view, `chart_state` returns the reach of the data (`data`: first and
  last bar, recent price range, last close), and labels that would overlap move sideways so each stays level with its price.
* `chart.zoneAt(clientX, clientY)` names the part of the chart under a point (`plot`, `price-axis`, `time-axis`).

## 0.13.1

Changed

* **`@supersolutions/super-chart-chat-plugin` depends on `@supersolutions/super-protocol` 0.4.1** (it was 0.3.0), the version Super Chat 0.5.0 uses. A project with the chat plugin and Super Chat no longer installs two copies of the protocol. No chart behaviour changes; the five packages move to 0.13.1 together.

## 0.13.0

Added

* **Round-time time axis.** Ticks fall on round times (years, months, days, 12h down to 1s) chosen for the width, in the
  viewer's zone (intraday) or the symbol's zone (day and longer), with month and day names in the chart's locale.
  `timeAxisTicks` is exported from core and runs without a DOM. The axis labels you see will differ from 0.12.
* **`theme: 'auto'`** follows `prefers-color-scheme` live and removes its listener on dispose.
* **Time-zone menu** in the scale bar (common zones, every IANA zone the runtime knows, this device), replacing the
  Auto/UTC toggle. `checkTimeZone`, `timeZoneChoices`, `localTimeZone` and `COMMON_TIME_ZONES` are exported from core.
* **Narrow chrome.** A one-row market bar with icon menus at phone widths, a slimmer footer, and an interval bar that
  falls back to the dropdown when it would clip.
* **Ten indicators** with SuperScript builtins, Go and Python ports and regenerated conformance cases (443): Aroon,
  Chaikin Money Flow, Accumulation/Distribution, Force Index, Vortex, True Strength Index, Ultimate Oscillator, ZigZag
  (repaints, and says so), Pivot Points (classic and Fibonacci, by day, week, month, quarter or year) and Chandelier Exit.
* **`Datafeed.getMarks` (optional).** Earnings, dividends, splits and headlines drawn as one marker per bar through the
  annotation layer, with a tooltip, an Objects list, a viewer switch, stable rejection codes (`validateMarks`,
  `placeMarks`, `marksWindow`, `getMarksState()`), a `/v1/marks` route in `docs/DATAFEED-HTTP.md` and the reference server.
* **`SymbolInfo.session` (optional).** A weekly schedule in an IANA zone with holidays and per-date exceptions:
  pre-market and after-hours shading, a line at each new local date, a countdown that ends at the real session close,
  and "pre-market" / "after hours" in the keyboard readout. `compileSession`, `sessionKindAt`, `sessionChangeAfter`,
  `sessionBarClose` and `sessionLayout` are exported from core; faults come back with stable codes
  (`getSessionState()`).

Changed

* `BarReadoutText` gains `session` (`'pre' | 'post' | ''`), and the `a11y.bar` locale string ends with `{session}`. A host
  that replaced `descriptions.bar` receives the extra field and may ignore it.
* The shared example feed gains a `SESSION` market and `getMarks`.

Known limits are stated on the page of each feature: `docs/WORKSPACE-UI.md` (event marks, trading sessions, time axis,
time zones), `docs/DATAFEED-HTTP.md` and `docs/INDICATORS-SERVER.md`.
