import * as React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { SuperChart, type MarketBar } from '@supersolutions/super-chart-react-native'
import { createFeed, MARKETS, PERIODS } from '../_shared/feed'

const quoteFormat = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export default function App () {
  const [bars, setBars] = React.useState<MarketBar[]>([])
  const [selected, setSelected] = React.useState<MarketBar | null>(null)
  const [error, setError] = React.useState('')
  const market = MARKETS[0]
  const period = PERIODS[PERIODS.length - 1]
  React.useEffect(() => {
    const controller = new AbortController()
    const { datafeed } = createFeed()
    const now = Date.now()
    void datafeed.getHistoryKLineData(market, period, now - 200 * 86400000, now, {
      signal: controller.signal, countBack: 200, firstDataRequest: true
    }).then(history => {
      if (!controller.signal.aborted) setBars(Array.isArray(history) ? history : history.bars)
    }).catch((err: Error) => { if (!controller.signal.aborted) setError(err.message) })
    return () => controller.abort()
  }, [market, period])
  const quote = selected ?? bars[bars.length - 1]
  return <View style={styles.screen}>
    <Text style={styles.title}>{market.name}</Text>
    <Text style={styles.quote}>{error || (quote ? quoteFormat.format(quote.close) : 'Loading…')}</Text>
    <SuperChart bars={bars} symbol={market.ticker} period={period.text ?? '1D'} onInspect={setSelected} style={styles.chart}/>
  </View>
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingTop: 64, backgroundColor: '#f6f3ff' },
  title: { marginHorizontal: 16, color: '#251d39', fontSize: 18, fontWeight: '600' },
  quote: { marginHorizontal: 16, marginVertical: 8, color: '#402a84', fontSize: 26 },
  chart: { flex: 1 }
})
