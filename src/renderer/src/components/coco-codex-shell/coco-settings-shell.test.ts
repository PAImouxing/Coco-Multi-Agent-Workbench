import { describe, expect, it } from 'vitest'
import {
  COCO_SETTINGS_TABS,
  filterCocoSettingsTabs,
  getCocoSettingsTabMeta
} from './coco-settings-helper'
import { useCocoCodexShellStore } from './coco-codex-shell-store'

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
    expect(filterCocoSettingsTabs('入门清单')).toEqual([])
    expect(filterCocoSettingsTabs('计算机控制')).toEqual([])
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
})
