import { describe, expect, it } from 'vitest'
import { CHART_ANNOTATION_KINDS, validateChartAnnotations } from '@supersolutions/super-protocol'
import { EngineAnnotations } from '@supersolutions/super-chart-web/annotations'
import { createChartChatPlugin } from './index'

// The agent's kinds live in three places: the protocol's list, the chart_annotate tool's schema and the engine's
// templates. A kind added to one and not the others is accepted by a validator and then drawn as nothing.
describe('chart_annotate kinds', () => {
  const tool = createChartChatPlugin().tools?.find(item => item.name === 'chart_annotate')
  const schema = tool?.inputSchema as { properties: { annotations: { items: { properties: { kind: { enum: string[] } } } } } }

  it('offers exactly the kinds the protocol validates', () => {
    expect(tool).toBeDefined()
    expect([...schema.properties.annotations.items.properties.kind.enum].sort()).toEqual([...CHART_ANNOTATION_KINDS].sort())
  })

  it('has an engine kind for every protocol kind', () => {
    const engine = new EngineAnnotations({ symbol: 'TEST' }).listKinds()
    expect(CHART_ANNOTATION_KINDS.filter(kind => !engine.includes(kind))).toEqual([])
  })

  it('accepts an event with only a time, and refuses a callout without text', () => {
    expect(validateChartAnnotations([{ key: 'fomc', kind: 'event', anchors: [{ time: 1_700_000_000_000 }], text: 'FOMC' }])).toBeNull()
    expect(validateChartAnnotations([{ key: 'c', kind: 'callout', anchors: [{ time: 1, price: 1 }, { time: 2, price: 2 }] }])).not.toBeNull()
  })

  it('describes the new kinds to the agent', () => {
    for (const kind of ['event', 'arrow', 'callout']) expect(tool?.description).toContain(kind)
  })
})
