import { toast } from 'sonner'
import type {
  GeminiDesktopHealthReport,
  GeminiDesktopStatusSnapshot
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { GEMINI_DESKTOP_AGENT_ID } from './coco-agent-catalog'
import {
  refreshGeminiDesktopBridgeStatus,
  runGeminiDesktopBridgeHealthCheck
} from './coco-gemini-desktop-bridge-client'
import { refreshGeminiDesktopControls } from './coco-gemini-desktop-controls-client'

export type GeminiDesktopRemediationAction = {
  id: 'open_gemini' | 'login' | 'isolation' | 'draft' | 'wait' | 'non_chat' | 'health' | 'recheck'
  label: string
  actionType: 'open_official' | 'open_health' | 'recheck'
  summary: string
}

export function resolveGeminiDesktopRemediation(params: {
  status?: GeminiDesktopStatusSnapshot | null
  report?: GeminiDesktopHealthReport | null
}): GeminiDesktopRemediationAction | null {
  const status = params.status ?? null
  const report = params.report ?? status?.lastHealth ?? null
  const circuitReason = status?.circuit.reasonCode
  const safetyState = report?.safetyState
  const failedItems = report ? report.items.filter((item) => item.status !== 'pass') : []
  const primaryFail = failedItems[0]

  if (report?.pageView === 'non_chat_page' || circuitReason === 'non_chat_page') {
    const pageName = report?.nonChatPageName?.trim()
    return {
      id: 'non_chat',
      label: '打开 Gemini',
      actionType: 'open_official',
      summary: `请先在官方桌面端切回对话或任务页${pageName ? `（当前停留在 ${pageName}）` : ''}，再点「重新检查」`
    }
  }

  if (safetyState === 'auth_wall' || circuitReason === 'auth_wall') {
    return {
      id: 'login',
      label: '前往登录',
      actionType: 'open_official',
      summary:
        status?.circuit.message || '请前往官方 Gemini 桌面端完成 Google 账号登录后点击「重新检查」'
    }
  }

  const failId = primaryFail?.id
  const failText = `${primaryFail?.label ?? ''} ${primaryFail?.detail ?? ''} ${primaryFail?.actionHint ?? ''} ${status?.circuit.message ?? ''}`

  if (failId === 'virtual_desktop' || circuitReason === 'desktop_not_isolated') {
    return {
      id: 'isolation',
      label: '查看隔离指引',
      actionType: 'open_health',
      summary:
        primaryFail?.actionHint ||
        primaryFail?.detail ||
        '请将官方 Gemini 桌面端移至独立虚拟桌面 2 并保持非最小化状态'
    }
  }

  if (/草稿|draft/i.test(failText)) {
    return {
      id: 'draft',
      label: '前往处理草稿',
      actionType: 'open_official',
      summary:
        primaryFail?.actionHint ||
        primaryFail?.detail ||
        '检测到桌面端输入框已有未发草稿，请先前往官方桌面端发送或清空后再试'
    }
  }

  if (/正在生成|忙碌|busy/i.test(failText)) {
    return {
      id: 'wait',
      label: '等待完成',
      actionType: 'recheck',
      summary:
        primaryFail?.actionHint ||
        primaryFail?.detail ||
        '官方 Gemini 桌面端正在处理上一条回复，请稍候完成后点击「重新检查」'
    }
  }

  if (
    failId === 'official_process' ||
    failId === 'window_visible' ||
    failId === 'binary_integrity' ||
    circuitReason === 'minimized' ||
    circuitReason === 'binary_unverified'
  ) {
    return {
      id: 'open_gemini',
      label: '打开 Gemini',
      actionType: 'open_official',
      summary:
        primaryFail?.actionHint ||
        primaryFail?.detail ||
        '未检测到可交互的官方 Gemini 桌面端窗口，请先打开并取消最小化'
    }
  }

  if (failedItems.length > 0 || status?.circuit.tripped) {
    return {
      id: 'health',
      label: '查看详情',
      actionType: 'open_health',
      summary:
        status?.circuit.message ||
        primaryFail?.actionHint ||
        primaryFail?.detail ||
        report?.summary ||
        '按提示处理后点击重新检查'
    }
  }

  return null
}

/** 单独添加或授权后自动刷新桌面端桥接状态、环境与真实模型列表。 */
export async function hydrateGeminiDesktopEnvironment(): Promise<void> {
  const status = await refreshGeminiDesktopBridgeStatus()
  if (status?.consent.accepted) {
    const report = await runGeminiDesktopBridgeHealthCheck({ clearCircuit: false })
    await refreshGeminiDesktopControls(
      report?.processInstanceId ?? status.lastHealth?.processInstanceId
    )
    return
  }
  await refreshGeminiDesktopControls(status?.lastHealth?.processInstanceId)
}

/** 多代理/单代理添加完成后统一处理 Gemini 桌面端刷新与进入入口提示。 */
export function notifyAddedBuiltinAgents(params: {
  addedIds: readonly string[]
  message: string
  onActivateGeminiDesktop: () => void
}): void {
  const includesGeminiDesktop = params.addedIds.includes(GEMINI_DESKTOP_AGENT_ID)
  if (includesGeminiDesktop) {
    void hydrateGeminiDesktopEnvironment()
  }
  if (includesGeminiDesktop && params.addedIds.length > 1) {
    toast.success(params.message, {
      action: { label: '进入 Gemini 桌面端', onClick: params.onActivateGeminiDesktop }
    })
    return
  }
  toast.success(params.message)
}

export function acceptDiscoveredSidebarAgents(params: {
  agentIds: readonly string[]
  addBuiltinAgents: (agentIds: readonly string[], options?: { activateFirst?: boolean }) => string[]
  onActivateGeminiDesktop: () => void
}): void {
  const onlyDesktop = params.agentIds.length === 1 && params.agentIds[0] === GEMINI_DESKTOP_AGENT_ID
  const added = params.addBuiltinAgents(
    params.agentIds,
    onlyDesktop ? { activateFirst: true } : undefined
  )
  if (added.length > 0) {
    notifyAddedBuiltinAgents({
      addedIds: added,
      message: `已加入 ${added.length} 个新发现的本机代理`,
      onActivateGeminiDesktop: params.onActivateGeminiDesktop
    })
  }
}

export function formatRemovedAgentNotice(target: {
  name: string
  kind?: string
  builtIn?: boolean
}): string {
  if (target.kind === 'api') {
    return `已从侧栏移除「${target.name}」（加密密钥仍保存在设置中，随时可重新添加）`
  }
  return target.builtIn
    ? `已从侧栏移除「${target.name}」（不卸载本机工具，随时可重新添加）`
    : `已删除自定义代理「${target.name}」`
}
