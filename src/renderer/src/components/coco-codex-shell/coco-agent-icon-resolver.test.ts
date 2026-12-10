import { describe, expect, it } from 'vitest'
import {
  MONO_AGENT_ICON_KEYS,
  resolveAgentIconKey,
  resolveAgentIconKeyByText
} from './coco-agent-icon-resolver'

describe('resolveAgentIconKey', () => {
  it('内置代理直接返回其声明的 iconKind', () => {
    expect(
      resolveAgentIconKey({
        id: 'claude',
        iconKind: 'claude',
        name: 'Claude Code',
        commandOrUrl: 'claude'
      })
    ).toBe('claude')

    expect(
      resolveAgentIconKey({
        id: 'gemini-web',
        iconKind: 'gemini',
        name: 'Gemini 网页端',
        commandOrUrl: 'https://gemini.google.com/app'
      })
    ).toBe('gemini')
  })

  it('自定义代理优先按网页域名与 CLI 命令自动识别主流模型图标', () => {
    expect(
      resolveAgentIconKey({
        id: 'custom-1',
        iconKind: 'custom',
        name: '我的主力模型',
        commandOrUrl: 'https://chat.deepseek.com/'
      })
    ).toBe('deepseek')

    expect(
      resolveAgentIconKey({
        id: 'custom-2',
        iconKind: 'custom',
        name: 'Doubao Web',
        commandOrUrl: 'https://www.doubao.com/chat/'
      })
    ).toBe('doubao')

    expect(
      resolveAgentIconKey({
        id: 'custom-3',
        iconKind: 'custom',
        name: '本地终端',
        commandOrUrl: 'C:\\Tools\\kimi.exe --chat'
      })
    ).toBe('kimi')

    expect(
      resolveAgentIconKey({
        id: 'custom-4',
        iconKind: 'custom',
        name: 'OpenCode CLI',
        commandOrUrl: 'opencode'
      })
    ).toBe('opencode')

    expect(
      resolveAgentIconKey({
        id: 'custom-5',
        iconKind: 'custom',
        name: '本地 Ollama',
        commandOrUrl: 'ollama run deepseek-r1'
      })
    ).toBe('ollama')
  })

  it('自定义代理按中英文名称别名识别图标', () => {
    expect(
      resolveAgentIconKey({
        id: 'custom-6',
        iconKind: 'custom',
        name: '智谱清言网页端',
        commandOrUrl: 'https://example.local/chat'
      })
    ).toBe('zhipu')

    expect(
      resolveAgentIconKey({
        id: 'custom-7',
        iconKind: 'custom',
        name: '腾讯元宝',
        commandOrUrl: 'https://example.local/yuan'
      })
    ).toBe('yuanbao')

    expect(
      resolveAgentIconKey({
        id: 'custom-8',
        iconKind: 'custom',
        name: '通义千问 CLI',
        commandOrUrl: 'my-cli'
      })
    ).toBe('qwen-code')
  })

  it('短英文词采用词边界匹配，避免误伤普通单词，未命中时回退原 ID', () => {
    expect(
      resolveAgentIconKey({
        id: 'custom-safe-1',
        iconKind: 'custom',
        name: 'Example Helper',
        commandOrUrl: 'https://example.com/august/poem/lantern'
      })
    ).toBe('custom-safe-1')
  })

  it('单色图标集合标记暗色模式需反色的图标', () => {
    expect(MONO_AGENT_ICON_KEYS.has('ollama')).toBe(true)
    expect(MONO_AGENT_ICON_KEYS.has('windsurf')).toBe(true)
    expect(MONO_AGENT_ICON_KEYS.has('manus')).toBe(true)
    expect(MONO_AGENT_ICON_KEYS.has('deepseek')).toBe(false)
  })

  it('resolveAgentIconKeyByText 支持多 Bot 板块仅传裸 agentId/名称时的自动识别', () => {
    expect(resolveAgentIconKeyByText('deepseek-r1')).toBe('deepseek')
    expect(resolveAgentIconKeyByText('custom-999', '豆包助手')).toBe('doubao')
    expect(resolveAgentIconKeyByText('custom-999', 'Perplexity 研究员')).toBe('perplexity')
    expect(resolveAgentIconKeyByText('custom-999', '普通自建代理')).toBe('custom-999')
  })
})
