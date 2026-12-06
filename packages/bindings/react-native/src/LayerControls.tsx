import React, { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, BackHandler, findNodeHandle, FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import type { DrawingBounds, DrawingPoint } from '@supersolutions/super-chart-core'
import type { MarkerCluster, NativeAnnotation, NativeChartMarker, ProjectedAnnotation } from './overlaysModel'
import { formatPrice } from './labels'

export function annotationDescription (annotation: NativeAnnotation, precision: number, locale?: string) {
  const prices = annotation.anchors.flatMap(a => a.price !== undefined ? [formatPrice(a.price, precision, locale)] : [])
  return [annotation.text?.trim() || annotation.kind, ...prices].join(' · ')
}

function useScreenReader () {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    let active = true, changed = false
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', value => { changed = true; setEnabled(value) })
    AccessibilityInfo.isScreenReaderEnabled().then(value => { if (active && !changed) setEnabled(value) }).catch(() => { /* Changes are still delivered by the listener if this query fails. */ })
    return () => { active = false; sub.remove() }
  }, [])
  return enabled
}

function focusControl (node: React.ComponentRef<typeof View> | React.ComponentRef<typeof Text> | null) {
  if (!node) return
  if (typeof AccessibilityInfo.sendAccessibilityEvent === 'function') AccessibilityInfo.sendAccessibilityEvent(node, 'focus')
  else {
    const tag = findNodeHandle(node)
    if (typeof tag === 'number') AccessibilityInfo.setAccessibilityFocus(tag)
  }
}

interface Props {
  bounds: DrawingBounds
  offsetX: number
  clusters: readonly MarkerCluster[]
  annotations: readonly { entry: ProjectedAnnotation; point: DrawingPoint }[]
  hidden: readonly NativeAnnotation[]
  choices: readonly NativeAnnotation[] | null
  choose: (entries: readonly NativeAnnotation[] | null) => void
  onMarkerPress?: (members: readonly NativeChartMarker[]) => void
  onAnnotationPress?: (entry: NativeAnnotation) => void
  locale?: string
  precision: number
  ink: string
  surface: string
}

export function LayerControls (props: Props) {
  const reader = useScreenReader(), { bounds, offsetX, clusters, annotations, hidden, choices, choose, locale, precision, ink, surface } = props
  const moreButton = useRef<React.ComponentRef<typeof View>>(null)
  const heading = useRef<React.ComponentRef<typeof Text>>(null)
  const restoreFocus = useRef(false)
  useEffect(() => {
    if (choices || !restoreFocus.current) return
    restoreFocus.current = false
    if (!reader) return
    const id = requestAnimationFrame(() => focusControl(moreButton.current))
    return () => cancelAnimationFrame(id)
  }, [choices, reader])
  useEffect(() => {
    if (!choices) return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { choose(null); return true })
    return () => subscription.remove()
  }, [choices, choose])
  const zh = /^zh\b/i.test(locale ?? new Intl.NumberFormat().resolvedOptions().locale)
  const more = zh ? '還有 ' + hidden.length + ' 則' : '+' + hidden.length + ' more'
  const description = (a: NativeAnnotation) => annotationDescription(a, precision, locale)
  function proxy (key: string, x: number, y: number, label: string, press?: () => void) {
    const left = Math.max(bounds.left, Math.min(x - 22, bounds.right - 44)) + offsetX
    const top = Math.max(bounds.top, Math.min(y - 22, bounds.bottom - 44))
    return <Pressable key={key} accessible accessibilityLabel={label} accessibilityRole={press ? 'button' : 'text'}
      onPress={press} style={[styles.target, { left, top }]} />
  }
  return <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
    {reader && !choices && clusters.map(c => proxy('marker-' + c.slot, c.x, c.y,
      c.representative.label + (zh ? '，' + c.members.length + ' 則市場觀點' : ', ' + c.members.length + ' market events'),
      props.onMarkerPress && (() => props.onMarkerPress?.(c.members))))}
    {reader && !choices && annotations.map(({ entry, point }) => proxy('annotation-' + entry.spec.key, point.x, point.y,
      (zh ? 'AI 標註，' : 'AI annotation, ') + description(entry.spec),
      props.onAnnotationPress && (() => props.onAnnotationPress?.(entry.spec))))}
    {!choices && hidden.length > 0 && <Pressable ref={moreButton} accessibilityRole="button" onPress={() => { restoreFocus.current = true; choose(hidden) }} hitSlop={4}
      accessibilityLabel={zh ? '還有 ' + hidden.length + ' 則重疊的 AI 標註' : hidden.length + ' more overlapping AI annotations'}
      style={[styles.more, { left: bounds.left + offsetX + 6, top: Math.max(bounds.top, bounds.bottom - 44), backgroundColor: surface, borderColor: ink }]}>
      <Text style={{ color: ink, fontWeight: '600' }}>{more}</Text>
    </Pressable>}
    {choices && <View accessibilityViewIsModal onAccessibilityEscape={() => choose(null)} style={[StyleSheet.absoluteFill, styles.backdrop]}>
      <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={() => choose(null)} />
      <View style={[styles.sheet, { backgroundColor: surface }]}>
        <View style={styles.header}>
          <Text ref={heading} accessible accessibilityRole="header" onLayout={() => { if (reader) focusControl(heading.current) }} style={[styles.title, { color: ink }]}>{zh ? 'AI 標註' : 'AI annotations'}</Text>
          <Pressable accessibilityRole="button" onPress={() => choose(null)} style={styles.close}>
            <Text style={{ color: ink }}>{zh ? '關閉' : 'Close'}</Text>
          </Pressable>
        </View>
        <FlatList data={choices} keyExtractor={item => item.key} keyboardShouldPersistTaps="handled" renderItem={({ item }) =>
          props.onAnnotationPress
            ? <Pressable accessibilityRole="button" style={styles.row} onPress={() => { restoreFocus.current = false; choose(null); props.onAnnotationPress?.(item) }}>
              <Text style={{ color: ink }}>{description(item)}</Text>
            </Pressable>
            : <Text style={[styles.row, { color: ink }]}>{description(item)}</Text>
        } />
      </View>
    </View>}
  </View>
}

const styles = StyleSheet.create({
  target: { position: 'absolute', width: 44, height: 44 },
  more: { position: 'absolute', minHeight: 44, justifyContent: 'center', paddingHorizontal: 9, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.38)' },
  sheet: { maxHeight: '75%', padding: 16, paddingBottom: 32, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 18, fontWeight: '600' },
  close: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  row: { minHeight: 48, justifyContent: 'center', paddingVertical: 12 }
})
