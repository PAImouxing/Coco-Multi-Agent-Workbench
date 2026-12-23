import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import type { AgentChatPermissionMode } from '../../../../shared/agent-launch/permissions/agent-chat-permission-mode'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { captureNativeChatComposerFocusIntent } from '@/components/native-chat/composer/focus/native-chat-composer-focus-intent'
import {
  reportStructuredAgentCreateDispatched,
  reportStructuredAgentTabOpened
} from '@/lib/agent-session/structured-agent-timing-client'
import { readLocalRuntimeCapabilitiesOrUnknown } from '@/runtime/hosts/capabilities/local-runtime-capabilities'
import { readHostStructuredAgentsForRuntime } from '@/runtime/native-chat/agent-catalogs/host-structured-agents'
import { useAppStore } from '@/store/index'
import {
  DEFAULT_MODEL_SENTINEL,
  normalizeCocoThinkingLevel,
  type CocoAttachedFile,
  type CocoPermissionMode,
  type CocoThinkingLevel
} from './coco-codex-shell-types'
import {
  pickSupportedEffort,
  type CocoAgentComposerCapabilities
} from './coco-composer-capabilities'

export type StructuredLaunchOptionInput = {
  modelId?: string
  thinkingLevel: CocoThinkingLevel
  permissionMode: CocoPermissionMode
  fastMode?: boolean
  capabilities?: CocoAgentComposerCapabilities
}

export function mapThinkingLevelToEffort(level: CocoThinkingLevel): string {
  return normalizeCocoThinkingLevel(level)
}

export function mapCocoPermissionToChatMode(mode: CocoPermissionMode): AgentChatPermissionMode {
  return mode === 'auto' ? 'auto' : 'ask'
}

export function buildStructuredLaunchOptions(
  input: StructuredLaunchOptionInput
): Record<string, string> {
  const options: Record<string, string> = {
    permissionMode: mapCocoPermissionToChatMode(input.permissionMode)
  }
  if (input.capabilities) {
    if (input.capabilities.supportsEffort) {
      const effort = pickSupportedEffort(
        input.thinkingLevel,
        input.capabilities.supportedEfforts,
        input.capabilities.defaultEffort
      )
      if (effort) {
        options.effort = effort
      }
    }
    if (input.fastMode === true && input.capabilities.fastMode.supported) {
      options[input.capabilities.fastMode.optionId] = input.capabilities.fastMode.fastValue
    }
  } else {
    options.effort = mapThinkingLevelToEffort(input.thinkingLevel)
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
  onRestoreDraft?: () => void
}

function handleSettlementFailure(
  callbacks: StructuredChatLaunchCallbacks,
  settlement: { kind: string; error?: unknown },
  cleanup?: () => void
): void {
  if (settlement.kind !== 'failed' && settlement.kind !== 'cancelled') {
    return
  }
  cleanup?.()
  const reason =
    settlement.kind === 'failed' && settlement.error instanceof Error
      ? settlement.error.message
      : undefined
  callbacks.onRestoreDraft?.()
  callbacks.onFallbackTerminal(reason)
}

function isLocalStructuredChatRuntimeReady(tuiAgent: TuiAgent): boolean {
  if (readLocalRuntimeCapabilitiesOrUnknown() === null) {
    return false
  }
  const registered = readHostStructuredAgentsForRuntime(LOCAL_EXECUTION_HOST_ID, null)
  return Boolean(registered?.some((item) => item.agent === tuiAgent))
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

  // 本地运行时能力与注册代理均已就绪时直通 chat，跳过多余准入往返；首启未就绪时省略以保留等待
  const localReady = isLocalStructuredChatRuntimeReady(args.tuiAgent)
  const outcome = launchAgentInNewTabWithOutcome({
    requestId: createNonSecureContextUuid(),
    focusIntent: captureNativeChatComposerFocusIntent(),
    agent: args.tuiAgent,
    ...(localReady ? { requestedSurface: 'chat' as const } : {}),
    preferredSurface: 'chat',
    worktreeId: args.worktreeId,
    prompt: args.prompt,
    promptDelivery: 'auto-submit',
    sessionOptions: args.launchOptions,
    chatSessionOptions: args.launchOptions
  })

  if (!outcome || 'refused' in outcome) {
    args.callbacks.onRestoreDraft?.()
    args.callbacks.onFallbackTerminal(
      outcome && 'refused' in outcome ? outcome.recovery : undefined
    )
    return { started: false, surfaceKind: 'refused' }
  }

  if (outcome.surface.kind === 'local-chat') {
    reportStructuredAgentTabOpened({ agent: args.tuiAgent })
    reportStructuredAgentCreateDispatched({ agent: args.tuiAgent })
    args.callbacks.onBindNativeTab(outcome.surface.tabId)
    args.callbacks.onOpenNativeSurface()
    if ('structuredSettlement' in outcome && outcome.structuredSettlement) {
      void outcome.structuredSettlement.then((settlement) => {
        handleSettlementFailure(args.callbacks, settlement)
      })
    }
    return { started: true, surfaceKind: 'local-chat' }
  }

  if (outcome.surface.kind === 'host-published') {
    reportStructuredAgentCreateDispatched({ agent: args.tuiAgent })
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
      reportStructuredAgentTabOpened({ agent: args.tuiAgent })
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
        handleSettlementFailure(args.callbacks, settlement, cleanup)
      })
    }
    return { started: true, surfaceKind: 'host-published' }
  }

  args.callbacks.onFallbackTerminal('当前代理原生对话未就绪，请检查 CLI 安装或登录状态')
  return { started: true, surfaceKind: 'local-terminal' }
}

export {
  buildGeminiCliSetupCommand,
  dispatchCustomCliPtyInput,
  resumeVaultSessionInNativeChat
} from './coco-pty-dispatch'
