import React, { useState } from 'react'
import { Activity, ShieldAlert } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { normalizeUiLanguage } from '../../../../shared/i18n/ui-language'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { CocoClientNetworkSection } from '../settings/general/CocoClientNetworkSection'
import { WorkspaceDirectorySetting } from '../settings/general/WorkspaceDirectorySetting'
import { AppearanceLanguageSetting } from '../settings/appearance/AppearanceLanguageSetting'
import { NotificationsPane } from '../settings/notifications/NotificationsPane'
import { AgentsPane } from '../settings/agents/AgentsPane'
import { McpServersSettings } from '../settings/mcp-servers/McpServersSettings'
import type { McpServerSubPage } from '../settings/mcp-servers/mcp-server-sub-page'
import { GeneralUpdateSettingsSection } from '../settings/updates/GeneralUpdateSettingsSection'
import { TerminalWindowsShellSection } from '../settings/terminal/platform/TerminalWindowsShellSection'
import {
  SettingsRow,
  SettingsSegmentedControl
} from '../settings/form-controls/SettingsFormControls'
import { LOCAL_SETTINGS_HOST_SCOPE } from '../settings/host-scope/settings-host-scope'
import { SettingsGroup } from '../settings/section-layout/SettingsGroup'
import { useWindowsTerminalCapabilities } from '@/runtime/hosts/capabilities/windows-terminal-capabilities'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { getCocoSettingsTabMeta } from './coco-settings-helper'

const LOCAL_RUNTIME_TARGET: RuntimeClientTarget = { kind: 'local' }

export function CocoSettingsView(): React.JSX.Element {
  const activeSettingsTab = useCocoCodexShellStore((s) => s.activeSettingsTab)
  const settings = useAppStore((s) => s.settings)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const [mcpSubPage, setMcpSubPage] = useState<McpServerSubPage | null>(null)
  const windowsTerminalCaps = useWindowsTerminalCapabilities(
    activeSettingsTab === 'general' && Boolean(settings),
    true
  )

  const currentTab = getCocoSettingsTabMeta(activeSettingsTab)

  return (
    <div className="coco-v2-page-scroll" data-coco-settings-view={currentTab.id}>
      <div className="coco-v2-page-inner coco-v2-settings-inner">
        <div className="coco-v2-page-header">
          <div>
            <h1 className="coco-v2-page-title">{currentTab.name}</h1>
            <p className="coco-v2-page-subtitle">{currentTab.description}</p>
          </div>
        </div>

        {!settings ? (
          <div className="coco-v2-empty-state">
            <div className="coco-v2-empty-title">正在读取本机配置…</div>
          </div>
        ) : (
          <div className="coco-v2-settings-surface">
            {currentTab.id === 'network' ? (
              <CocoClientNetworkSection settings={settings} updateSettings={updateSettings} />
            ) : null}

            {currentTab.id === 'agents' ? (
              <div className="coco-v2-settings-stack">
                <div className="coco-v2-compliance-banner coco-v2-settings-compliance">
                  <ShieldAlert size={15} className="coco-v2-settings-compliance-icon" />
                  <span>
                    <strong>2026 防封合规原则：</strong>
                    消费级订阅仅本机原样拉起未修改官方 CLI，绝不提取/反代 OAuth Token 或 Cookie；
                    后台定时任务与无人值守场景必须使用下方官方 API Key。
                  </span>
                </div>
                <SettingsGroup title="默认对话打开方式">
                  <SettingsRow
                    label="主输入框启动模式"
                    description="决定在 Coco 主画布发送消息时优先进入结构化聊天界面，还是直接在真 PTY 终端启动官方 CLI。"
                    control={
                      <SettingsSegmentedControl
                        size="sm"
                        ariaLabel="默认对话打开方式"
                        value={settings.agentDefaultSurface === 'terminal' ? 'terminal' : 'chat'}
                        onChange={(value) => void updateSettings({ agentDefaultSurface: value })}
                        options={[
                          { value: 'chat', label: '聊天界面' },
                          { value: 'terminal', label: '终端' }
                        ]}
                      />
                    }
                  />
                </SettingsGroup>
                <AgentsPane
                  settings={settings}
                  updateSettings={updateSettings}
                  hostScope={LOCAL_SETTINGS_HOST_SCOPE}
                />
              </div>
            ) : null}

            {currentTab.id === 'mcp' ? (
              <McpServersSettings
                target={LOCAL_RUNTIME_TARGET}
                subPage={mcpSubPage}
                onSubPage={setMcpSubPage}
              />
            ) : null}

            {currentTab.id === 'general' ? (
              <div className="coco-v2-settings-stack">
                <SettingsGroup title="外观与界面语言">
                  <SettingsRow
                    label="外观主题"
                    description="在 Coco 内置浅色、深色或跟随系统之间即时切换。"
                    control={
                      <SettingsSegmentedControl
                        size="sm"
                        ariaLabel="外观主题"
                        value={settings.theme}
                        onChange={(value) =>
                          void updateSettings({
                            theme: value,
                            pluginAppThemeDark: null,
                            pluginAppThemeLight: null
                          })
                        }
                        options={[
                          { value: 'system', label: '跟随系统' },
                          { value: 'light', label: '浅色' },
                          { value: 'dark', label: '深色' }
                        ]}
                      />
                    }
                  />
                  <AppearanceLanguageSetting
                    uiLanguage={normalizeUiLanguage(settings.uiLanguage)}
                    forceVisible
                  />
                </SettingsGroup>
                <SettingsGroup title="工作区目录">
                  <WorkspaceDirectorySetting settings={settings} updateSettings={updateSettings} />
                </SettingsGroup>
                <TerminalWindowsShellSection
                  updateSettings={(updates) => void updateSettings(updates)}
                  windowsShell={settings.terminalWindowsShell || 'powershell.exe'}
                  gitBashAvailable={windowsTerminalCaps.gitBashAvailable}
                />
                <SettingsGroup title="终端鼠标操作">
                  <SettingsRow
                    label="右键单击行为"
                    description="选择在 Windows 终端面板中右键点击时的默认交互。"
                    control={
                      <SettingsSegmentedControl
                        size="sm"
                        ariaLabel="右键单击行为"
                        value={settings.terminalRightClickToPaste ? 'paste' : 'menu'}
                        onChange={(value) =>
                          void updateSettings({ terminalRightClickToPaste: value === 'paste' })
                        }
                        options={[
                          { value: 'paste', label: '右键粘贴' },
                          { value: 'menu', label: '弹出菜单' }
                        ]}
                      />
                    }
                  />
                </SettingsGroup>
                <NotificationsPane settings={settings} updateSettings={updateSettings} />
              </div>
            ) : null}

            {currentTab.id === 'about' ? (
              <div className="coco-v2-settings-stack">
                <GeneralUpdateSettingsSection />
                <div className="coco-v2-settings-about-card">
                  <div className="coco-v2-settings-about-title">环境体检与自愈中心</div>
                  <div className="coco-v2-settings-about-desc">
                    一键只读检测本机代理 CLI、GitHub 连通性、Git
                    工具链与多模型协同配置，提供脱敏诊断报告与安全修复引导。
                  </div>
                  <div className="coco-v2-settings-about-actions">
                    <button
                      type="button"
                      className="coco-v2-btn-secondary"
                      onClick={() => useAppStore.getState().openHealthPage()}
                    >
                      <Activity size={13} />
                      <span>运行环境体检</span>
                    </button>
                  </div>
                </div>
                <div className="coco-v2-settings-about-card">
                  <div className="coco-v2-settings-about-title">Coco 桌面端与更新渠道</div>
                  <div className="coco-v2-settings-about-desc">
                    Coco 使用独立的 Windows 安装目录（%LOCALAPPDATA%\Programs\coco）与配置目录；公开
                    Release 自动更新源：PAImouxing/Coco-Releases。
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  )
}
