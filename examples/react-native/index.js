import { registerRootComponent } from 'expo'

const Entry = process.env.EXPO_PUBLIC_CHART_BENCHMARK === '1'
  ? require('./PerformanceScenario').default
  : require('./App').default

registerRootComponent(Entry)
