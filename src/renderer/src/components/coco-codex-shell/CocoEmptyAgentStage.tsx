import React from 'react'
import { toast } from 'sonner'
import {
  API_ENDPOINT_FINGERPRINT_PREFIX,
  type CustomApiTokenSummary
} from '../../../../shared/api-tokens/custom-api-tokens'
import { isTuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import { useAppStore } from '@/store/index'
import {
  getVisibleCocoAgents,
  normalizeBuiltinAgentId,
  sanitizeAddedBuiltinAgentIds
} from './coco-agent-catalog'
import {
  buildTokenEndpointFingerprint,
  openCocoAgentSettings,
  parseApiTokenIdFromAgentId,
  useCocoApiTokensStore
} from './coco-api-tokens-client'
import {
  useCocoCodexShellStore,
  type CocoAgentEntry,
  type CocoRecentSession
} from './coco-codex-shell-store'
import { COCO_LOGO_PATH } from './CocoWindowTitlebar'

/** 统一添加并解除禁用真源：若目标代理在 disabledTuiAgents 中先持久化启用，确保真实可见后才返回成功。 */
export async function restoreBuiltinAgentsToSidebar(
  rawAgentIds: readonly string[],
  options?: { activateFirst?: boolean }
): Promise<{ ok: boolean; visibleIds: string[] }> {
  const cleanIds = sanitizeAddedBuiltinAgentIds(rawAgentIds)
  if (cleanIds.length === 0) {
    return { ok: false, visibleIds: [] }
  }
  const appState = useAppStore.getState()
  const tuiCleanIds = cleanIds.filter(isTuiAgent)
  const currentDisabled = appState.settings?.disabledTuiAgents ?? []
  const needsEnable = currentDisabled.some((id) => tuiCleanIds.includes(id))
  if (needsEnable) {
    const nextDisabled = currentDisabled.filter((id) => !tuiCleanIds.includes(id))
    try {
      await appState.updateSettings({ disabledTuiAgents: nextDisabled })
    } catch {
      toast.error('启用已禁用代理失败，请稍后重试')
      return { ok: false, visibleIds: [] }
    }
    const afterDisabled = useAppStore.getState().settings?.disabledTuiAgents ?? []
    if (tuiCleanIds.some((id) => afterDisabled.includes(id))) {
      toast.error('代理仍处于禁用状态，未能加入侧边栏')
      return { ok: false, visibleIds: [] }
    }
  }

  const shellStore = useCocoCodexShellStore.getState()
  shellStore.addBuiltinAgents(cleanIds, options)

  const latestShell = useCocoCodexShellStore.getState()
  const latestDisabled = useAppStore.getState().settings?.disabledTuiAgents
  const visibleSet = new Set(
    getVisibleCocoAgents({
      addedBuiltinAgentIds: latestShell.addedBuiltinAgentIds,
      customAgents: latestShell.customAgents,
      disabledTuiAgents: latestDisabled
    }).map((item) => item.id)
  )
  const visibleIds = cleanIds.filter((id) => visibleSet.has(id))
  if (visibleIds.length === 0) {
    toast.error('所选代理当前平台不支持或仍处于禁用状态，未能显示在侧边栏')
    return { ok: false, visibleIds: [] }
  }
  return { ok: true, visibleIds }
}

export function CocoNoAgentWelcome(props: {
  onOpenDetectModal: () => void
  onOpenApiTokenSettings: () => void
}): React.JSX.Element {
  return (
    <section className="coco-v2-welcome" aria-label="未添加代理引导">
      <div className="coco-v2-empty-logo" aria-hidden="true">
        <svg viewBox="0 0 128 128" width={56} height={56} fill="none">
          <path
            d={COCO_LOGO_PATH}
            stroke="currentColor"
            strokeWidth={10}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <h1 className="coco-v2-welcome-heading">尚未添加任何代理</h1>
      <p className="coco-v2-welcome-hint">
        检测本机已安装的 AI 命令行工具，或前往配置官方 / 中转站 API 令牌即可开始对话。
      </p>
      <div className="coco-v2-welcome-actions">
        <button type="button" className="coco-v2-btn-primary" onClick={props.onOpenDetectModal}>
          检测本机代理
        </button>
        <button
          type="button"
          className="coco-v2-btn-secondary"
          onClick={props.onOpenApiTokenSettings}
        >
          配置 API 令牌
        </button>
      </div>
    </section>
  )
}

export function CocoRemovedAgentNoticeBar(props: {
  sessionAgent: CocoAgentEntry
  onRestoreBuiltinAgent: (agent: CocoAgentEntry) => void
  onOpenDetectModal: () => void
}): React.JSX.Element {
  const { sessionAgent, onRestoreBuiltinAgent, onOpenDetectModal } = props
  const apiTokens = useCocoApiTokensStore((s) => s.tokens)
  const addApiTokenAgent = useCocoCodexShellStore((s) => s.addApiTokenAgent)
  const openAddAgentModal = useCocoCodexShellStore((s) => s.openAddAgentModal)
  const canRestoreBuiltin = Boolean(normalizeBuiltinAgentId(sessionAgent.id))
  const apiTokenId =
    sessionAgent.kind === 'api'
      ? (sessionAgent.apiTokenId ?? parseApiTokenIdFromAgentId(sessionAgent.id))
      : parseApiTokenIdFromAgentId(sessionAgent.id)
  const matchedApiToken = apiTokenId ? apiTokens.find((item) => item.id === apiTokenId) : null
  const canRestoreApiToken = Boolean(matchedApiToken?.enabled)

  return (
    <div className="coco-v2-removed-agent-bar" role="status">
      <span>
        {apiTokenId && !canRestoreApiToken
          ? `「${sessionAgent.name}」关联的 API 令牌已禁用或已删除，当前仅保留历史记录查看。`
          : `「${sessionAgent.name}」已从侧栏移除或已禁用，当前仅保留历史记录查看。`}
      </span>
      <div className="coco-v2-removed-agent-actions">
        {canRestoreBuiltin ? (
          <button
            type="button"
            className="coco-v2-btn-primary"
            onClick={() => onRestoreBuiltinAgent(sessionAgent)}
          >
            加回侧栏
          </button>
        ) : apiTokenId ? (
          <>
            {canRestoreApiToken ? (
              <button
                type="button"
                className="coco-v2-btn-primary"
                onClick={() => {
                  addApiTokenAgent(apiTokenId, { activate: true })
                  toast.success(`已将「${matchedApiToken?.name ?? sessionAgent.name}」加回侧栏`)
                }}
              >
                加回侧栏
              </button>
            ) : (
              <button
                type="button"
                className="coco-v2-btn-primary"
                onClick={() => openAddAgentModal('api')}
              >
                配置 API 令牌
              </button>
            )}
            <button type="button" className="coco-v2-pill-btn" onClick={openCocoAgentSettings}>
              管理密钥
            </button>
          </>
        ) : (
          <button type="button" className="coco-v2-pill-btn" onClick={onOpenDetectModal}>
            检测本机代理
          </button>
        )}
      </div>
    </div>
  )
}

export function CocoApiSessionReadonlyBar(props: {
  session: CocoRecentSession
  currentAgent: CocoAgentEntry
  currentFingerprint: string
  reason: 'missing-fingerprint' | 'endpoint-changed'
}): React.JSX.Element {
  const { session, currentAgent, currentFingerprint, reason } = props
  const bindSessionApiFingerprint = useCocoCodexShellStore((s) => s.bindSessionApiFingerprint)
  const createSession = useCocoCodexShellStore((s) => s.createSession)

  return (
    <div className="coco-v2-removed-agent-bar" role="status">
      <span>
        {reason === 'missing-fingerprint'
          ? `该历史对话缺少「${currentAgent.name}」的路径级接口归属记录，为防止旧对话历史发送到未知服务，当前保持只读查看。`
          : `「${currentAgent.name}」的接口协议或服务地址已变更，为防止旧对话历史发送到新服务，当前保持只读查看。`}
      </span>
      <div className="coco-v2-removed-agent-actions">
        {reason === 'missing-fingerprint' ? (
          <button
            type="button"
            className="coco-v2-btn-primary"
            onClick={() => {
              bindSessionApiFingerprint(session.id, currentFingerprint)
              toast.success(`已确认该对话归属当前「${currentAgent.name}」接口，可继续对话`)
            }}
          >
            确认归属当前接口
          </button>
        ) : null}
        <button
          type="button"
          className={reason === 'missing-fingerprint' ? 'coco-v2-pill-btn' : 'coco-v2-btn-primary'}
          onClick={() => createSession()}
        >
          新建对话
        </button>
      </div>
    </div>
  )
}

export function resolveApiSessionReadonlyReason(params: {
  currentAgent: CocoAgentEntry | null
  activeSession: CocoRecentSession | null
  messageCount: number
  apiTokens: readonly CustomApiTokenSummary[]
}): {
  reason: 'missing-fingerprint' | 'endpoint-changed'
  currentFingerprint: string
} | null {
  const { currentAgent, activeSession, messageCount, apiTokens } = params
  if (!currentAgent || currentAgent.kind !== 'api' || !activeSession || messageCount === 0) {
    return null
  }
  const tokenId = currentAgent.apiTokenId ?? parseApiTokenIdFromAgentId(currentAgent.id)
  const token = tokenId ? apiTokens.find((item) => item.id === tokenId) : null
  if (!token) {
    return null
  }
  const currentFingerprint = buildTokenEndpointFingerprint(token)
  if (
    !activeSession.apiEndpointFingerprint ||
    !activeSession.apiEndpointFingerprint.startsWith(API_ENDPOINT_FINGERPRINT_PREFIX)
  ) {
    return { reason: 'missing-fingerprint', currentFingerprint }
  }
  if (activeSession.apiEndpointFingerprint !== currentFingerprint) {
    return { reason: 'endpoint-changed', currentFingerprint }
  }
  return null
}
