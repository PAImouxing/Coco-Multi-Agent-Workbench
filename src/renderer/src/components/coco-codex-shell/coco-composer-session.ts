import { create } from 'zustand'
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
        result[key] = { text, files }
      }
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
