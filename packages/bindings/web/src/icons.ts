/** Small stroke icons for the compact and narrow chrome. Inline SVG, `currentColor`, no network and no font. */
/** A small anchor ring, centred at x, y. */
const dot = (x: number, y: number): string => `M${x - 1.8} ${y}a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0`
const zigzag = (...p: number[]): string => `M${p[0]} ${p[1]}` + p.slice(2).reduce<string>((out, v, i) => out + (i % 2 === 0 ? ` L${v}` : ` ${v}`), '')

const TOOL_ICONS: Readonly<Record<string, string>> = {
  'tool:trend-line': `M6 18 18 6${dot(5, 19)}${dot(19, 5)}`,
  'tool:segment': `M6 18 18 6${dot(5, 19)}${dot(19, 5)}`,
  'tool:ray': `M6 18 20 4M16.5 4H20v3.5${dot(5, 19)}`,
  'tool:arrow': 'M5 19 18 6M10 6h8v8',
  'tool:horizontal': `M3 12h6.2M14.8 12H21${dot(12, 12)}`,
  'tool:info-line': `M6 18 18 6${dot(5, 19)}${dot(19, 5)}M13 18h8M13 14h8`,
  'tool:trend-angle': `M5 19 18 7M5 19h14M10 19a5 5 0 0 0-1.6-3.7${dot(5, 19)}${dot(18, 7)}`,
  'tool:sine-line': 'M2 12C5 4 8 4 12 12S19 20 22 12',
  'tool:cyclic-lines': 'M5 4v16M10 4v16M15 4v16M20 4v16',
  'tool:fibonacci-wedge': 'M4 20L20 6M4 20L20 14M10 14.7A8 8 0 0 1 11.5 17.2M14.5 10.8A14 14 0 0 1 17.2 15.1',
  'tool:bars-pattern': 'M5 5v14M3 8h2M5 15h2M12 3v12M10 6h2M12 12h2M19 8v12M17 11h2M19 17h2',
  'tool:time-cycles': 'M2 18a5 8 0 0 1 10 0M12 18a5 8 0 0 1 10 0',
  'tool:cross-line': `M3 12H21M12 3V21${dot(12, 12)}`,
  'tool:horizontal-ray': `M7.8 12H21${dot(6, 12)}`,
  'tool:horizontal-segment': `M7.8 12h8.4${dot(6, 12)}${dot(18, 12)}`,
  'tool:vertical': `M12 3v6.2M12 14.8V21${dot(12, 12)}`,
  'tool:vertical-ray': `M12 7.8V21${dot(12, 6)}`,
  'tool:vertical-segment': `M12 7.8v8.4${dot(12, 6)}${dot(12, 18)}`,
  'tool:price-line': 'M3 12h12M15 8h6v8h-6z',
  'tool:price-label': 'M4 7h11l5 5-5 5H4z',
  'tool:rectangle': 'M5 6h14v12H5z',
  'tool:rotated-rectangle': 'M5 11l8-6 6 8-8 6z',
  'tool:ellipse': 'M12 6c4.4 0 8 2.7 8 6s-3.6 6-8 6-8-2.7-8-6 3.6-6 8-6z',
  'tool:circle': 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
  'tool:triangle': 'M12 5l8 14H4z',
  'tool:parallelogram': 'M8 6h12l-4 12H4z',
  'tool:arc': 'M4 18a8 8 0 0 1 16 0',
  'tool:curve': 'M4 18C8 4 15 4 20 14',
  'tool:double-curve': 'M3 12c3-8 6-8 9 0s6 8 9 0',
  'tool:parallel-channel': 'M4 13 16 5M8 20 20 12',
  'tool:disjoint-channel': 'M4 12 16 6M8 20 20 10',
  'tool:price-channel': 'M4 8h16M4 16h16',
  'tool:regression-trend': 'M4 18 20 6M4 13 14 6M10 21 20 14',
  'tool:pitchfork': 'M3 21 12 12M7 7l13 13M12 3l9 9M3 12l9 9',
  'tool:schiff-pitchfork': 'M3 21 12 12M7 7l13 13M12 3l9 9M3 12l9 9',
  'tool:modified-schiff-pitchfork': 'M3 21 12 12M7 7l13 13M12 3l9 9M3 12l9 9',
  'tool:fibonacci': `M3 5h18M3 10h18M3 15h18M3 20h18M6 20 18 5`,
  'tool:fibonacci-channel': 'M3 18 21 11M3 14 21 7M3 10 21 3M3 6 14 2',
  'tool:fibonacci-extension': 'M3 5h18M3 11h18M3 17h18M5 20l5-10 4 6',
  'tool:fibonacci-line': 'M3 5h18M3 10h18M3 15h18M3 20h18',
  'tool:fibonacci-circle': 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  'tool:fibonacci-spiral': 'M12 12a2 2 0 0 1 2-2 4 4 0 0 1 4 4 6 6 0 0 1-6 6 8 8 0 0 1-8-8 10 10 0 0 1 10-10',
  'tool:fibonacci-fan': 'M4 20 20 4M4 20 20 10M4 20 20 15',
  'tool:fibonacci-time-zone': 'M5 4v16M9 4v16M14 4v16M21 4v16',
  'tool:fibonacci-arcs': 'M4 20A16 16 0 0 1 20 4M4 20a10 10 0 0 1 10-10M4 20a5 5 0 0 1 5-5',
  'tool:gann-box': 'M4 4h16v16H4zM4 4l16 16M20 4 4 20M12 4v16M4 12h16',
  'tool:gann-fan': 'M4 20 20 4M4 20 20 9M4 20 20 14M4 20 14 4',
  'tool:gann-square': 'M4 4h16v16H4zM4 12h16M12 4v16M4 4l16 16',
  'tool:xabcd': zigzag(3, 17, 8, 6, 13, 14, 17, 3, 21, 17),
  'tool:abcd': zigzag(4, 18, 9, 6, 15, 16, 20, 5),
  'tool:three-waves': zigzag(3, 17, 8, 8, 13, 14, 19, 5),
  'tool:five-waves': zigzag(2, 19, 6, 11, 9, 15, 14, 5, 17, 10, 22, 4),
  'tool:cypher': zigzag(2, 17, 7, 6, 11, 13, 16, 7, 21, 15),
  'tool:three-drives': zigzag(2, 19, 5, 12, 7, 15, 11, 8, 13, 12, 17, 5, 19, 9),
  'tool:head-and-shoulders': zigzag(2, 18, 5, 11, 7, 15, 12, 5, 17, 15, 19, 11, 22, 18),
  'tool:eight-waves': zigzag(2, 19, 5, 12, 8, 16, 11, 8, 14, 13, 17, 6, 20, 10, 22, 4),
  'tool:elliott-correction': zigzag(3, 8, 8, 18, 14, 11, 21, 19),
  'tool:elliott-double-combo': zigzag(3, 18, 8, 8, 13, 13, 20, 5),
  'tool:elliott-triple-combo': zigzag(2, 19, 6, 10, 9, 15, 13, 8, 16, 13, 21, 5),
  'tool:elliott-triangle': zigzag(2, 12, 6, 5, 10, 17, 14, 8, 18, 15, 22, 12),
  'tool:triangle-pattern': 'M3 6l18 4M3 18l18-4M3 6l6 12 6-8 6 4',
  'tool:polyline': zigzag(3, 18, 8, 7, 12, 14, 17, 6, 21, 11),
  'tool:any-waves': zigzag(3, 18, 7, 9, 11, 15, 16, 6, 21, 12),
  'tool:price-range': 'M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4',
  'tool:time-range': 'M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4',
  'tool:price-time-range': 'M5 19V5h14M5 5l14 14M5 19h14',
  'tool:position-long': 'M4 4h16v8H4zM4 12h16v8H4zM8 8h8',
  'tool:position-short': 'M4 4h16v8H4zM4 12h16v8H4zM8 16h8',
  'tool:forecast': 'M4 18l6-6 4 3 6-9M16.5 6H20v3.5',
  'tool:text': 'M5 7V5h14v2M12 5v14M9 19h6',
  'tool:note': 'M6 4h8l4 4v12H6zM14 4v4h4M9 13h6M9 16h4',
  'tool:callout': 'M4 5h16v10h-8l-4 4v-4H4z',
  'tool:signpost': 'M12 3v18M6 5h10l3 3-3 3H6zM18 13H8l-3 3 3 3h10z',
  'tool:pin': 'M12 21s6-5.5 6-11a6 6 0 0 0-12 0c0 5.5 6 11 6 11zM12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  'tool:flag': 'M6 21V4M6 5h11l-2 4 2 4H6',
  'tool:image': 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5h.01',
  'tool:arrow-up': 'M12 20V5M6 11l6-6 6 6',
  'tool:arrow-down': 'M12 4v15M6 13l6 6 6-6',
  'tool:anchored-vwap': 'M5 4v16M5 15c4 0 5-7 9-7 3 0 4 3 6 3',
  'tool:fixed-range-volume-profile': 'M4 4v16M4 6h9M4 10h14M4 14h7M4 18h11',
  'tool:anchored-volume-profile': 'M4 4v16M4 6h9M4 10h14M4 14h7M4 18h11',
  'tool:brush': 'M15 4l5 5L9 20H4v-5zM13 6l5 5',
  'tool:highlighter': 'M13 3l8 8-7 7-8-8zM9 15l-5 5h5M5 21h15'
}
const PATHS: Readonly<Record<string, string>> = {
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  unlock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.5-2',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  back: 'm14 6-6 6 6 6',
  forward: 'm10 6 6 6-6 6',
  latest: 'M5 6l6 6-6 6M13 6l6 6-6 6',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5h.01',
  fullscreen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  exitFullscreen: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  pen: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  fill: 'M5 11 11 5l7 7-6 6zM4 20h6M19 14s2 2.4 2 3.8a2 2 0 0 1-4 0c0-1.4 2-3.8 2-3.8z',
  text: 'M5 7V4h14v3M12 4v16M9 20h6',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  eye: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  eyeOff: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM4 4l16 16',
  grip: 'M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01',
  tools: 'M4 20 15 9M13 5l6 6M16 2l6 6-4 4-6-6z',
  objects: 'M12 3 3 8l9 5 9-5zM3 13l9 5 9-5M3 17l9 5 9-5',
  indicators: 'M3 17l5-6 4 3 6-8 3 3M3 21h18',
  chart: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5',
  command: 'M8 8h8v8H8zM8 8V6a2 2 0 1 0-2 2h2zM16 8V6a2 2 0 1 1 2 2h-2zM8 16v2a2 2 0 1 1-2-2h2zM16 16v2a2 2 0 1 0 2-2h-2z',
  camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 10.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  chevron: 'm9 6 6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  stepBack: 'M6 5v14M19 5l-10 7 10 7z',
  stepForward: 'M18 5v14M5 5l10 7-10 7z',
  play: 'M7 4.5l12 7.5-12 7.5z',
  pause: 'M8 5v14M16 5v14',
  stop: 'M6 6l12 12M18 6L6 18',
  replay: 'M4 12a8 8 0 1 0 2.6-5.9M4 4v4h4M10.5 9.5l4.5 2.5-4.5 2.5z',
  chevronDown: 'm6 9 6 6 6-6',
  chevronUp: 'm6 15 6-6 6 6',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6',
  magnet: 'M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0zM5 8h4M15 8h4',
  zoomIn: 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.2 15.2 20 20M10.5 7.5v6M7.5 10.5h6',
  resetView: 'M4 12a8 8 0 1 0 2.6-5.9M4 4v4h4',
  maximize: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  restore: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  keep: 'M4 12a8 8 0 0 1 14-5.3M20 4v4h-4M20 12a8 8 0 0 1-14 5.3M4 20v-4h4',
  eraser: 'M7 20h12M5 14l8-8 6 6-6 6H9zM8.5 10.5l6 6',
  cursor: 'M6 3.5 18.5 11l-5.7 1.6L10.5 19z',
  // Chart types: one glyph per way of drawing the same bars, for the chart-type menu.
  'chartType:candles': 'M8 3v3M8 16v4M6 6h4v10H6zM16 5v3M16 19v2M14 8h4v11h-4z',
  'chartType:hollow-candles': 'M8 3v3M8 17v3M6 6h4v11H6zM16 6v3M16 20v1M14 9h4v11h-4z',
  'chartType:outline-candles': 'M8 3v3M8 16v4M6 6h4v10H6zM16 5v3M16 19v2M14 8h4v11h-4zM8 9v4',
  'chartType:hollow-down-candles': 'M8 3v3M8 16v4M6 6h4v10H6zM16 5v3M16 19v2M14 8h4v11h-4zM16 11v5',
  'chartType:ohlc': 'M7 4v16M4 8h3M7 15h3M17 6v14M14 10h3M17 17h3',
  'chartType:volume-bars': 'M4 20h16M6 20v-6M10 20V8M14 20v-9M18 20V5',
  'chartType:columns': 'M5 12h4v8H5zM10 5h4v15h-4zM15 10h4v10h-4z',
  'chartType:high-low': 'M7 4v16M5 4h4M5 20h4M17 7v11M15 7h4M15 18h4',
  'chartType:line': 'M3 17l5-6 4 3 8-9',
  'chartType:line-markers': 'M3 17l5-6 4 3 8-9M3 17h.01M8 11h.01M12 14h.01M20 5h.01',
  'chartType:step-line': 'M3 17h4v-6h4v3h4V6h5',
  'chartType:area': 'M3 20V16l5-5 4 3 8-8v14z',
  'chartType:hlc-area': 'M3 9l6-4 5 3 7-3v8l-7 3-5-3-6 4z',
  'chartType:baseline': 'M3 12h18M4 17l5-5 4 2 7-8',
  'chartType:point-figure': 'M5 5l4 4M9 5l-4 4M7 13a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM15 11l4 4M19 11l-4 4M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  // Drawing tools. A dot marks an anchor the person places; the stroke is what the tool draws.
  ...TOOL_ICONS,
  'group.lines': TOOL_ICONS['tool:trend-line'],
  'group.shapes': TOOL_ICONS['tool:rectangle'],
  'group.channels': TOOL_ICONS['tool:parallel-channel'],
  'group.fibonacci': TOOL_ICONS['tool:fibonacci'],
  'group.patterns': TOOL_ICONS['tool:xabcd'],
  'group.measurement': TOOL_ICONS['tool:price-range'],
  'group.annotations': TOOL_ICONS['tool:text'],
  'group.studies': TOOL_ICONS['tool:anchored-vwap'],
  'group.freehand': TOOL_ICONS['tool:brush']
}

export type IconName = string

/** The icon name for a drawing tool; tools without their own glyph share their group's. */
export function toolIconName (type: string, group: string): IconName { return `tool:${type}` in PATHS ? `tool:${type}` : group }

/** One icon as a detached SVG element, hidden from assistive technology (the button carries the label). */
export function createIcon (doc: Document, name: IconName): SVGSVGElement {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '16'); svg.setAttribute('height', '16')
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '1.75')
  svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false'); svg.classList.add('sc-icon')
  const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', PATHS[name] ?? PATHS.more)
  svg.append(path)
  return svg
}

/** A CSS `url()` of an icon as a black stroke, for `mask-image`: lets the chrome show an icon without changing the element's text. */
export function iconMask (name: IconName): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='${name === 'more' ? 3 : 1.75}' stroke-linecap='round' stroke-linejoin='round'><path d='${PATHS[name] ?? PATHS.more}'/></svg>`
  return `url("data:image/svg+xml,${svg.replace(/</g, '%3C').replace(/>/g, '%3E').replace(/"/g, "'")}")`
}
