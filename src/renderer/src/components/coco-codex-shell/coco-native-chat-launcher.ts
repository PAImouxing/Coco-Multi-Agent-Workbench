import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { adoptsCliConversations } from '../../../../shared/agent-session/view/structured-agent-cli-conversation-adoption'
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

export {
  isStructuredChatCapableAgent,
  resolveTuiAgentForCocoEntry
} from './coco-agent-capability-routing'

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
  const existingTabIds = new Set(
    (useAppStore.getState().unifiedTabsByWorktree[args.worktreeId] ?? [])
      .filter((tab) => tab.contentType === 'agent-session')
      .map((tab) => tab.id)
  )

  // 不传 requestedSurface，避免首启能力尚未回传时短路跳过 awaitStructuredRouteHostAnswer
  const outcome = launchAgentInNewTabWithOutcome({
    requestId: createNonSecureContextUuid(),
    focusIntent: captureNativeChatComposerFocusIntent(),
    agent: args.tuiAgent,
    preferredSurface: 'chat',
    worktreeId: args.worktreeId,
    prompt: args.prompt,
    promptDelivery: 'auto-submit',
    sessionOptions: args.launchOptions,
    chatSessionOptions: args.launchOptions
  })

  if (!outcome || 'refused' in outcome) {
    args.callbacks.onFallbackTerminal(
      outcome && 'refused' in outcome ? outcome.recovery : undefined
    )
    return { started: false, surfaceKind: 'refused' }
  }

  if (outcome.surface.kind === 'local-chat') {
    args.callbacks.onBindNativeTab(outcome.surface.tabId)
    args.callbacks.onOpenNativeSurface()
    return { started: true, surfaceKind: 'local-chat' }
  }

  if (outcome.surface.kind === 'host-published') {
    args.callbacks.onOpenNativeSurface()
    let bound = false
    let unsubscribe: (() => void) | null = null
    let timer: ReturnType<typeof globalThis.setTimeout> | null = null

    const cleanup = (): void => {
      if (timer !== null) {
        globalThis.clearTimeout(timer)
        timer = null
      }
      if (unsubscribe) {
        unsubscribe()
        unsubscribe = null
      }
    }
    const bindOnce = (tabId: string): void => {
      if (bound) {
        return
      }
      bound = true
      cleanup()
      args.callbacks.onBindNativeTab(tabId)
    }
    const findNewAgentTab = (
      tabs: readonly { id: string; contentType: string; agentSessionAgent?: string }[]
    ) =>
      tabs.find(
        (tab) =>
          tab.contentType === 'agent-session' &&
          tab.agentSessionAgent === args.tuiAgent &&
          !existingTabIds.has(tab.id)
      )

    const immediate = findNewAgentTab(
      useAppStore.getState().unifiedTabsByWorktree[args.worktreeId] ?? []
    )
    if (immediate) {
      bindOnce(immediate.id)
    } else {
      unsubscribe = useAppStore.subscribe((state) => {
        const matched = findNewAgentTab(state.unifiedTabsByWorktree[args.worktreeId] ?? [])
        if (matched) {
          bindOnce(matched.id)
        }
      })
      timer = globalThis.setTimeout(cleanup, 15_000)
    }

    if ('structuredSettlement' in outcome && outcome.structuredSettlement) {
      void outcome.structuredSettlement.then((settlement) => {
        if (settlement.kind === 'structured' && settlement.sessionId) {
          if (!bound) {
            const tabs = useAppStore.getState().unifiedTabsByWorktree[args.worktreeId] ?? []
            const matched = tabs.find(
              (tab) => tab.contentType === 'agent-session' && tab.entityId === settlement.sessionId
            )
            if (matched) {
              bindOnce(matched.id)
              return
            }
          }
          cleanup()
          return
        }
        if (settlement.kind === 'failed' || settlement.kind === 'cancelled') {
          cleanup()
          const reason =
            settlement.kind === 'failed' && settlement.error instanceof Error
              ? settlement.error.message
              : undefined
          args.callbacks.onFallbackTerminal(reason)
        }
      })
    }
    return { started: true, surfaceKind: 'host-published' }
  }

  args.callbacks.onFallbackTerminal('当前代理原生对话未就绪，请检查 CLI 安装或登录状态')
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
 * Clean-Windows-safe PowerShell one-liner: use `.cmd` shims to bypass default Restricted `.ps1`
 * ExecutionPolicy, install Node.js LTS via winget if npm is missing, then install `@google/gemini-cli`.
 */
export function buildGeminiCliSetupCommand(): string {
  return [
    'if (Get-Command gemini.cmd -ErrorAction SilentlyContinue) { gemini.cmd; return }',
    'if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {',
    '  if (Get-Command winget -ErrorAction SilentlyContinue) {',
    "    Write-Host '未检测到 Node.js，正在通过 winget 安装 Node.js LTS…'",
    '    winget install OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements',
    "    $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')",
    "  } else { Write-Host '请先安装 Node.js 20+ (https://nodejs.org/) 后重试'; return }",
    '}',
    "if (Get-Command npm.cmd -ErrorAction SilentlyContinue) { npm.cmd install -g @google/gemini-cli; gemini.cmd } else { Write-Host 'Node.js 已安装，请重启 Coco 后再次点击一键安装' }"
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
