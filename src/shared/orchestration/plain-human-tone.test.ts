import { describe, expect, it } from 'vitest'
import { COCO_PLAIN_HUMAN_TONE_PROTOCOL, stripAiOpeningFillers } from './plain-human-tone'

describe('plain-human-tone', () => {
  it('exposes a stable static protocol that preserves internal technical handoffs', () => {
    expect(COCO_PLAIN_HUMAN_TONE_PROTOCOL).toContain('助手之间内部交接保留精准技术信息')
    expect(COCO_PLAIN_HUMAN_TONE_PROTOCOL).toContain('面向用户展示的结论')
  })

  it('strips repetitive AI opening fillers without mutating core meaning', () => {
    expect(stripAiOpeningFillers('好嘞！我已经把方案理顺了。')).toBe('我已经把方案理顺了。')
    expect(stripAiOpeningFillers('总而言之，值得注意的是：3 位助手已完成检查。')).toBe(
      '3 位助手已完成检查。'
    )
    expect(stripAiOpeningFillers('改好了，已放进项目。')).toBe('改好了，已放进项目。')
  })
})
