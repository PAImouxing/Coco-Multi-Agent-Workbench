export type BuiltinCliSpec = {
  cliId: string
  commands: readonly string[]
  label: string
  protocol: 'headless' | 'acp'
  acpArgs?: readonly string[]
  modeNote: string
}

/**
 * 本机官方与开源 CLI 声明式注册表。
 * 仅在 `resolveExecutableCommand` 实测命中的电脑上展示，零假设新用户预装任何工具，
 * 严守 2026 防封 ToS（仅原样拉起官方本机 CLI 与公开 ACP stdio 协议）。
 */
export const BUILTIN_PIPELINE_CLIS: readonly BuiltinCliSpec[] = [
  {
    cliId: 'claude',
    commands: ['claude'],
    label: 'Claude Code CLI',
    protocol: 'headless',
    modeNote: '本机 CLI · 无头单次（支持 plan 只读 / 隔离写码）'
  },
  {
    cliId: 'codex',
    commands: ['codex'],
    label: 'Codex CLI',
    protocol: 'headless',
    modeNote: '本机 CLI · 无头单次（codex exec --ephemeral）'
  },
  {
    cliId: 'antigravity',
    commands: ['agy'],
    label: 'Antigravity (agy) CLI',
    protocol: 'headless',
    modeNote: '本机 CLI · 无头单次（agy -p）'
  },
  {
    cliId: 'gemini',
    commands: ['gemini'],
    label: 'Gemini CLI',
    protocol: 'acp',
    acpArgs: ['--acp'],
    modeNote: '本机 CLI · 标准 ACP 协议（gemini --acp）'
  },
  {
    cliId: 'qwen-code',
    commands: ['qwen'],
    label: 'Qwen Code（通义千问）',
    protocol: 'acp',
    acpArgs: ['--acp'],
    modeNote: '本机 CLI · 标准 ACP 协议（qwen --acp）'
  },
  {
    cliId: 'kimi',
    commands: ['kimi'],
    label: 'Kimi Code（月之暗面）',
    protocol: 'acp',
    acpArgs: ['acp'],
    modeNote: '本机 CLI · 标准 ACP 协议（kimi acp）'
  },
  {
    cliId: 'deepseek-harness',
    commands: ['dsh'],
    label: 'DeepSeek Harness',
    protocol: 'acp',
    acpArgs: ['--profile', 'acp'],
    modeNote: '本机 CLI · 标准 ACP 协议（dsh --profile acp）'
  },
  {
    cliId: 'codebuddy',
    commands: ['codebuddy', 'cbc'],
    label: 'CodeBuddy（腾讯）',
    protocol: 'acp',
    acpArgs: ['--acp'],
    modeNote: '本机 CLI · 标准 ACP 协议（codebuddy --acp）'
  },
  {
    cliId: 'minimax',
    commands: ['mcode'],
    label: 'MiniMax Code',
    protocol: 'acp',
    acpArgs: ['acp'],
    modeNote: '本机 CLI · 标准 ACP 协议（mcode acp）'
  },
  {
    cliId: 'opencode',
    commands: ['opencode'],
    label: 'OpenCode CLI',
    protocol: 'acp',
    acpArgs: ['acp'],
    modeNote: '本机 CLI · 标准 ACP 协议（opencode acp）'
  },
  {
    cliId: 'grok',
    commands: ['grok'],
    label: 'Grok Build CLI',
    protocol: 'acp',
    acpArgs: ['agent', 'stdio'],
    modeNote: '本机 CLI · 标准 ACP 协议（grok agent stdio）'
  },
  {
    cliId: 'hermes',
    commands: ['hermes'],
    label: 'Hermes Agent CLI',
    protocol: 'acp',
    acpArgs: ['acp'],
    modeNote: '本机 CLI · 标准 ACP 协议（hermes acp）'
  },
  {
    cliId: 'pi',
    commands: ['pi-acp'],
    label: 'pi (pi-acp)',
    protocol: 'acp',
    acpArgs: [],
    modeNote: '本机 CLI · 标准 ACP 协议（pi-acp）'
  },
  {
    cliId: 'aider',
    commands: ['aider'],
    label: 'Aider CLI',
    protocol: 'headless',
    modeNote: '本机 CLI · 无头单次'
  }
]
