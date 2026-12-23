import { describe, expect, it } from 'vitest'
import { isCocoSettingsSectionAllowed } from '../settings/navigation/use-settings-navigation-model'
import {
  COCO_SETTINGS_TABS,
  filterCocoSettingsTabs,
  getCocoSettingsTabMeta
} from './coco-settings-helper'
import {
  clampCocoSidebarWidth,
  DEFAULT_SIDEBAR_WIDTH,
  MAX_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH,
  useCocoCodexShellStore
} from './coco-codex-shell-store'
import {
  formatCocoProjectDisplayName,
  migratePersistedAgentId,
  resolveCocoAgentIdFromDefaultTuiAgent
} from './coco-codex-shell-persistence'
import { buildGeminiCliSetupCommand } from './coco-native-chat-launcher'
import {
  getDefaultWorkspaceDir,
  getLegacyDefaultWorkspaceDir
} from '../../../../shared/orca-profiles/constants'

describe('Coco v2 极简设置页与纯净外壳锁定（A2 + B1 + C1）', () => {
  it('仅保留 5 个核心极简设置分组，彻底移除旧 Orca 冗余板块', () => {
    const ids = COCO_SETTINGS_TABS.map((t) => t.id)
    expect(ids).toEqual(['network', 'agents', 'mcp', 'general', 'about'])
    expect(COCO_SETTINGS_TABS).toHaveLength(5)
    expect(getCocoSettingsTabMeta('network').name).toBe('客户端网络')
    expect(getCocoSettingsTabMeta('about').name).toBe('关于与更新')
  })

  it('支持按中英文关键词过滤设置分组，不命中旧版废弃项', () => {
    expect(filterCocoSettingsTabs('').length).toBe(5)
    expect(filterCocoSettingsTabs('socks5').map((t) => t.id)).toEqual(['network'])
    expect(filterCocoSettingsTabs('API').map((t) => t.id)).toEqual(['agents'])
    expect(filterCocoSettingsTabs('mcp').map((t) => t.id)).toEqual(['mcp'])
    expect(filterCocoSettingsTabs('外观').map((t) => t.id)).toEqual(['general'])
    expect(filterCocoSettingsTabs('powershell').map((t) => t.id)).toEqual(['general'])
    expect(filterCocoSettingsTabs('体检').map((t) => t.id)).toEqual(['about'])
    expect(filterCocoSettingsTabs('入门清单')).toEqual([])
    expect(filterCocoSettingsTabs('计算机控制')).toEqual([])
  })

  it('将首次引导默认代理、主目录名称与全新 Windows 默认工作区目录对齐 Coco 规范', () => {
    const ids = new Set(['claude', 'codex', 'antigravity', 'gemini'])
    expect(resolveCocoAgentIdFromDefaultTuiAgent('codex', ids)).toBe('codex')
    expect(resolveCocoAgentIdFromDefaultTuiAgent('claude-code', ids)).toBe('claude')
    expect(resolveCocoAgentIdFromDefaultTuiAgent('blank', ids)).toBeNull()
    expect(resolveCocoAgentIdFromDefaultTuiAgent('unknown-agent', ids)).toBeNull()

    expect(formatCocoProjectDisplayName('~')).toBe('主目录 (~)')
    expect(formatCocoProjectDisplayName('')).toBe('选择项目')
    expect(formatCocoProjectDisplayName('coco')).toBe('coco')

    expect(getDefaultWorkspaceDir('C:\\Users\\demo')).toBe('C:\\Users\\demo\\coco\\workspaces')

    expect(migratePersistedAgentId('gemini-web')).toBe('gemini-web')
    expect(migratePersistedAgentId('gemini-desktop')).toBe('gemini-web')
    expect(migratePersistedAgentId('codex')).toBe('codex')
    expect(migratePersistedAgentId('')).toBeUndefined()

    const geminiCmd = buildGeminiCliSetupCommand()
    expect(geminiCmd).toContain('Get-Command gemini.cmd')
    expect(geminiCmd).toContain('npm.cmd install -g @google/gemini-cli')
    expect(geminiCmd).toContain('winget install OpenJS.NodeJS.LTS')
    expect(geminiCmd).toContain('@google/gemini-cli')
    expect(getLegacyDefaultWorkspaceDir('C:\\Users\\demo')).toBe(
      'C:\\Users\\demo\\orca\\workspaces'
    )
  })

  it('永久锁定纯净 Coco v2 外壳，彻底根治单向切去经典外壳死锁', () => {
    const store = useCocoCodexShellStore.getState()
    expect(store.shellEnabled).toBe(true)
    store.setShellEnabled(false)
    expect(useCocoCodexShellStore.getState().shellEnabled).toBe(true)
  })

  it('支持在 5 个设置分签之间切换并记住当前分签', () => {
    const store = useCocoCodexShellStore.getState()
    store.setActiveSettingsTab('mcp')
    expect(useCocoCodexShellStore.getState().activeSettingsTab).toBe('mcp')
    store.setActiveSettingsTab('network')
    expect(useCocoCodexShellStore.getState().activeSettingsTab).toBe('network')
  })

  it('支持左侧边栏自由拉宽钳位（180–460px 且不超过视口 45%）与状态持久化', () => {
    expect(clampCocoSidebarWidth(224, 1440)).toBe(DEFAULT_SIDEBAR_WIDTH)
    expect(clampCocoSidebarWidth(360, 1440)).toBe(360)
    expect(clampCocoSidebarWidth(80, 1440)).toBe(MIN_SIDEBAR_WIDTH)
    expect(clampCocoSidebarWidth(900, 1440)).toBe(MAX_SIDEBAR_WIDTH)
    expect(clampCocoSidebarWidth(460, 800)).toBe(360)
    expect(clampCocoSidebarWidth(Number.NaN, 1440)).toBe(DEFAULT_SIDEBAR_WIDTH)

    const store = useCocoCodexShellStore.getState()
    store.setSidebarWidth(340)
    expect(useCocoCodexShellStore.getState().sidebarWidth).toBe(340)
    store.setSidebarWidth(DEFAULT_SIDEBAR_WIDTH)
    expect(useCocoCodexShellStore.getState().sidebarWidth).toBe(DEFAULT_SIDEBAR_WIDTH)
  })

  it('切换代理时自动退出其他代理的旧会话，直接进入目标代理新对话页', () => {
    const store = useCocoCodexShellStore.getState()
    store.setActiveAgentId('gemini')
    const session = store.createSession({ title: '测试会话', worktreeId: 'wt-1' })
    expect(useCocoCodexShellStore.getState().activeSessionId).toBe(session.id)

    store.setActiveAgentId('antigravity')
    expect(useCocoCodexShellStore.getState().activeAgentId).toBe('antigravity')
    expect(useCocoCodexShellStore.getState().activeSessionId).toBeNull()
  })

  it('设置页采用白名单过滤，屏蔽外观主题与经典布局等死开关', () => {
    expect(isCocoSettingsSectionAllowed('general')).toBe(true)
    expect(isCocoSettingsSectionAllowed('agents')).toBe(true)
    expect(isCocoSettingsSectionAllowed('mcp-servers')).toBe(true)
    expect(isCocoSettingsSectionAllowed('repo:demo')).toBe(true)

    expect(isCocoSettingsSectionAllowed('appearance')).toBe(false)
    expect(isCocoSettingsSectionAllowed('shortcuts')).toBe(false)
    expect(isCocoSettingsSectionAllowed('quick-commands')).toBe(false)
    expect(isCocoSettingsSectionAllowed('setup-guide')).toBe(false)
    expect(isCocoSettingsSectionAllowed('linear')).toBe(false)
    expect(isCocoSettingsSectionAllowed('experimental')).toBe(false)
  })
})
