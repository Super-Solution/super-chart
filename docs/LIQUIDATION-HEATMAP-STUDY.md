# Liquidation and order-book heatmaps: a feature study and plan

Status: study plus a small first step. The first step is in this change (section 5); the rest is a plan, not code.
Written 2026-12-08. Nothing here is released, deployed or priced.

Super Chart already draws an order-book heatmap and a liquidation map from data the host passes in
([OWNED-ENGINE.md](OWNED-ENGINE.md), `createDepthHeatmapLayer`, `createLiquidationMapLayer`). The question was what
else a Coinglass-style liquidation heatmap and order-book (liquidity) heatmap need, which of that belongs in this
library, what it means for FirstFa's crypto derivatives page, and where the data would come from.

## 1. How this was studied, and its limits

- Coinglass's own web pages were used the way a visitor uses them: roughly 50 rounds of choosing coins, ranges, models,
  lenses, colours, layouts, intervals and venues, hovering, measuring, zooming and opening each settings panel.
- **Two passes.** The first pass was signed out (Legend in its "not logged in" mode, one indicator per chart). A
  second, shorter pass was made later in a signed-in browser on the free account; the findings are in section 2 under
  "Signed-in findings". The account's own settings were not touched and nothing was bought. What is **still not seen**
  is whatever sits behind the Prime plan (see the list below), because it is not on the free account.
- Only features and design are recorded. No paid data, no screenshots and no wording of Coinglass pages are copied
  into the repository, and no Coinglass endpoint was called by anything but the page itself. Coinglass's data
  endpoint is private and its payload is encrypted; **nothing in this plan reads it**.
- Free for visitors: liquidation heatmap for 12 and 24 hours (48 hours was not tried), order-book heatmap about 3.5 hours of history at one
  minute, Liquidation Levels, Max Pain, Large Orders and CVD. Gated behind sign-in: heatmap ranges of 3 days or more,
  the liquidation map page, the 24-hour liquidated total, multi-chart layouts, and more than one Legend indicator.

## 2. What the pages do (feature inventory)

### Liquidation heatmap

| Area | What it has |
| --- | --- |
| Estimate | Three models (the same market, three ways of estimating where positions would be liquidated). Pair (one contract) or Coin (all venues merged). Contracts of Binance, Bybit, OKX, Bitget, Hyperliquid and others, USDT and coin margined. |
| Time and price | Range from 12 hours to 2 years; column length follows the range ("5 min per column"); price step shown. Wheel zooms the price axis, drag pans. |
| Lens | Heat (smooth), Bands (coarser), Blocks (one block per cell), Walls (a bar from where a level formed to now, labelled `price · amount`), Levels (thin lines). One data set, five looks. |
| Colour | Eight or more named ramps. **Intensity is a window, not a gain**: two thumbs on a bar, each showing a percentile and the real amount (`>= 15% · 91K - <= 100% · 1.1M`). Optional colouring by side (long or short) instead of by ramp. |
| Overlays | Candles, line or none; key levels (the largest short above and the largest long below, flagged on the left and tagged on the price axis); a liquidation-map profile on the right edge. |
| Inspection | Crosshair tooltip: time, close, "N min before the latest", price step, a 3 x 3 grid of the cells around the cursor with the row prices, long and short amounts, distance from price, and "swept from the close to here" (the running total between the close and the hovered level). The paid terminal calls this a magnifier and offers 5 x 7 cells. |
| Measure | Drag a box: price range, change in dollars and percent, liquidation amount inside, share of the period, largest cluster, average per level; count the box's right edge or the whole box. Keyboard: Esc clears, S returns to pan. |
| Side panel | Top four levels above and below with amount and distance; total open levels, long and short split, largest level, price step and column period. |
| Chrome | Pan or Measure toggle, refresh with "updated" time, screenshot, layouts of 1, 2 or 4 charts (gated), URL parameters for model and mode, an explainer written beside the chart. |

### Signed-in findings (free account)

- **Ranges.** 3 days, 1 week, 1 month, 3 months, 6 months and 1 year all load for the free signed-in account; **2 years
  is Prime only** ("this range is for Prime members"). So the signed-out gate at 3 days is a sign-in gate, and the
  paid gate is at the longest range. The side panel lists more key levels as the range grows (four at 24 hours, up to
  ten at 1 year), and the "liquidated in 24h" total appears with its long and short split.
- **Layouts.** Two side by side, two stacked and the four-panel grid stay tagged Prime for the signed-in free account.
- **Liquidation map page** (the "price against cumulative amount" chart): one chart per venue contract with a time
  window of 1, 7, 30, 90, 180 days or 1 year; x is price, bars are stacked by leverage tier (10x, 25x, 50x, 100x),
  two cumulative curves (short rising to the right of the price, long rising to the left) on a second axis, a dashed
  line at the current price, a zoom slider under the plot, and a second chart that merges venues for one coin.
- **Hyperliquid liquidation map is built from real positions, not from a model.** The page says it shows the liquidation
  levels of whales holding positions over one million dollars, taken from on-chain data. It is a coin picker plus the
  same two-curve chart. This is the one liquidation view in the set that is a measurement and not an estimate.
- **Legend, signed in.** The indicator list is larger (127 entries; the signed-out landing page said 101) and the
  heatmaps are listed as three: Liquidation Heatmap, Hyperliquid Liquidation Map, Liquidity Heatmap. **More than one
  heatmap can sit on one chart**: a liquidation heatmap (purple bands) and a liquidity heatmap (bright order-book
  lines) were stacked under the candles, with a profile pane of the current book at the right edge. Workspaces are
  saved per account.
- **Heatmap settings, extra detail.** The sensitivity block shows data minimum and data maximum as real amounts
  next to typed threshold and ceiling values, with High, Medium and Low presets, and a **"screen range only"** switch:
  with it on, the data maximum is the largest value inside the visible window and follows panning and zooming. That is
  an adaptive normalisation; Super Chart's `ceiling` option is the fixed form of the same idea. The panel text says
  levels under the threshold are hidden and levels at the ceiling get the brightest colour, which is the window
  behaviour this study recommends. Display options are Values, Cell values and Magnifier, with magnifier sizes
  Small, Medium, Large and Extra large. The 5 x 7 cell size of the magnifier was not opened.

### Order-book (liquidity) heatmap

Live over a socket, with a connection chip. Six figure cards (last price with bid and ask, bid depth 1% below, ask depth
1% above, imbalance, largest bid wall, largest ask wall, each wall with its age). Controls: colouring by heat or by
bid/ask, unit coins or value, a colour range slider, price grid, depth band (1% or 5%), interval 1m to 1D, sub panes
(taker volume up and down; bid-minus-ask imbalance as a share of both; panes are resizable), layers (candles built from
live trades, trade bubbles sized by volume and coloured by the dominant side, wall labels, the current book drawn at
the right edge). A right panel switches between the latest book with cumulative depth bars, the wall list (threshold,
side, size, distance, how long it has stood) and **wall events**: placed, pulled, filled, with a sentence that says
what the numbers mean ("far more pulled than filled: the large orders mostly do not trade"). Colours (heat ramp, bid
and ask pair, candle presets including a colour-blind one) are saved in the browser.

### Neighbours worth knowing

- **Liquidation Levels**: lines that start where a level was created and run to where price took it out, a bubble at
  the start sized by strength, colour by side or by leverage tier (high, mid, low), a strength window with a histogram,
  magnet-zone cards and a cumulative delta figure.
- **Max Pain**: one bubble per coin on a "distance from price against volatility" plane, with a market-wide pull figure.
- **Large Orders**: walls from up to 14 venues over a size threshold, signals, cancelled walls shown, a wall analysis tool.
- **CVD**: futures against spot, divergence markers, anchors, normalised or absolute, volume and ratio panes.
- **Legend terminal**: the heatmaps are **indicators on the main chart** (drawn under the candles, sharing the price axis),
  with model, interval, lens, palette, opacity, a sensitivity histogram with threshold and ceiling (typed or dragged),
  heatmap-or-map-or-both, key levels, a price range of 1, 3, 5 percent or all, a magnifier, and saved templates.
  Alongside: 14 chart types, 80+ drawing tools, bar replay, 16-chart layouts with sync switches.

## 3. What is worth copying, and what is not

Worth copying (each is a plan item in section 5):

1. **The intensity window with real amounts.** Colour by percentile alone drifts as you pan; a fixed floor and ceiling
   in the data's own unit makes two moments comparable and keeps small noise out. Showing the data's histogram under the
   control makes the right setting obvious.
2. **One matrix, several lenses.** Heat, bands, blocks, walls and levels are views of the same time-by-price matrix.
3. **The heatmap is a layer of the price chart, not a separate chart**, so the price axis, crosshair, zoom and drawings
   are shared. Super Chart's layers already work this way.
4. **A tooltip that shows the neighbouring cells and the running total to the cursor** ("swept from the close to here").
5. **Measure a box and get the number**, rather than leaving the reader to estimate from colour.
6. **Say what an estimate is.** Coinglass writes "an estimate, not resting orders" beside the chart; the order-book
   page states how rarely large orders trade. This matches FirstFa's rule that a figure is either a venue's or marked.
7. **Cheap accessibility wins**: a colour-blind candle preset, colour never the only carrier (labels on walls).

Not worth copying here: private data access, the proprietary models themselves, multi-chart layouts (the workspace
already has them), 100 indicators.

## 4. What Super Chart already has

`projectDepthHeatmap` / `createDepthHeatmapLayer`: ascending snapshots of `[price, size]` levels, rows that follow the
price scale (log-safe), columns per bar, carry-forward with an age limit, clipping by percentile, three intensity
shapes, `invalid-data` instead of drawing bad input, one drawImage per frame. `projectLiquidationMap` /
`createLiquidationMapLayer`: long and short bars at the right edge, plain or cumulative from the last close.
Both take host data only; nothing is fetched or invented.

Gaps against section 2: one fixed colour ramp; no explicit intensity window; no read-out of a cell (a tooltip would
have to rebuild the grid itself); no key levels or walls; no long/short split inside the heatmap; no lenses beyond
blocks; no measure box on the heatmap; no wall events.

## 5. Plan, in order

**P0 (this change)**: additive, nothing existing changes unless an option is passed.

- `DepthHeatmapOptions.floor` and `.ceiling`: the explicit intensity window, in the snapshots' unit. `ceiling` replaces
  the percentile clip when given; cells under `floor` are not drawn. Validated (`floor >= 0`, `ceiling > floor`).
- `DepthHeatmapFrame` now also carries `sizes` (every cell in the data's unit), `columnTimes`, `rowLow`, `rowHigh`, so a
  host can build its own tooltip from exactly what is drawn.
- `inspectDepthHeatmap(frame, x, y, radius)`: the cell under a plot position with its time span and price band, and the
  `(2r+1) x (2r+1)` neighbourhood with its total. Pure, no DOM.
- `findDepthWalls(frame, { reference, count, minSize })`: the largest cells of the newest filled column above and below
  a reference price, with distance from it. These are the "key levels".
- Render options `palette` (`viridis` default, `magma`, `ice`, `lava`, or your own 2 to 16 RGB stops) and `smooth`
  (blend cells; the default stays blocks).
- The workbench demo reads `?palette=`, `?smooth=1`, `?floor=`, `?ceiling=` for the order-book layer.
- No test was added: the repository's rule is to ask the owner first. The existing depth overlay tests (10) pass, the
  workspace type check shows no new error, lint has no errors, and the new functions were checked with a throwaway
  script (floor and ceiling arithmetic, the cell under a known wall, its neighbours, wall order) that is not committed.
  **Question for the owner: may tests for `inspectDepthHeatmap`, `findDepthWalls` and the intensity window be added?**

**P1 (library, small to medium, still host data only)**

- Signed levels: accept `[price, size, side?]` (or two sizes) so one heatmap can be coloured by long or short, with
  `colorBySide` and the key levels split by side. Needed for a true liquidation heatmap.
- Lenses `walls` and `levels` (a bar or line from the time a level appeared to the time it was crossed or the present).
  Needs "level lifetime" in the input, which a host can compute (see P2).
- A histogram of the visible cell sizes for building a window control; a measure box for the heatmap, reusing the
  existing measure tool's box and the figures above.
- Wall events as marks on the existing mark layer (placed, pulled, filled).

**P2 (data, outside this library; needs the owner's decisions, see section 7)**

- A liquidation estimator and an order-book recorder (section 7). The library never computes or stores these.

**P3 (FirstFa surface, after the page redesign settles)**

- A "Liquidations" and a "Liquidity" tab on a coin's chart, built from P0/P1 layers. See section 6.

Packaging rules observed: the changes are in `super-chart-core` (model, no DOM) and `super-chart-web` (canvas), zero new
runtime dependencies, no app-specific wrapper or host names, licence GPL-3.0-or-later, no change to the packages' public
entries other than additive exports.

## 6. FirstFa

The crypto derivatives page (`/?tab=crypto&s=derivatives`, design in `docs/design/crypto-derivatives.md`) is a
market-wide read: funding and open interest per coin, the funding map, long accounts against short, and forced
liquidations that were **realised** (OKX only). A heatmap is a different thing: an **estimate of where positions would
be liquidated**, per coin, over time. It fits better as a view of one coin's chart than as a section of the market page.

- Where: a coin's asset page chart, as a toggle that adds the layer under the candles; the market page keeps its
  summary and links to it. This avoids touching the board that another thread is redesigning. **This change touches no
  FirstFa file.** The overlap to watch when P3 starts: `components/derivatives/*`, `lib/derivatives/*` and the design
  document above.
- Rules the page already keeps and a heatmap must too: a figure that is not there is a dash; nothing is estimated
  silently (the page marks derived open interest with a ring and a "≈"), so every heatmap carries "estimate" in its
  label and its model's name; colour is never alone (wall labels, a legend with amounts); no order, no advice words in
  the Chinese page (the heatmap must not say "target", "magnet" or "will be hunted"; it says "estimated liquidations at
  this price").
- Super Chart integration: FirstFa already imports the library; the layers go in through `chart.addLayer`, the data
  through a thin loader of FirstFa's own. No library change is specific to FirstFa.

## 7. Data: what Data Bank has, what is missing

What exists today (read from `aggre-databank` main, 2026-12-08):

| Data | In Data Bank | Notes |
| --- | --- | --- |
| Candles 1m, 1h, 1d | yes | OKX (151 instruments including perpetuals), Hyperliquid, Bitget |
| Funding rates | yes | settled payments |
| Open interest snapshots | yes | base units and USD where the venue states it; **history starts when collection started** |
| Long/short account ratio | yes | OKX BTC, ETH, SOL (5m, 1h, 1d); Bybit BTCUSDT, ETHUSDT, SOLUSDT |
| Forced-liquidation fills | partly | **OKX only**, 5 swaps, up to 300 fills per pass; internal keys only (decision D-124) |
| Options chain and stats | yes | |
| Order-book depth or snapshots | **no** | no collector |
| Binance or Bybit liquidations | **no** | Bybit has no REST for them, Binance is not read |
| OI by price, leverage mix | **no** | no venue publishes it |

What each feature needs, and the gap:

| Feature | Needs | Gap | Free route |
| --- | --- | --- | --- |
| Liquidation heatmap (estimate) | candles, open-interest changes, a model of leverage, side split | A model. No venue publishes positions by price, so every vendor's heatmap is an estimate | Build our own, state it plainly: each rise in OI at a price is spread over a ladder of leverage values (liquidation price from entry and leverage), split long and short by the account ratio, a level removed when price crosses it. Inputs exist (candles, OI, ratio) for OKX, Hyperliquid, Bitget; Binance and Bybit candles and OI are missing |
| Check of that estimate | realised liquidations | only OKX | **Calibrate and publish a hit rate against OKX's realised fills**: where the estimate puts money, how much was in fact liquidated. This is also what makes the figure honest enough to show |
| Order-book heatmap | periodic depth snapshots, several venues | no collector, no table | Public order-book sockets (OKX, Binance, Bybit, Bitget, Hyperliquid) need no key. A collector keeps the book near the price every minute and writes a compact row per snapshot. Estimated (not measured) size: about 1,000 levels x 8 bytes x 1,440 snapshots = 11 MB a day per venue and coin raw, about 1 MB a day compressed; 20 coins on 3 venues is about 25 GB a year |
| Large-order walls and events | the same books, compared snapshot to snapshot | built from the recorder | derived |
| Taker volume, trade bubbles | trade prints | no collector | the same public sockets |
| Volume and imbalance panes | trades and books | from the above | derived |

Honest cautions:

- **Terms of use.** Data Bank's own record says nobody has recorded OKX's or Bybit's terms as read (D-124), and the
  positioning data is for internal keys. Showing derived heatmaps on a public FirstFa page is a separate decision for the
  owner; this plan makes none. Nothing in it uses a paid vendor, and nothing reads Coinglass's data.
- **A heatmap is not a measurement** and must not be sold as one. The order-book version is closer to real (resting
  orders can be pulled, and most are), the liquidation version is a model.
- Binance, the largest venue, is not read at all; without it a "coin" total is not the market.
- A recorder is a long-running process that stays connected; Data Bank's workers are short CronJobs, so this is a new
  kind of workload and needs its own decision.

Suggested order if the owner wants it: P0 and P1 in the library (days), then an OKX-only estimate with the OKX
calibration, shown on one coin internally; the recorder only after that, starting with BTC and ETH on two venues.

## 8. Still to do

- Not seen because it needs the Prime plan: the 2-year range and the multi-chart layouts. Not opened on the free
  account: the 5 x 7 magnifier size and Models 2 and 3 over long ranges.
- Consider a "screen range only" mode for the intensity window in `createDepthHeatmapLayer` (adaptive peak taken from
  the visible columns and rows). It is small, additive, and needs the owner's answer on tests like the rest of P1.
- A Hyperliquid-style view (real positions) is the one liquidation view Data Bank could build without estimating,
  if it ever records Hyperliquid account positions; this is not in Data Bank today.
- Decide the tests question in section 5.
- Decide whether P1's signed levels go in before or after FirstFa's page settles.
