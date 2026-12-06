# Android chart accessibility QA

On December 6, 2026, the release build of the [native performance example](../../examples/react-native/PerformanceScenario.tsx) at `f95ed53` ran on an Android 17 x86_64 emulator at 1080 × 2400. The APK SHA-256 was `e256e50ef49e42c0019fc5ff0f82d0f96040efcb8be6a99f0f833eda75042dc1`. The chart contained 5,000 synthetic candles, 1,069 analyst events and 12 overlapping AI price levels. The workload was set to Idle during interaction checks.

With TalkBack enabled, Android instrumentation requested accessibility focus on each control, checked that the control acquired focus, and invoked its native click action. Each selection was checked against the detail reported by the host app. The original accessibility services and font scale were restored after the checks.

| Interaction | System font 1.0× | System font 1.6× |
| --- | --- | --- |
| Focus and activate an analyst bubble | Analyst 320, 40 events. The host received 40 calls. | Analyst 316, 48 events. The host received 48 calls. |
| Activate a visible AI level | Level 12 at 24,119.25 opened Level 12. | Level 12 at 24,119.25 opened Level 12. |
| Open the 11 overlapping annotations and select a different level | Level 2 at 24,101.75 opened Level 2. | Level 2 at 24,101.75 opened Level 2. |
| Reopen the list and press Android Back | Returned to the chart with the overflow button available. | Returned to the chart with the overflow button available. |
| Measured width of the overflow button | 207 physical pixels | 305 physical pixels |

| Standard text | Enlarged text, TalkBack focus on the overflow button |
| --- | --- |
| <img src="./native-accessibility-standard.png" width="236" alt="Analyst badges, grouped axis prices and the +11 more button at standard text size"> | <img src="./native-accessibility-large.png" width="236" alt="Larger prices and analyst badges with a focus outline around the +11 more button"> |

To repeat manually, reset the example, switch Streaming to Idle and enable TalkBack. Move focus to an analyst bubble, then to an AI level, and double-tap each. The detail appears above the chart. Activate the overflow button, choose a different level, then reopen the list and press Back. Repeat after enlarging the system font. Spoken audio, physical hardware and iOS VoiceOver were outside this run.
