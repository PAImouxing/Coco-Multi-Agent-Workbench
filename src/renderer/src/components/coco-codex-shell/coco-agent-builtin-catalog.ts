import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import {
  TUI_AGENT_CONFIG,
  getTuiAgentLaunchCommand
} from '../../../../shared/agent-launch/catalog/tui-agent-config'
import {
  ALL_TUI_AGENTS,
  tuiAgentDisplayName
} from '../../../../shared/agent-launch/catalog/tui-agent-display-names'
import { TUI_AGENT_AUTO_PICK_ORDER } from '../../../../shared/agent-launch/catalog/tui-agent-selection'
import type { CocoAgentEntry } from './coco-codex-shell-types'

export const DEFAULT_MODEL_SENTINEL = '__cli_default__'
export const GEMINI_DESKTOP_AGENT_ID = 'gemini-web' as const
export const LEGACY_GEMINI_DESKTOP_AGENT_ID = 'gemini-desktop' as const
export const GEMINI_WEB_AGENT_ID = GEMINI_DESKTOP_AGENT_ID

export type CocoBuiltinAgentId = TuiAgent | typeof GEMINI_DESKTOP_AGENT_ID

export function isGeminiDesktopAgentId(id: string | null | undefined): boolean {
  const clean = (id ?? '').trim()
  return clean === GEMINI_DESKTOP_AGENT_ID || clean === LEGACY_GEMINI_DESKTOP_AGENT_ID
}

export const GEMINI_DESKTOP_BUILTIN_AGENT: CocoAgentEntry = {
  id: GEMINI_DESKTOP_AGENT_ID,
  name: 'Gemini 网页端',
  kind: 'desktop',
  iconKind: 'gemini',
  commandOrUrl: 'https://gemini.google.com/app',
  description: '官方 Gemini 网页隔离通道（常驻低频人工桥接 · 零抢焦）',
  builtIn: true,
  defaultModel: '跟随网页端当前模型'
}

const makeBuiltinEntry = (
  id: 'claude' | 'codex' | 'antigravity' | 'gemini',
  name: string,
  commandOrUrl: string
): CocoAgentEntry => ({
  id,
  name,
  kind: 'cli',
  iconKind: id,
  commandOrUrl,
  builtIn: true,
  defaultModel: DEFAULT_MODEL_SENTINEL
})

export const BUILTIN_COCO_AGENTS: CocoAgentEntry[] = [
  makeBuiltinEntry('claude', 'Claude Code', 'claude'),
  makeBuiltinEntry('codex', 'Codex', 'codex'),
  makeBuiltinEntry('antigravity', 'Antigravity', 'agy -p'),
  makeBuiltinEntry('gemini', 'Gemini', 'gemini')
]

export const LEGACY_DEFAULT_BUILTIN_AGENT_IDS: readonly TuiAgent[] = [
  'claude',
  'codex',
  'antigravity',
  'gemini'
] as const

const CORE_BUILTIN_MAP = new Map<string, CocoAgentEntry>(
  BUILTIN_COCO_AGENTS.map((agent) => [agent.id, agent])
)

export function resolveCocoPlatform(userAgent?: string): NodeJS.Platform {
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  if (/mac/i.test(ua)) {
    return 'darwin'
  }
  if (/linux/i.test(ua)) {
    return 'linux'
  }
  return 'win32'
}

export function isBuiltinAgentSupportedOnPlatform(
  id: CocoBuiltinAgentId,
  platform: NodeJS.Platform = resolveCocoPlatform()
): boolean {
  if (id === GEMINI_DESKTOP_AGENT_ID) {
    return platform === 'win32'
  }
  const unsupported = TUI_AGENT_CONFIG[id].detectUnsupportedRuntimes
  return !unsupported || !unsupported.includes(platform)
}

/** 枚举当前平台可探测的全部内置代理（Windows 精确 44 个），核心 4 项置前，其余按稳定顺序排列。 */
export function listSupportedBuiltinTuiAgents(
  platform: NodeJS.Platform = resolveCocoPlatform()
): TuiAgent[] {
  const ordered: TuiAgent[] = []
  const seen = new Set<TuiAgent>()
  const appendIfSupported = (id: TuiAgent): void => {
    if (seen.has(id) || !isBuiltinAgentSupportedOnPlatform(id, platform)) {
      return
    }
    seen.add(id)
    ordered.push(id)
  }

  for (const id of LEGACY_DEFAULT_BUILTIN_AGENT_IDS) {
    appendIfSupported(id)
  }
  for (const id of TUI_AGENT_AUTO_PICK_ORDER) {
    appendIfSupported(id)
  }
  for (const id of ALL_TUI_AGENTS) {
    appendIfSupported(id)
  }
  return ordered
}

/** 枚举用于本机代理库与首启检测的内置代理：Windows 纳入独立「Gemini 桌面端」，并排除已下线的旧 Gemini CLI。 */
export function listSupportedBuiltinCatalogAgents(
  platform: NodeJS.Platform = resolveCocoPlatform()
): CocoBuiltinAgentId[] {
  const tuiList = listSupportedBuiltinTuiAgents(platform).filter((id) => id !== 'gemini')
  if (platform !== 'win32') {
    return tuiList
  }
  const insertAt = tuiList.indexOf('antigravity')
  if (insertAt !== -1) {
    return [
      ...tuiList.slice(0, insertAt + 1),
      GEMINI_DESKTOP_AGENT_ID,
      ...tuiList.slice(insertAt + 1)
    ]
  }
  return [GEMINI_DESKTOP_AGENT_ID, ...tuiList]
}

export function describeBuiltinCocoAgentProtocol(
  id: CocoBuiltinAgentId,
  isStructuredCapable: boolean
): string {
  if (id === GEMINI_DESKTOP_AGENT_ID) {
    return '官方网页隔离通道'
  }
  if (id === 'codex') {
    return '原生 App Server'
  }
  if (id === 'claude') {
    return '原生 Control'
  }
  return isStructuredCapable ? '原生 ACP' : '终端 PTY'
}

export function buildBuiltinCocoAgentEntry(
  id: CocoBuiltinAgentId,
  platform: NodeJS.Platform = resolveCocoPlatform()
): CocoAgentEntry {
  if (id === GEMINI_DESKTOP_AGENT_ID) {
    return GEMINI_DESKTOP_BUILTIN_AGENT
  }
  const core = CORE_BUILTIN_MAP.get(id)
  if (core) {
    return core
  }
  const cfg = TUI_AGENT_CONFIG[id]
  const displayName = tuiAgentDisplayName(id) ?? id
  return {
    id,
    name: displayName,
    kind: 'cli',
    iconKind: 'custom',
    commandOrUrl: getTuiAgentLaunchCommand(cfg, platform),
    description: `${displayName} CLI`,
    builtIn: true,
    defaultModel: DEFAULT_MODEL_SENTINEL
  }
}
