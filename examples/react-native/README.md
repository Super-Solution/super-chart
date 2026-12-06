# React Native example

Target iOS and Android. This private Expo example loads the shared synthetic equity feed. Drag the chart, pinch to zoom and hold to inspect a candle. The headline follows the inspected close.

From the repository root, build and pack the two packages from the same checkout.

```sh
npm ci
npm run build
npm pack ./packages/core --pack-destination ./examples/react-native
npm pack ./packages/bindings/react-native --pack-destination ./examples/react-native
cd examples/react-native
npm install
npm start
```

Use Expo Go with a matching SDK, or run `npm run android` or `npm run ios` with the platform toolchain. The Expo app reads market data locally.

To verify that Metro can resolve the installed npm tarballs and generate a production Hermes bundle for both platforms, run this command in the example directory.

```sh
npx expo export --platform android --platform ios
```

For a repeatable device performance comparison, build the release example with `EXPO_PUBLIC_CHART_BENCHMARK=1`. See the [Android benchmark procedure](../../docs/NATIVE-PERFORMANCE.md).
