import { create } from 'zustand'
import {
  GEMINI_DESKTOP_AGENT_ID,
  LEGACY_GEMINI_DESKTOP_AGENT_ID
} from './coco-agent-builtin-catalog'
import type { CocoAttachedFile, CocoRecentSession } from './coco-codex-shell-types'

export type CocoSessionDraftEntry = { text: string; files: CocoAttachedFile[]; pending?: boolean }
const empty: CocoSessionDraftEntry = { text: '', files: [] }
const SESSION_DRAFTS_STORAGE_KEY = 'coco-composer-drafts-v1'

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function sanitizeAttachedFile(raw: unknown): CocoAttachedFile | null {
  if (!isRecord(raw) || typeof raw.path !== 'string' || typeof raw.name !== 'string') {
    return null
  }
  return { name: raw.name, path: raw.path, hasAbsolutePath: raw.hasAbsolutePath === true }
}

function resolveMigratedGeminiDraftKey(key: string): string | null {
  try {
    const parsed: unknown = JSON.parse(key)
    if (!Array.isArray(parsed)) {
      return null
    }
    if (parsed.length === 3 && parsed[2] === LEGACY_GEMINI_DESKTOP_AGENT_ID) {
      const [worktreeId, sessionId] = parsed
      return JSON.stringify([worktreeId, sessionId, GEMINI_DESKTOP_AGENT_ID])
    }
    if (parsed.length !== 5 || parsed[2] !== 'gemini') {
      return null
    }
    const [worktreeId, sessionId, , channel, accountRef] = parsed
    if (channel === 'desktop-bridge') {
      return JSON.stringify([worktreeId, sessionId, GEMINI_DESKTOP_AGENT_ID])
    }
    if (
      channel === 'api' &&
      typeof accountRef === 'string' &&
      accountRef.startsWith('api:') &&
      accountRef !== 'api:none'
    ) {
      return JSON.stringify([worktreeId, sessionId, accountRef])
    }
    return null
  } catch {
    return null
  }
}

function isSameDraftEntry(a: CocoSessionDraftEntry, b: CocoSessionDraftEntry): boolean {
  if (a.text !== b.text || a.files.length !== b.files.length) {
    return false
  }
  return a.files.every(
    (file, index) =>
      file.name === b.files[index]?.name &&
      file.path === b.files[index]?.path &&
      file.hasAbsolutePath === b.files[index]?.hasAbsolutePath
  )
}

function buildLegacyConflictDraftKey(legacyKey: string): string {
  return JSON.stringify(['legacy-conflict', legacyKey])
}

function loadPersistedSessionDrafts(): Record<string, CocoSessionDraftEntry> {
  if (typeof localStorage === 'undefined') {
    return {}
  }
  try {
    const raw = localStorage.getItem(SESSION_DRAFTS_STORAGE_KEY)
    if (!raw) {
      return {}
    }
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) {
      return {}
    }
    const result: Record<string, CocoSessionDraftEntry> = {}
    const migratedPairs: {
      legacyKey: string
      migratedKey: string
      entry: CocoSessionDraftEntry
    }[] = []
    for (const [key, value] of Object.entries(parsed)) {
      if (!isRecord(value)) {
        continue
      }
      const text = typeof value.text === 'string' ? value.text : ''
      const files = Array.isArray(value.files)
        ? value.files
            .map(sanitizeAttachedFile)
            .filter((file): file is CocoAttachedFile => file !== null)
        : []
      // Why: preserve exact raw text (including leading/trailing whitespace) and attachment list across restarts.
      if (text.length > 0 || files.length > 0) {
        const entry: CocoSessionDraftEntry = { text, files }
        const migratedKey = resolveMigratedGeminiDraftKey(key)
        if (migratedKey) {
          migratedPairs.push({ legacyKey: key, migratedKey, entry })
        } else {
          result[key] = entry
        }
      }
    }
    if (migratedPairs.length > 0) {
      for (const { legacyKey, migratedKey, entry } of migratedPairs) {
        const existing = result[migratedKey]
        if (!existing) {
          // Consume legacy key into the new scoped key so clearing/sending does not revive it on restart.
          result[migratedKey] = entry
        } else if (!isSameDraftEntry(existing, entry)) {
          // Preserve conflicting legacy draft separately without overwriting the newer draft or re-migrating later.
          const conflictKey = buildLegacyConflictDraftKey(legacyKey)
          if (!result[conflictKey]) {
            result[conflictKey] = entry
          }
        }
      }
      persistSessionDrafts(result)
    }
    return result
  } catch {
    return {}
  }
}

function persistSessionDrafts(state: Record<string, CocoSessionDraftEntry>): void {
  if (typeof localStorage === 'undefined') {
    return
  }
  try {
    const serialized: Record<string, { text: string; files: CocoAttachedFile[] }> = {}
    for (const [key, entry] of Object.entries(state)) {
      if (!entry || (entry.text.length === 0 && entry.files.length === 0)) {
        continue
      }
      serialized[key] = { text: entry.text, files: entry.files }
    }
    localStorage.setItem(SESSION_DRAFTS_STORAGE_KEY, JSON.stringify(serialized))
  } catch {
    // Ignore storage quota or restricted-context failures so typing is never blocked.
  }
}

export const useSessionDrafts = create<Record<string, CocoSessionDraftEntry>>(() =>
  loadPersistedSessionDrafts()
)

useSessionDrafts.subscribe((state) => {
  persistSessionDrafts(state)
})

export function rehydrateSessionDraftsFromStorage(): void {
  useSessionDrafts.setState(loadPersistedSessionDrafts(), true)
}

export function useSessionDraft(key: string) {
  const value = useSessionDrafts((state) => state[key] ?? empty)
  const update = (change: Partial<CocoSessionDraftEntry>) =>
    useSessionDrafts.setState((state) => ({ [key]: { ...empty, ...state[key], ...change } }))
  return {
    draft: value.text,
    attachedFiles: value.files,
    setDraft: (text: string) => update({ text }),
    addAttachedFile: (file: CocoAttachedFile) =>
      useSessionDrafts.setState((state) => {
        const old = state[key] ?? empty
        return old.files.some((f) => f.path === file.path)
          ? state
          : { [key]: { ...old, files: [...old.files, file] } }
      }),
    removeAttachedFile: (path: string) =>
      update({ files: value.files.filter((f) => f.path !== path) }),
    begin: () => {
      if (useSessionDrafts.getState()[key]?.pending) {
        return false
      }
      update({ pending: true })
      return true
    },
    finish: (accepted: boolean) =>
      useSessionDrafts.setState((state) => {
        const latest = state[key] ?? empty
        return {
          [key]: {
            ...latest,
            pending: false,
            ...(accepted && latest.text === value.text && latest.files === value.files ? empty : {})
          }
        }
      })
  }
}

export function checkChatBinding(input: {
  session?: CocoRecentSession
  sessionId: string | null
  agentId: string
  worktreeId?: string
  tabAgent?: string
  expectedAgent?: string | null
  bridgeTab?: string
  web: boolean
}) {
  const { session, sessionId, agentId, worktreeId, tabAgent, expectedAgent, bridgeTab, web } = input
  if (web) {
    return '网页仅支持内置浏览器人工访问'
  }
  if (sessionId && (!session || session.id !== sessionId)) {
    return '请先恢复历史会话或新建对话'
  }
  if (session && (session.agentId !== agentId || session.worktreeId !== worktreeId)) {
    return '代理或项目已变化，请返回原会话或新建对话'
  }
  if (session?.nativeTabId || bridgeTab) {
    if (
      !bridgeTab ||
      bridgeTab !== session?.nativeTabId ||
      !expectedAgent ||
      tabAgent !== expectedAgent
    ) {
      return '原生会话尚未就绪或绑定已变化，请重新打开'
    }
  }
  return null
}
