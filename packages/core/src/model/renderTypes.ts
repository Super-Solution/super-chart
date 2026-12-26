import type { Timespan } from '../feed'
import type { TradingSession } from './tradingSession'

/**
 * The canvas colour sets. The two `-colorblind` sets keep the light or dark surface and replace the
 * green/red candles with the Okabe-Ito blue/orange pair, which stays distinguishable in the common
 * forms of colour-vision deficiency (and the indicator lines move off blue/orange too). The two
 * `-red-up` sets draw a rise in red and a fall in green, the convention of the Taiwan, China and Japan markets.
 */
export type EngineRenderTheme = 'light' | 'dark' | 'light-colorblind' | 'dark-colorblind' | 'light-red-up' | 'dark-red-up'
export const ENGINE_RENDER_THEMES: readonly EngineRenderTheme[] = Object.freeze(['light', 'dark', 'light-colorblind', 'dark-colorblind', 'light-red-up', 'dark-red-up'] as const)

/** A rising and a falling colour, as CSS colours; one left out takes the chart's `up` or `down`. */
export interface CandlePartColors { readonly up?: string, readonly down?: string }

/** Web renderer settings. Geometry, data ownership and native drawing stay in their own layers. */
export const ENGINE_CHART_TYPES = [
  'candles', 'hollow-candles', 'outline-candles', 'hollow-down-candles',
  'ohlc', 'volume-bars', 'columns', 'high-low',
  'line', 'line-markers', 'step-line', 'area', 'hlc-area', 'baseline',
  /** Columns of X and O for the point and figure price mode; needs `pointFigureBox`, otherwise it paints candles. */
  'point-figure'
] as const
export type EngineChartType = typeof ENGINE_CHART_TYPES[number]

export interface EngineRenderOptions {
  chartType?: EngineChartType
  /** Explicit dense-candle paint aggregation; raw prices and inspection stay unchanged. */
  candleDensity?: 'raw' | 'pixel-envelope'
  /** Point and figure only: the price height of one box, so a column's boxes can be counted. Set by the price mode. */
  pointFigureBox?: number
  /** Baseline chart reference price; defaults to the first visible close. */
  baseline?: number
  /** Selects the Super Chart light or dark palette; the single colours below override it. Default dark. */
  theme?: EngineRenderTheme
  background?: string
  grid?: string
  /** Which grid lines the price pane draws: price levels only (default), time ticks only, both, or none. */
  gridLines?: 'horizontal' | 'vertical' | 'both' | 'none'
  /** The newest bar's price on the price axis: its tag and a dashed line across the plot (default), the tag alone, or neither (the countdown under the tag goes with it). */
  lastPrice?: 'label-line' | 'label' | 'none'
  /** Dashed lines and axis tags at the highest high and the lowest low of the visible bars (TradingView's high and low price lines). Default off. */
  highLowLines?: boolean
  /** A dashed line and axis tag at the average close of the visible bars (TradingView's average close price line). Default off. */
  averageLine?: boolean
  /** The highest high and lowest low of the visible bars as a small label sitting on the bar itself, with a dot at the extreme (Coinglass Legend's style). Default off. */
  highLowPins?: boolean
  /**
   * Each part of a candle on its own: the body, the border around it and the wick, with a colour for rising and one for
   * falling, or `false` to leave the part out (TradingView's Body, Borders and Wick). A part left unset takes `up` and `down`.
   * Candle chart types and bars only; the hollow types keep their own look.
   */
  candleParts?: { readonly body?: CandlePartColors | false, readonly border?: CandlePartColors | false, readonly wick?: CandlePartColors | false }
  /** Colour a candle by its close against the previous close instead of against its own open (TradingView's "Color bars based on previous close"). Default off. */
  colorByPreviousClose?: boolean
  /** The crosshair lines. Default: the theme's. */
  crosshair?: string
  text?: string
  up?: string
  down?: string
  line?: string
  /**
   * Colours for the indicator lines that have none of their own, in the order they are drawn (MA, EMA, ...): one to three
   * CSS colours, the theme's for any not given. A fourth and later line stays muted and dashed. Default: the theme's.
   */
  indicatorColors?: readonly string[]
  /**
   * How opaque the volume and histogram bars are, from 0.1 to 1, in the colour of the candle (or of the sign). Default: the
   * theme's, a little over a third, which on a white card is faint.
   */
  barOpacity?: number
  font?: string
  pricePrecision?: number
  /** Viewer/display IANA timezone, used for intraday bars. Default UTC. */
  timeZone?: string
  /** BCP 47 tag for the month and day names on the time axis (`zh-TW`, `de`). Default `en`. The workspace passes its own locale. */
  locale?: string
  /** Actual feed period; day-and-larger labels represent market sessions. */
  timespan?: Timespan
  /** SymbolInfo.timezone for daily/weekly/monthly/yearly session dates; default UTC. */
  symbolTimezone?: string
  /**
   * A checked trading schedule (`compileSession`): bars in pre-market and after-hours get a wash behind them and each
   * new local date a faint line, on intraday periods only. The workspace sets it from `SymbolInfo.session`.
   */
  session?: TradingSession | null
  /** The always-on legend at the top left of the price pane: title, open/high/low/close, change, indicator values. Default true. */
  legend?: boolean
  /** The legend's first words, usually "name · interval · exchange". The workspace sets it from the symbol; empty shows none. */
  legendTitle?: string
  /** Add the bar's amplitude, high minus low as a share of the previous close (of the low when there is none), after the change. Skipped in the compact one-price legend. @default false */
  legendAmplitude?: boolean
  /** Fold the legend's indicator rows into one line ("3 indicators"), keeping the quote row. Default false. */
  legendCollapsed?: boolean
  /** The folded line's words; `{count}` stands for the number of indicators. Default "{count} indicators". */
  legendCollapsedLabel?: string
  /** A large faint name behind the candles, with an optional smaller line under it; `null` or absent draws none. */
  watermark?: { readonly title: string, readonly subtitle?: string } | null
  /** Internal pane composition can omit repeated time labels. */
  showTimeAxis?: boolean
  formatPrice?: (price: number, precision: number) => string
  /**
   * Makes the crosshair follow the pointer on both axes instead of snapping to the bar under it. `cursorY` is the
   * pointer's height in this pane's own pixels and `cursorPrice` the value there; `null` (or a height outside the plot)
   * means the pointer is in another pane, so only the vertical line is drawn. Left unset, the crosshair keeps the older
   * behaviour and sits on the bar's close.
   */
  cursorY?: number | null
  cursorPrice?: number | null
}
