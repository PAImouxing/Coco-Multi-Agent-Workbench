import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { adoptsCliConversations } from '../../../../shared/agent-session/view/structured-agent-cli-conversation-adoption'
import { isTuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import type { AgentChatPermissionMode } from '../../../../shared/agent-launch/permissions/agent-chat-permission-mode'
import type { TerminalInputKind } from '../../../../shared/terminal/input/terminal-input-kind'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { captureNativeChatComposerFocusIntent } from '@/components/native-chat/composer/focus/native-chat-composer-focus-intent'
import { resumeAiVaultSessionInNewChat } from '@/components/right-sidebar/ai-vault/session-actions/ai-vault-session-resume-in-chat-launch'
import { useAppStore } from '@/store/index'
import {
  DEFAULT_MODEL_SENTINEL,
  buildSafeCliCommand,
  type CocoAgentEntry,
  type CocoAttachedFile,
  type CocoPermissionMode,
  type CocoThinkingLevel
} from './coco-codex-shell-types'

export type StructuredLaunchOptionInput = {
  modelId?: string
  thinkingLevel: CocoThinkingLevel
  permissionMode: CocoPermissionMode
}

export function mapThinkingLevelToEffort(level: CocoThinkingLevel): 'low' | 'medium' | 'high' {
  if (level === '低') {
    return 'low'
  }
  if (level === '高') {
    return 'high'
  }
  return 'medium'
}

export function mapCocoPermissionToChatMode(mode: CocoPermissionMode): AgentChatPermissionMode {
  return mode === 'auto' ? 'auto' : 'ask'
}

export function buildStructuredLaunchOptions(
  input: StructuredLaunchOptionInput
): Record<string, string> {
  const options: Record<string, string> = {
    effort: mapThinkingLevelToEffort(input.thinkingLevel),
    permissionMode: mapCocoPermissionToChatMode(input.permissionMode)
  }
  const cleanModel = input.modelId?.trim() ?? ''
  if (cleanModel && cleanModel !== DEFAULT_MODEL_SENTINEL) {
    options.model = cleanModel
  }
  return options
}

export function resolveTuiAgentForCocoEntry(agent: CocoAgentEntry): TuiAgent | null {
  if (agent.kind === 'web') {
    return null
  }
  if (isTuiAgent(agent.id)) {
    return agent.id
  }
  const cmdFirstToken = (agent.commandOrUrl ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? ''
  if (cmdFirstToken === 'agy') {
    return 'antigravity'
  }
  if (isTuiAgent(cmdFirstToken)) {
    return cmdFirstToken
  }
  return null
}

export function resolveAttachedFileEntry(
  file: File,
  getPathForFile?: (target: File) => string
): CocoAttachedFile {
  let resolvedPath = ''
  try {
    resolvedPath = getPathForFile ? getPathForFile(file).trim() : ''
  } catch {
    resolvedPath = ''
  }
  return {
    name: file.name,
    path: resolvedPath || file.name,
    hasAbsolutePath: Boolean(resolvedPath)
  }
}

export function formatPromptWithAttachments(
  prompt: string,
  attachments: readonly CocoAttachedFile[]
): string {
  const clean = prompt.trim()
  if (attachments.length === 0) {
    return clean
  }
  const refs = attachments.map((item) => `@"${item.path}"`).join(' ')
  return `${refs}\n${clean}`
}

export function normalizeValidHttpUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) {
    return null
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(withScheme)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    return parsed.toString()
  } catch {
    return null
  }
}

export type StructuredChatLaunchCallbacks = {
  onBindNativeTab: (tabId: string) => void
  onOpenNativeSurface: () => void
  onFallbackTerminal: (reason?: string) => void
}

export function launchStructuredChatForCoco(args: {
  tuiAgent: TuiAgent
  worktreeId: string
  prompt: string
  launchOptions: Record<string, string>
  callbacks: StructuredChatLaunchCallbacks
}): {
  started: boolean
  surfaceKind: 'local-chat' | 'host-published' | 'local-terminal' | 'refused'
} {
  const outcome = launchAgentInNewTabWithOutcome({
    requestId: createNonSecureContextUuid(),
    focusIntent: captureNativeChatComposerFocusIntent(),
    agent: args.tuiAgent,
    requestedSurface: 'chat',
    preferredSurface: 'chat',
    worktreeId: args.worktreeId,
    prompt: args.prompt,
    promptDelivery: 'auto-submit',
    sessionOptions: args.launchOptions,
    chatSessionOptions: args.launchOptions
  })

  if (!outcome || 'refused' in outcome) {
    args.callbacks.onFallbackTerminal()
    return { started: false, surfaceKind: 'refused' }
  }

  if (outcome.surface.kind === 'local-chat') {
    args.callbacks.onBindNativeTab(outcome.surface.tabId)
    args.callbacks.onOpenNativeSurface()
    return { started: true, surfaceKind: 'local-chat' }
  }

  if (outcome.surface.kind === 'host-published') {
    args.callbacks.onOpenNativeSurface()
    if ('structuredSettlement' in outcome && outcome.structuredSettlement) {
      void outcome.structuredSettlement.then((settlement) => {
        if (settlement.kind === 'structured' && settlement.sessionId) {
          const tabs = useAppStore.getState().unifiedTabsByWorktree[args.worktreeId] ?? []
          const matched = tabs.find(
            (tab) => tab.contentType === 'agent-session' && tab.entityId === settlement.sessionId
          )
          if (matched) {
            args.callbacks.onBindNativeTab(matched.id)
          }
        }
      })
    }
    return { started: true, surfaceKind: 'host-published' }
  }

  args.callbacks.onOpenNativeSurface()
  return { started: true, surfaceKind: 'local-terminal' }
}

export function dispatchCustomCliPtyInput(args: {
  getTabs: () => { id: string; ptyId?: string | null }[]
  tabId: string
  agent: CocoAgentEntry
  prompt: string
  alreadyStarted: boolean
  writePty?: (ptyId: string, data: string, source: TerminalInputKind) => void
  onDelivered?: () => void
}): void {
  const writer =
    args.writePty ?? ((ptyId, data, source) => window.api.pty.write(ptyId, data, source))
  // 首次启动敲 CLI 启动命令；后续多轮直接送正文 stdin，避免反复重敲启动命令
  const payload = args.alreadyStarted
    ? args.prompt.replace(/\r?\n/g, ' ')
    : buildSafeCliCommand(args.agent, args.prompt)
  const source: TerminalInputKind = args.alreadyStarted ? 'driving' : 'launch'

  const tryWrite = (attempt: number): void => {
    const target = args.getTabs().find((t) => t.id === args.tabId)
    if (target?.ptyId) {
      writer(target.ptyId, `${payload}\r`, source)
      args.onDelivered?.()
      return
    }
    if (attempt < 10) {
      window.setTimeout(() => tryWrite(attempt + 1), 250)
    }
  }
  tryWrite(0)
}

/**
 * Clean-Windows-safe PowerShell one-liner: install Node.js LTS via winget if npm is missing,
 * then install `@google/gemini-cli` and launch `gemini` for browser OAuth sign-in.
 */
export function buildGeminiCliSetupCommand(): string {
  return [
    'if (Get-Command gemini -ErrorAction SilentlyContinue) { gemini; return }',
    'if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {',
    '  if (Get-Command winget -ErrorAction SilentlyContinue) {',
    "    Write-Host '未检测到 Node.js，正在通过 winget 安装 Node.js LTS…'",
    '    winget install OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements',
    "    $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')",
    "  } else { Write-Host '请先安装 Node.js 20+ (https://nodejs.org/) 后重试'; return }",
    '}',
    "if (Get-Command npm -ErrorAction SilentlyContinue) { npm install -g @google/gemini-cli; gemini } else { Write-Host 'Node.js 已安装，请重启 Coco 后再次点击一键安装' }"
  ].join('; ')
}

export async function resumeVaultSessionInNativeChat(
  vaultSession: AiVaultSession,
  worktreeId: string
): Promise<string | null> {
  if (!adoptsCliConversations(vaultSession.agent)) {
    return 'terminal-only'
  }
  const agent = vaultSession.agent
  return new Promise((accept, reject) => {
    void resumeAiVaultSessionInNewChat(
      vaultSession,
      agent,
      worktreeId,
      createNonSecureContextUuid(),
      undefined,
      (settlement) => accept(settlement?.kind === 'structured' ? settlement.sessionId : null)
    ).catch(reject)
  })
}
