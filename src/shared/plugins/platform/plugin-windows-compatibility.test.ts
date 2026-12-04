import { describe, expect, it } from 'vitest'
import {
  checkWindowsPluginMetadata,
  checkWindowsPluginSourceCode,
  isWindowsCompatiblePluginMetadata
} from './plugin-windows-compatibility'

describe('plugin-windows-compatibility', () => {
  it('rejects macOS-only and Linux-only catalog descriptions', () => {
    const incompatibleSamples = [
      {
        pluginKey: 'anhvangiang.agent-accounts',
        description: 'Move a running Claude tab to another account. macOS only.'
      },
      {
        pluginKey: '2589195970.shiftlens',
        description: '双击 Shift，搜文件、查内容、即刻预览。macOS 原生悬浮窗，支持源码高亮。'
      },
      {
        pluginKey: 'harsh97.agent-awake-display-off',
        description: 'Linux only — it uses systemd-inhibit, so macOS and Windows show Awake: n/a.'
      },
      {
        pluginKey: 'nithinpaul1360.claude-subagent-viewer',
        description: 'macOS and Linux; needs tmux and Claude Code tmux teammate mode.'
      },
      {
        pluginKey: 'ostkost.avari-glow-tweaks',
        description: 'Optional macOS interface tweaks for Avari Glow. Modifies Orca.app.'
      },
      {
        pluginKey: 'xuan666-lab.artifact-workbench',
        description: 'Recent files from your current agent session. Local macOS preview release.'
      }
    ]
    for (const sample of incompatibleSamples) {
      expect(checkWindowsPluginMetadata(sample).compatible).toBe(false)
    }
  })

  it('allows cross-platform and Windows-compatible plugins', () => {
    const compatibleSamples = [
      {
        pluginKey: 'rekanara.nvm-manager',
        description: 'Control nvm on macOS, Linux and Windows (nvm-windows) from Orca sidebar.'
      },
      {
        pluginKey: 'gek0v.signature-themes',
        description:
          'Curated dual-mode themes (Material 3, Discord, Raycast) with terminal palettes.'
      },
      {
        pluginKey: 'wilsonliu123.token-pulse',
        description: 'Real-time token usage, generation TPS, live model cost, and quota gauges.'
      },
      {
        pluginKey: 'stablyai.orca-excalidraw',
        description: 'Draw and edit .excalidraw diagrams right in the editor.'
      }
    ]
    for (const sample of compatibleSamples) {
      expect(isWindowsCompatiblePluginMetadata(sample)).toBe(true)
    }
  })

  it('blocks custom plugin scripts calling macOS/Linux-only binaries without win32 fallback', () => {
    expect(checkWindowsPluginSourceCode("execFile('osascript', ['-e', 'beep'])").compatible).toBe(
      false
    )
    expect(
      checkWindowsPluginSourceCode("spawn('systemd-inhibit', ['--what=sleep'])").compatible
    ).toBe(false)
    expect(
      checkWindowsPluginSourceCode(
        "if (process.platform === 'win32') { spawn('powershell') } else { execFile('osascript') }"
      ).compatible
    ).toBe(true)
  })
})
