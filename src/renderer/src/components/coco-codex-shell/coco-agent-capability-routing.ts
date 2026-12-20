import { useEffect, useMemo } from 'react'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { isTuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import { readHostStructuredAgentsForRuntime } from '@/runtime/native-chat/agent-catalogs/host-structured-agents'
import { useAppStore } from '@/store/index'
import {
  getVisibleCocoAgents,
  isGeminiDesktopAgentId,
  type CocoBuiltinAgentId
} from './coco-agent-catalog'
import { useCocoApiTokensStore } from './coco-api-tokens-client'
import type { CocoAgentEntry } from './coco-codex-shell-types'
import { useCocoCodexShellStore } from './coco-codex-shell-store'

const KNOWN_STRUCTURED_CHAT_AGENTS = new Set<TuiAgent>([
  'claude',
  'codex',
  'antigravity',
  'gemini',
  'grok',
  'opencode',
  'opencode2',
  'omp',
  'copilot',
  'kimi',
  'cursor',
  'hermes',
  'kiro',
  'goose',
  'aug',
  'kilo',
  'mimo-code',
  'droid',
  'qwen-code',
  'cline',
  'devin',
  'codebuddy'
])

/** 统一能力真源：优先采用本地运行时注册表，未加载时回退到内置 22 个原生结构化聊天代理集合。 */
export function isStructuredChatCapableAgent(agent: CocoBuiltinAgentId | TuiAgent): boolean {
  if (isGeminiDesktopAgentId(agent) || !isTuiAgent(agent)) {
    return false
  }
  const registered = readHostStructuredAgentsForRuntime('local', null)
  if (registered?.some((item) => item.agent === agent)) {
    return true
  }
  return KNOWN_STRUCTURED_CHAT_AGENTS.has(agent)
}

export function resolveTuiAgentForCocoEntry(agent: CocoAgentEntry): TuiAgent | null {
  if (agent.kind === 'web' || agent.kind === 'api' || agent.kind === 'desktop') {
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

/** 主页发消息分流：仅按代理能力决定走原生聊天、真 PTY 终端或内置网页，不被 agentDefaultSurface 劫持。 */
export function resolveCocoPromptDispatchMode(
  agent: CocoAgentEntry
): 'web' | 'api-direct' | 'structured-chat' | 'terminal-pty' {
  if (agent.kind === 'web') {
    return 'web'
  }
  if (agent.kind === 'api') {
    return 'api-direct'
  }
  const tuiAgent = resolveTuiAgentForCocoEntry(agent)
  return tuiAgent && isStructuredChatCapableAgent(tuiAgent) ? 'structured-chat' : 'terminal-pty'
}

export function useCocoVisibleAgents(): CocoAgentEntry[] {
  const addedBuiltinAgentIds = useCocoCodexShellStore((s) => s.addedBuiltinAgentIds)
  const addedApiTokenIds = useCocoCodexShellStore((s) => s.addedApiTokenIds)
  const customAgents = useCocoCodexShellStore((s) => s.customAgents)
  const disabledTuiAgents = useAppStore((s) => s.settings?.disabledTuiAgents)
  const apiTokens = useCocoApiTokensStore((s) => s.tokens)

  useEffect(() => {
    void useCocoApiTokensStore.getState().ensureLoaded()
  }, [])

  return useMemo(
    () =>
      getVisibleCocoAgents({
        addedBuiltinAgentIds,
        addedApiTokenIds,
        apiTokens,
        customAgents,
        disabledTuiAgents
      }),
    [addedBuiltinAgentIds, addedApiTokenIds, apiTokens, customAgents, disabledTuiAgents]
  )
}
