import * as React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import {
  SuperChart, type MarketBar, type NativeAnnotation, type NativeChartMarker, type SuperChartHandle
} from '@supersolutions/super-chart-react-native'

const day = 86_400_000
const origin = Date.UTC(2020, 0, 1)
const history: MarketBar[] = Array.from({ length: 5000 }, (_, index) => {
  const open = 24000 + 540 * Math.sin(index / 17)
  const close = open + 120 * Math.cos(index / 5)
  return { timestamp: origin + day * index, open, close, high: Math.max(open, close) + 60,
    low: Math.min(open, close) - 60, volume: 2000 + index % 320 }
})
const markers: NativeChartMarker[] = Array.from({ length: 1069 }, (_, i) => {
  const bar = history[history.length - 1 - i % 260]
  return { id: String(i), time: bar.timestamp, price: bar.high, label: 'Analyst ' + i }
})
const annotations: NativeAnnotation[] = Array.from({ length: 12 }, (_, i) => ({
  key: 'level-' + i, text: 'Level ' + (i + 1), kind: 'level',
  anchors: [{ time: history[history.length - 20].timestamp, price: 24100 + i * 1.75 }]
}))

/** Offline, reproducible release workload. The deliberate JS stall is confined to this benchmark. */
export default function PerformanceScenario () {
  const chart = React.useRef<SuperChartHandle>(null)
  const [busy, setBusy] = React.useState(true)
  const [bars, setBars] = React.useState(history)
  const [detail, setDetail] = React.useState('')
  const [draw, setDraw] = React.useState(false)
  React.useEffect(() => {
    if (!busy) return
    let tick = 0
    const timer = setInterval(() => {
      const stop = performance.now() + 48
      while (performance.now() < stop) { /* simulate a long JS streaming turn */ }
      const bar = history[history.length - 1]
      const next = history.slice()
      next[next.length - 1] = { ...bar, close: bar.close + Math.sin(++tick) * 4 }
      setBars(next)
    }, 200)
    return () => clearInterval(timer)
  }, [busy])
  return <View style={styles.screen}>
    <View style={styles.tools}>
      <Pressable accessibilityRole="button" onPress={() => chart.current?.resetViewport()}><Text>Reset</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => setBusy(!busy)}><Text>{busy ? 'Streaming' : 'Idle'}</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => setDraw(!draw)}><Text>{draw ? 'Cancel drawing' : 'Draw'}</Text></Pressable>
    </View>
    <Text accessibilityLiveRegion="polite" numberOfLines={1}>{detail || '5,000 candles · 1,069 calls · 12 levels'}</Text>
    <SuperChart ref={chart} symbol="BENCH" period="1D" bars={bars} markers={markers} annotations={annotations}
      drawingTool={draw ? 'trend-line' : null} onDrawingComplete={() => { setDetail('Drawing complete'); setDraw(false) }}
      onMarkerPress={items => setDetail(items.length + ' calls · ' + items[0].label)}
      onAnnotationPress={item => setDetail(item.text ?? item.key)} locale="en-US" style={styles.chart} />
  </View>
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingTop: 50, backgroundColor: '#f7f7fb' },
  tools: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 12 },
  chart: { flex: 1 }
})
