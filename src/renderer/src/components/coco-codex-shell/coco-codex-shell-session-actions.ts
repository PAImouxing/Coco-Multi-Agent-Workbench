import type { StoreApi } from 'zustand'
import { discardApiDirectChat } from './use-coco-api-direct-chat'
import {
  DEFAULT_MODEL_SENTINEL,
  persistShellSnapshot as persistSnapshot,
  type CocoCodexShellState,
  type CocoRecentSession
} from './coco-codex-shell-types'
import {
  applyArchiveVaultSession,
  applyDeleteSession,
  applyHideVaultSessions,
  applyOpenVaultSession,
  filterVaultSessionsById
} from './coco-vault-session-actions'
import {
  findActiveGeminiApiToken,
  normalizeCocoGeminiChannel,
  sanitizeGeminiDesktopBridgeConsent
} from './coco-gemini-channels'
import { useCocoApiTokensStore } from './coco-api-tokens-client'

type ShellSetState = StoreApi<CocoCodexShellState>['setState']
type ShellGetState = StoreApi<CocoCodexShellState>['getState']

type CocoShellSessionActionKeys =
  | 'createSession'
  | 'openVaultSession'
  | 'archiveVaultSession'
  | 'hideVaultSessions'
  | 'setShowExternalVaultHistory'
  | 'toggleExternalVaultHistory'
  | 'selectSession'
  | 'renameSession'
  | 'archiveSession'
  | 'restoreSession'
  | 'deleteSession'
  | 'removeVaultSessionById'
  | 'bindSessionNativeTab'
  | 'bindSessionPtyTab'
  | 'bindSessionApiFingerprint'
  | 'markSessionPtyStarted'
  | 'setGeminiChannel'
  | 'setGeminiDesktopBridgeConsent'

const persist = (fn: () => void, get: ShellGetState): void => {
  fn()
  persistSnapshot(get())
}

let nextSessionSeq = 0

const patchRecentSession = (
  sessions: readonly CocoRecentSession[],
  sessionId: string,
  patch: Partial<CocoRecentSession>
): CocoRecentSession[] => sessions.map((i) => (i.id === sessionId ? { ...i, ...patch } : i))

export function createCocoShellSessionActions(
  set: ShellSetState,
  get: ShellGetState
): Pick<CocoCodexShellState, CocoShellSessionActionKeys> {
  return {
    createSession: (input) => {
      const state = get()
      const agentId = state.activeAgentId
      const inheritedModel =
        input?.modelId?.trim() || state.selectedModelByAgent[agentId] || DEFAULT_MODEL_SENTINEL
      const geminiAccountRef =
        agentId === 'gemini'
          ? state.geminiChannel === 'api'
            ? (() => {
                const tok = findActiveGeminiApiToken(useCocoApiTokensStore.getState().tokens)
                return tok ? `api:${tok.id}` : undefined
              })()
            : state.geminiChannel === 'cli'
              ? 'cli:local'
              : 'desktop-bridge:local'
          : undefined
      const session: CocoRecentSession = {
        id: `session-${Date.now()}-${++nextSessionSeq}`,
        title: input?.title?.trim() || '新对话',
        agentId,
        modelId: inheritedModel,
        ...(agentId === 'gemini' ? { geminiChannel: state.geminiChannel } : {}),
        ...(geminiAccountRef ? { geminiAccountRef } : {}),
        worktreeId: input?.worktreeId,
        branch: input?.branch,
        updatedAt: Date.now()
      }
      set((s) => ({
        recentSessions: [session, ...s.recentSessions].slice(0, 40),
        activeSessionId: session.id,
        activeSection: 'chat',
        activeDrawer: null
      }))
      persistSnapshot(get())
      return session
    },
    openVaultSession: (vaultSession, mappedAgentId) => {
      set(() => applyOpenVaultSession(vaultSession, mappedAgentId))
      persistSnapshot(get())
    },
    archiveVaultSession: (vaultSession, mappedAgentId, label) => {
      set((s) =>
        applyArchiveVaultSession(
          s.recentSessions,
          s.activeSessionId,
          s.activeDrawer,
          vaultSession,
          mappedAgentId,
          label
        )
      )
      persistSnapshot(get())
    },
    hideVaultSessions: (keys) => {
      const next = applyHideVaultSessions(
        get().hiddenVaultKeys,
        get().vaultSessions,
        get().activeSessionId,
        get().activeDrawer,
        keys
      )
      if (!next) {
        return
      }
      set(next)
      persistSnapshot(get())
    },
    setShowExternalVaultHistory: (show) =>
      persist(() => set({ showExternalVaultHistory: show }), get),
    toggleExternalVaultHistory: () =>
      persist(() => set((s) => ({ showExternalVaultHistory: !s.showExternalVaultHistory })), get),
    selectSession: (sessionId) => {
      const found = get().recentSessions.find((item) => item.id === sessionId)
      set((s) => ({
        activeSessionId: sessionId,
        activeSection: 'chat',
        activeAgentId: found ? found.agentId : s.activeAgentId
      }))
      persistSnapshot(get())
    },
    renameSession: (sessionId, title) => {
      const clean = title.trim()
      if (!clean) {
        return
      }
      persist(
        () =>
          set((s) => ({
            recentSessions: patchRecentSession(s.recentSessions, sessionId, { title: clean })
          })),
        get
      )
    },
    archiveSession: (sessionId) =>
      persist(
        () =>
          set((s) => ({
            recentSessions: patchRecentSession(s.recentSessions, sessionId, { archived: true }),
            activeSessionId: s.activeSessionId === sessionId ? null : s.activeSessionId,
            activeDrawer: s.activeSessionId === sessionId ? null : s.activeDrawer
          })),
        get
      ),
    restoreSession: (sessionId) => {
      const found = get().recentSessions.find((item) => item.id === sessionId)
      persist(
        () =>
          set((s) => ({
            recentSessions: patchRecentSession(s.recentSessions, sessionId, {
              archived: false,
              updatedAt: Date.now()
            }),
            activeSessionId: sessionId,
            activeAgentId: found ? found.agentId : s.activeAgentId,
            activeSection: 'chat'
          })),
        get
      )
    },
    deleteSession: (sessionId) => {
      discardApiDirectChat(sessionId)
      persist(
        () =>
          set((s) =>
            applyDeleteSession(s.recentSessions, s.messagesBySession, s.activeSessionId, sessionId)
          ),
        get
      )
    },
    removeVaultSessionById: (vaultId) =>
      set((s) => ({ vaultSessions: filterVaultSessionsById(s.vaultSessions, vaultId) })),
    bindSessionNativeTab: (sessionId, nativeTabId) =>
      persist(
        () =>
          set((s) => ({
            recentSessions: patchRecentSession(s.recentSessions, sessionId, { nativeTabId })
          })),
        get
      ),
    bindSessionPtyTab: (sessionId, ptyTabId) =>
      persist(
        () =>
          set((s) => ({
            recentSessions: patchRecentSession(s.recentSessions, sessionId, { ptyTabId })
          })),
        get
      ),
    bindSessionApiFingerprint: (sessionId, apiEndpointFingerprint) =>
      persist(
        () =>
          set((s) => ({
            recentSessions: patchRecentSession(s.recentSessions, sessionId, {
              apiEndpointFingerprint
            })
          })),
        get
      ),
    markSessionPtyStarted: (sessionId) =>
      persist(
        () =>
          set((s) => ({
            recentSessions: patchRecentSession(s.recentSessions, sessionId, { ptyStarted: true })
          })),
        get
      ),
    setGeminiChannel: (channel) => {
      const nextChannel = normalizeCocoGeminiChannel(channel)
      if (nextChannel === 'cli') {
        return
      }
      persist(
        () =>
          set((s) => {
            const activeSession = s.recentSessions.find((item) => item.id === s.activeSessionId)
            // Why: Gemini channels (legacy CLI / API / desktop-bridge) keep strictly isolated sessions; switching opens a fresh session instead of mixing transcripts.
            const shouldResetSession = Boolean(
              s.activeSessionId &&
              (s.geminiChannel !== nextChannel ||
                (activeSession?.agentId === 'gemini' &&
                  activeSession.geminiChannel !== nextChannel))
            )
            return {
              geminiChannel: nextChannel,
              ...(shouldResetSession ? { activeSessionId: null, activeDrawer: null } : {})
            }
          }),
        get
      )
    },
    setGeminiDesktopBridgeConsent: (consent) =>
      persist(
        () => set({ geminiDesktopBridgeConsent: sanitizeGeminiDesktopBridgeConsent(consent) }),
        get
      )
  }
}
