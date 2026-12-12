import { create } from 'zustand'
import type { CocoAttachedFile, CocoRecentSession } from './coco-codex-shell-types'
type Draft = { text: string; files: CocoAttachedFile[]; pending?: boolean }
const empty: Draft = { text: '', files: [] }
export const useSessionDrafts = create<Record<string, Draft>>(() => ({}))
export function useSessionDraft(key: string) {
  const value = useSessionDrafts((state) => state[key] ?? empty)
  const update = (change: Partial<Draft>) =>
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
