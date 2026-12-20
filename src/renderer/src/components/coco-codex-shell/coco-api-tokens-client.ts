import { create } from 'zustand'
import {
  buildApiEndpointFingerprint,
  resolveEffectiveBaseUrl,
  type CustomApiTokenProvider,
  type CustomApiTokenSummary,
  type LegacyMigrationSkippedItem
} from '../../../../shared/api-tokens/custom-api-tokens'
import { useAppStore } from '@/store/index'
import { DEFAULT_MODEL_SENTINEL } from './coco-agent-catalog'
import {
  clearLegacyStorageTokens,
  normalizeMigrationResponse,
  readLegacyTokensFromStorage,
  reconcileLegacyStorageAfterMigration
} from './coco-api-legacy-migration'
import type { CocoAgentEntry } from './coco-codex-shell-types'

export const API_AGENT_ID_PREFIX = 'api:'

export const buildApiAgentId = (tokenId: string): string =>
  `${API_AGENT_ID_PREFIX}${tokenId.trim()}`

export function parseApiTokenIdFromAgentId(agentId: string): string | null {
  const clean = agentId.trim()
  if (!clean.startsWith(API_AGENT_ID_PREFIX)) {
    return null
  }
  return clean.slice(API_AGENT_ID_PREFIX.length).trim() || null
}

export function describeApiTokenProviderShortLabel(provider: CustomApiTokenProvider): string {
  if (provider === 'anthropic') {
    return 'Anthropic'
  }
  if (provider === 'google') {
    return 'Google'
  }
  return 'OpenAI 兼容'
}

export function buildApiCocoAgentEntry(token: CustomApiTokenSummary): CocoAgentEntry {
  return {
    id: buildApiAgentId(token.id),
    name: token.name,
    kind: 'api',
    iconKind: token.provider === 'google' ? 'gemini' : 'custom',
    badgeText: 'API',
    commandOrUrl: token.baseUrl,
    description: `${describeApiTokenProviderShortLabel(token.provider)} · API 直连`,
    builtIn: false,
    defaultModel: token.defaultModel || token.models[0] || DEFAULT_MODEL_SENTINEL,
    apiTokenId: token.id,
    apiProvider: token.provider,
    apiModels: [...token.models]
  }
}

export type CocoApiTokensLoadStatus = 'idle' | 'loading' | 'loaded' | 'error'

export type CocoApiTokensStoreState = {
  tokens: CustomApiTokenSummary[]
  loaded: boolean
  loadStatus: CocoApiTokensLoadStatus
  loading: boolean
  error: string | null
  legacyMigrationSkipped: LegacyMigrationSkippedItem[]
  ensureLoaded: () => Promise<CustomApiTokenSummary[]>
  refresh: () => Promise<CustomApiTokenSummary[]>
  setTokens: (summaries: CustomApiTokenSummary[]) => void
  clearLegacyMigrationPending: () => void
  resetForTests: () => void
}

let inFlightLoad: Promise<CustomApiTokenSummary[]> | null = null
let unsubscribeTokensChanged: (() => void) | null = null
let storeRevision = 0

export const useCocoApiTokensStore = create<CocoApiTokensStoreState>((set, get) => {
  const applyTokens = (next: CustomApiTokenSummary[]): void => {
    storeRevision += 1
    set({ tokens: next, loaded: true, loadStatus: 'loaded', loading: false, error: null })
  }

  const bindSubscriptionOnce = (): void => {
    const onChanged =
      typeof window !== 'undefined' ? window.api?.customApiTokens?.onTokensChanged : undefined
    if (unsubscribeTokensChanged || typeof onChanged !== 'function') {
      return
    }
    unsubscribeTokensChanged = onChanged((next) => applyTokens(next))
  }

  const runLoad = (force: boolean): Promise<CustomApiTokenSummary[]> => {
    if (!force && get().loadStatus === 'loaded') {
      return Promise.resolve(get().tokens)
    }
    if (inFlightLoad) {
      return inFlightLoad
    }
    const api = typeof window !== 'undefined' ? window.api?.customApiTokens : undefined
    if (!api) {
      applyTokens([])
      return Promise.resolve([])
    }
    bindSubscriptionOnce()
    const startRevision = storeRevision
    set({ loading: true, loadStatus: 'loading', error: null })
    inFlightLoad = (async (): Promise<CustomApiTokenSummary[]> => {
      try {
        const legacy = readLegacyTokensFromStorage()
        let next: CustomApiTokenSummary[]
        if (legacy.candidates.length > 0) {
          const rawRes = await api.migrateLegacy(legacy.candidates.map((item) => item.entry))
          const res = normalizeMigrationResponse(rawRes, legacy.candidates.length)
          next = res.summaries
          set({ legacyMigrationSkipped: reconcileLegacyStorageAfterMigration(legacy, res) })
        } else {
          next = await api.list()
          if (legacy.hasRawStorage && legacy.invalidItems.length > 0) {
            set({ legacyMigrationSkipped: legacy.invalidItems })
          } else if (legacy.hasRawStorage && legacy.rawItems.length === 0) {
            clearLegacyStorageTokens()
          }
        }
        // 加载期间若有更新鲜的广播/本地写入到达，保留最新快照不回滚
        if (storeRevision !== startRevision) {
          set({ loading: false })
          return get().tokens
        }
        applyTokens(next)
        return next
      } catch (err) {
        if (storeRevision !== startRevision) {
          set({ loading: false })
          return get().tokens
        }
        set({
          loaded: false,
          loadStatus: 'error',
          loading: false,
          error: err instanceof Error ? err.message : '读取加密 API 令牌失败'
        })
        return get().tokens
      } finally {
        inFlightLoad = null
      }
    })()
    return inFlightLoad
  }

  return {
    tokens: [],
    loaded: false,
    loadStatus: 'idle',
    loading: false,
    error: null,
    legacyMigrationSkipped: [],
    ensureLoaded: () => runLoad(false),
    refresh: () => runLoad(true),
    setTokens: (summaries) => applyTokens(summaries),
    clearLegacyMigrationPending: () => {
      clearLegacyStorageTokens()
      set({ legacyMigrationSkipped: [] })
    },
    resetForTests: () => {
      inFlightLoad = null
      storeRevision = 0
      unsubscribeTokensChanged?.()
      unsubscribeTokensChanged = null
      set({
        tokens: [],
        loaded: false,
        loadStatus: 'idle',
        loading: false,
        error: null,
        legacyMigrationSkipped: []
      })
    }
  }
})

function openCocoSettingsPane(pane: 'general' | 'agents' | 'mcp-servers' | 'setup-guide'): void {
  const appState = useAppStore.getState()
  if (appState.activeView === 'health') {
    appState.closeHealthPage()
  }
  appState.openSettingsTarget({ pane, repoId: null })
  appState.openSettingsPage()
}

export const openCocoAgentSettings = (): void => openCocoSettingsPane('agents')
export const openCocoMcpSettings = (): void => openCocoSettingsPane('mcp-servers')
export const openCocoGeneralSettings = (): void => openCocoSettingsPane('general')
export const openCocoSetupGuideSettings = (): void => openCocoSettingsPane('setup-guide')
export const openCocoSettingsByTab = (tab?: string): void =>
  openCocoSettingsPane(
    tab === 'agents'
      ? 'agents'
      : tab === 'mcp'
        ? 'mcp-servers'
        : tab === 'about'
          ? 'setup-guide'
          : 'general'
  )

export const buildTokenEndpointFingerprint = (token: CustomApiTokenSummary): string =>
  buildApiEndpointFingerprint(
    token.provider,
    resolveEffectiveBaseUrl(token.provider, token.baseUrl)
  )
