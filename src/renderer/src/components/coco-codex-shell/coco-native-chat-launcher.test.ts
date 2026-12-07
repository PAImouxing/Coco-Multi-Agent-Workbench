import { describe, expect, it, vi } from 'vitest'
import {
  buildStructuredLaunchOptions,
  dispatchCustomCliPtyInput,
  formatPromptWithAttachments,
  normalizeValidHttpUrl,
  resolveAttachedFileEntry,
  resolveTuiAgentForCocoEntry
} from './coco-native-chat-launcher'
import {
  BUILTIN_COCO_AGENTS,
  DEFAULT_MODEL_SENTINEL,
  sanitizePersistedCustomAgents,
  type CocoAgentEntry
} from './coco-codex-shell-types'

describe('coco-native-chat-launcher invariants', () => {
  it('omits model when default sentinel is selected and maps effort & permissionMode', () => {
    expect(
      buildStructuredLaunchOptions({
        modelId: DEFAULT_MODEL_SENTINEL,
        thinkingLevel: '高',
        permissionMode: 'auto'
      })
    ).toEqual({ effort: 'high', permissionMode: 'auto' })

    expect(
      buildStructuredLaunchOptions({
        modelId: 'claude-sonnet-4-5',
        thinkingLevel: '低',
        permissionMode: 'approve'
      })
    ).toEqual({
      model: 'claude-sonnet-4-5',
      effort: 'low',
      permissionMode: 'ask'
    })
  })

  it('resolves built-in and custom CLI agents to native TuiAgent and excludes web agents', () => {
    expect(resolveTuiAgentForCocoEntry(BUILTIN_COCO_AGENTS[0])).toBe('claude')
    expect(resolveTuiAgentForCocoEntry(BUILTIN_COCO_AGENTS[1])).toBe('codex')
    expect(resolveTuiAgentForCocoEntry(BUILTIN_COCO_AGENTS[2])).toBe('antigravity')
    expect(resolveTuiAgentForCocoEntry(BUILTIN_COCO_AGENTS[3])).toBeNull()

    const customKimi: CocoAgentEntry = {
      id: 'custom-1',
      name: 'Kimi',
      kind: 'cli',
      iconKind: 'custom',
      commandOrUrl: 'kimi --verbose',
      builtIn: false,
      defaultModel: DEFAULT_MODEL_SENTINEL
    }
    expect(resolveTuiAgentForCocoEntry(customKimi)).toBe('kimi')

    const customUnknown: CocoAgentEntry = {
      ...customKimi,
      commandOrUrl: 'my-local-agent'
    }
    expect(resolveTuiAgentForCocoEntry(customUnknown)).toBeNull()
  })

  it('extracts absolute Windows file paths via getPathForFile and formats prompt refs', () => {
    const fakeFile = new File(['hello'], 'demo.ts', { type: 'text/typescript' })
    const entry = resolveAttachedFileEntry(fakeFile, () => 'D:\\软件\\coco\\src\\demo.ts')
    expect(entry).toEqual({
      name: 'demo.ts',
      path: 'D:\\软件\\coco\\src\\demo.ts',
      hasAbsolutePath: true
    })
    expect(formatPromptWithAttachments('检查类型错误', [entry])).toBe(
      '@"D:\\软件\\coco\\src\\demo.ts"\n检查类型错误'
    )

    const fallback = resolveAttachedFileEntry(fakeFile)
    expect(fallback).toEqual({ name: 'demo.ts', path: 'demo.ts', hasAbsolutePath: false })
  })

  it('validates custom web agent URLs and blocks unsafe schemes', () => {
    expect(normalizeValidHttpUrl('chat.deepseek.com')).toBe('https://chat.deepseek.com/')
    expect(normalizeValidHttpUrl('https://gemini.google.com/app')).toBe(
      'https://gemini.google.com/app'
    )
    expect(normalizeValidHttpUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeValidHttpUrl('   ')).toBeNull()
  })

  it('launches custom CLI command once and sends bare stdin text on follow-up turns', () => {
    const writes: [string, string, string][] = []
    const onDelivered = vi.fn()
    const customAgent: CocoAgentEntry = {
      id: 'custom-cli',
      name: 'MyCLI',
      kind: 'cli',
      iconKind: 'custom',
      commandOrUrl: 'my-cli',
      builtIn: false,
      defaultModel: DEFAULT_MODEL_SENTINEL
    }
    const getTabs = () => [{ id: 'tab-1', ptyId: 'pty-42' }]

    dispatchCustomCliPtyInput({
      getTabs,
      tabId: 'tab-1',
      agent: customAgent,
      prompt: '第一轮问题',
      alreadyStarted: false,
      writePty: (ptyId, data, source) => writes.push([ptyId, data, source]),
      onDelivered
    })
    dispatchCustomCliPtyInput({
      getTabs,
      tabId: 'tab-1',
      agent: customAgent,
      prompt: '第二轮追问',
      alreadyStarted: true,
      writePty: (ptyId, data, source) => writes.push([ptyId, data, source]),
      onDelivered
    })

    expect(writes).toEqual([
      ['pty-42', 'my-cli "第一轮问题"\r', 'launch'],
      ['pty-42', '第二轮追问\r', 'driving']
    ])
    expect(onDelivered).toHaveBeenCalledTimes(2)
  })

  it('downgrades legacy persisted api custom agents safely to cli', () => {
    const sanitized = sanitizePersistedCustomAgents([
      { id: 'c1', name: 'OldApi', kind: 'api', commandOrUrl: 'https://example.com' },
      { id: 'c2', name: 'WebBot', kind: 'web', commandOrUrl: 'https://gemini.google.com' },
      { bad: true }
    ])
    expect(sanitized).toHaveLength(2)
    expect(sanitized[0]?.kind).toBe('cli')
    expect(sanitized[1]?.kind).toBe('web')
  })
})
