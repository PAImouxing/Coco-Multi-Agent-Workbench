import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { adoptsCliConversations } from '../../../../shared/agent-session/view/structured-agent-cli-conversation-adoption'
import type { TerminalInputKind } from '../../../../shared/terminal/input/terminal-input-kind'
import { resumeAiVaultSessionInNewChat } from '@/components/right-sidebar/ai-vault/session-actions/ai-vault-session-resume-in-chat-launch'
import { useAppStore } from '@/store/index'
import { useCocoCodexShellStore, type CocoRecentSession } from './coco-codex-shell-store'
import { buildSafeCliCommand, type CocoAgentEntry } from './coco-codex-shell-types'

const CUSTOM_CLI_PTY_READY_TIMEOUT_MS = 2_500

export function dispatchCustomCliPtyInput(args: {
  getTabs: () => { id: string; ptyId?: string | null }[]
  tabId: string
  agent: CocoAgentEntry
  prompt: string
  alreadyStarted: boolean
  writePty?: (ptyId: string, data: string, source: TerminalInputKind) => void
  onDelivered?: () => void
  subscribeTabs?: (listener: () => void) => () => void
  isStillActive?: () => boolean
  timeoutMs?: number
}): () => void {
  const writer =
    args.writePty ?? ((ptyId, data, source) => window.api.pty.write(ptyId, data, source))
  // 首次启动敲 CLI 启动命令；后续多轮直接送正文 stdin，避免反复重敲启动命令
  const payload = args.alreadyStarted
    ? args.prompt.replace(/\r?\n/g, ' ')
    : buildSafeCliCommand(args.agent, args.prompt)
  const source: TerminalInputKind = args.alreadyStarted ? 'driving' : 'launch'

  let settled = false
  let unsubscribe: (() => void) | null = null
  let timer: ReturnType<typeof globalThis.setTimeout> | null = null

  const cleanup = (): void => {
    if (settled) {
      return
    }
    settled = true
    if (timer !== null) {
      globalThis.clearTimeout(timer)
      timer = null
    }
    if (unsubscribe) {
      unsubscribe()
      unsubscribe = null
    }
  }

  const attemptWrite = (): boolean => {
    if (settled) {
      return true
    }
    if (args.isStillActive && !args.isStillActive()) {
      cleanup()
      return true
    }
    const target = args.getTabs().find((t) => t.id === args.tabId)
    if (!target?.ptyId) {
      return false
    }
    cleanup()
    writer(target.ptyId, `${payload}\r`, source)
    args.onDelivered?.()
    return true
  }

  if (attemptWrite()) {
    return cleanup
  }

  // Why: subscribe to store state changes so PTY input fires the millisecond ptyId attaches instead of polling every 250ms.
  const subscribe =
    args.subscribeTabs ?? ((listener: () => void) => useAppStore.subscribe(() => listener()))
  unsubscribe = subscribe(() => {
    attemptWrite()
  })
  const timeoutMs = args.timeoutMs ?? CUSTOM_CLI_PTY_READY_TIMEOUT_MS
  timer = globalThis.setTimeout(cleanup, timeoutMs)
  return cleanup
}

export function dispatchActiveSessionPtyInput(args: {
  worktreeId: string
  tabId: string
  agent: CocoAgentEntry
  prompt: string
  session: CocoRecentSession
  alreadyStarted: boolean
}): () => void {
  const isStillActive = (): boolean =>
    useAppStore.getState().activeWorktreeId === args.worktreeId &&
    useCocoCodexShellStore.getState().activeSessionId === args.session.id &&
    useCocoCodexShellStore.getState().activeAgentId === args.agent.id
  return dispatchCustomCliPtyInput({
    getTabs: () =>
      isStillActive() ? (useAppStore.getState().tabsByWorktree[args.worktreeId] ?? []) : [],
    tabId: args.tabId,
    agent: args.agent,
    prompt: args.prompt,
    alreadyStarted: args.alreadyStarted,
    isStillActive,
    subscribeTabs: (listener) => {
      const unsubApp = useAppStore.subscribe(() => listener())
      const unsubShell = useCocoCodexShellStore.subscribe(() => listener())
      return () => {
        unsubApp()
        unsubShell()
      }
    },
    onDelivered: () => {
      useCocoCodexShellStore.getState().markSessionPtyStarted(args.session.id)
    }
  })
}

export function dispatchRawPtyCommandWhenReady(args: {
  worktreeId: string
  tabId: string
  command: string
}): () => void {
  let settled = false
  let unsub: (() => void) | null = null
  let timer: ReturnType<typeof globalThis.setTimeout> | null = null
  const cleanup = (): void => {
    if (settled) {
      return
    }
    settled = true
    if (timer !== null) {
      globalThis.clearTimeout(timer)
      timer = null
    }
    unsub?.()
    unsub = null
  }
  const attempt = (): boolean => {
    const target = (useAppStore.getState().tabsByWorktree[args.worktreeId] ?? []).find(
      (t) => t.id === args.tabId
    )
    if (!target?.ptyId) {
      return false
    }
    cleanup()
    window.api.pty.write(target.ptyId, `${args.command}\r`, 'launch')
    return true
  }
  if (!attempt()) {
    unsub = useAppStore.subscribe(() => {
      attempt()
    })
    timer = globalThis.setTimeout(cleanup, 3_000)
  }
  return cleanup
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
