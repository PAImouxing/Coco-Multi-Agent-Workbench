import { toast } from 'sonner'
import {
  isForbiddenGeminiCardActionName,
  type GeminiDesktopCardActionResult,
  type GeminiDesktopControlActionResult,
  type GeminiDesktopControlsSnapshot,
  type GeminiDesktopInteractiveCardActionKind
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import type {
  GeminiDesktopSelectModelParams,
  GeminiDesktopToggleDeepResearchParams
} from '../../../../preload/api/agent-accounts/gemini-desktop-bridge'
import {
  refreshGeminiDesktopBridgeStatus,
  useCocoGeminiDesktopBridgeStore
} from './coco-gemini-desktop-bridge-client'

function mergeControlsSnapshot(
  prev: GeminiDesktopControlsSnapshot | null,
  next: GeminiDesktopControlsSnapshot
): GeminiDesktopControlsSnapshot {
  if (!prev) {
    return next
  }
  return {
    ...next,
    currentModel: next.currentModel || prev.currentModel,
    models: next.models.length > 0 ? next.models : prev.models,
    thinkingLevels: next.thinkingLevels.length > 0 ? next.thinkingLevels : prev.thinkingLevels,
    thinkingLevel: next.thinkingLevel ?? prev.thinkingLevel
  }
}

function commitControlsSnapshot(controls: GeminiDesktopControlsSnapshot): void {
  useCocoGeminiDesktopBridgeStore.setState((prev) => ({
    controls: mergeControlsSnapshot(prev.controls, controls),
    controlsUpdatedAt: Math.max(Date.now(), prev.controlsUpdatedAt + 1),
    controlsProcessId: controls.processInstanceId || prev.controlsProcessId
  }))
}

export async function refreshGeminiDesktopControls(
  expectedProcessInstanceId?: string
): Promise<GeminiDesktopControlActionResult | null> {
  const api = window.api?.geminiDesktop
  if (!api?.listControls) {
    return null
  }
  useCocoGeminiDesktopBridgeStore.setState({ loadingControls: true })
  try {
    const res = await api.listControls(
      expectedProcessInstanceId ? { expectedProcessInstanceId } : undefined
    )
    if (res.ok) {
      commitControlsSnapshot(res.controls)
    }
    return res
  } catch (error) {
    return {
      ok: false,
      code: 'list_controls_failed',
      message: error instanceof Error ? error.message : '读取桌面端模型与控件失败'
    }
  } finally {
    useCocoGeminiDesktopBridgeStore.setState({ loadingControls: false })
  }
}

export async function selectGeminiDesktopModel(
  params: GeminiDesktopSelectModelParams
): Promise<GeminiDesktopControlActionResult> {
  const api = window.api?.geminiDesktop
  if (!api?.selectModel) {
    const res: GeminiDesktopControlActionResult = {
      ok: false,
      code: 'unsupported',
      message: '当前运行环境不支持同步切换桌面端模型'
    }
    toast.error(res.message)
    return res
  }
  useCocoGeminiDesktopBridgeStore.setState({ loadingControls: true })
  try {
    const res = await api.selectModel(params)
    if (res.ok) {
      commitControlsSnapshot(res.controls)
      void refreshGeminiDesktopBridgeStatus()
    } else {
      toast.error(res.message || '切换桌面端模型失败')
    }
    return res
  } catch (error) {
    const message = error instanceof Error ? error.message : '切换桌面端模型失败'
    toast.error(message)
    return { ok: false, code: 'select_model_failed', message }
  } finally {
    useCocoGeminiDesktopBridgeStore.setState({ loadingControls: false })
  }
}

export async function toggleGeminiDesktopDeepResearch(
  params?: GeminiDesktopToggleDeepResearchParams
): Promise<GeminiDesktopControlActionResult> {
  const api = window.api?.geminiDesktop
  if (!api?.toggleDeepResearch) {
    const res: GeminiDesktopControlActionResult = {
      ok: false,
      code: 'unsupported',
      message: '当前运行环境不支持切换 Deep research'
    }
    toast.error(res.message)
    return res
  }
  useCocoGeminiDesktopBridgeStore.setState({ loadingControls: true })
  try {
    const res = await api.toggleDeepResearch(params)
    if (res.ok) {
      commitControlsSnapshot(res.controls)
      void refreshGeminiDesktopBridgeStatus()
    } else {
      toast.error(res.message || '切换 Deep research 失败')
    }
    return res
  } catch (error) {
    const message = error instanceof Error ? error.message : '切换 Deep research 失败'
    toast.error(message)
    return { ok: false, code: 'toggle_deep_research_failed', message }
  } finally {
    useCocoGeminiDesktopBridgeStore.setState({ loadingControls: false })
  }
}

export async function clickGeminiDesktopCardAction(params: {
  sessionId: string | null
  cardFingerprint: string
  buttonName: string
  actionKind?: GeminiDesktopInteractiveCardActionKind
  customInputText?: string
  processInstanceId?: string | null
}): Promise<GeminiDesktopCardActionResult> {
  if (isForbiddenGeminiCardActionName(params.buttonName)) {
    const res: GeminiDesktopCardActionResult = {
      ok: false,
      code: 'forbidden_action',
      message: '禁止通过桥接点击「始终允许 / 记住选择」类持久授权按钮。'
    }
    toast.error(res.message)
    return res
  }
  const api = window.api?.geminiDesktop
  if (!api?.clickCardAction) {
    const res: GeminiDesktopCardActionResult = {
      ok: false,
      code: 'unsupported',
      message: '当前运行环境不支持镜面卡片操作，请前往官方桌面端处理。'
    }
    toast.error(res.message)
    return res
  }
  const state = useCocoGeminiDesktopBridgeStore.getState()
  const hasSessionCardSnapshot = Boolean(
    params.sessionId && state.interactiveCardsBySession[params.sessionId] !== undefined
  )
  const expectedProcessInstanceId = hasSessionCardSnapshot
    ? params.processInstanceId?.trim() ||
      (params.sessionId ? state.interactiveCardProcessBySession[params.sessionId]?.trim() : '') ||
      ''
    : params.processInstanceId?.trim() || state.status?.lastHealth?.processInstanceId?.trim() || ''
  if (!expectedProcessInstanceId) {
    const res: GeminiDesktopCardActionResult = {
      ok: false,
      code: 'missing_process_binding',
      message: '未绑定官方桌面端进程实例，请先点击「连接体检」刷新状态。'
    }
    toast.error(res.message)
    return res
  }
  try {
    const sessionId = params.sessionId?.trim()
    const res = await api.clickCardAction({
      expectedProcessInstanceId,
      expectedCardFingerprint: params.cardFingerprint,
      buttonName: params.buttonName,
      ...(sessionId ? { sessionId } : {}),
      ...(params.customInputText?.trim() ? { customInputText: params.customInputText.trim() } : {})
    })
    if (res.ok) {
      if (params.sessionId) {
        const sid = params.sessionId
        useCocoGeminiDesktopBridgeStore.setState((s) => {
          if (Array.isArray(res.interactiveCards)) {
            return {
              interactiveCardsBySession: {
                ...s.interactiveCardsBySession,
                [sid]: res.interactiveCards
              },
              interactiveCardProcessBySession: {
                ...s.interactiveCardProcessBySession,
                [sid]: expectedProcessInstanceId
              }
            }
          }
          if (params.actionKind === 'option') {
            return s
          }
          const cur = s.interactiveCardsBySession[sid]
          if (!cur) {
            return s
          }
          return {
            interactiveCardsBySession: {
              ...s.interactiveCardsBySession,
              [sid]: cur.filter((c) => c.fingerprint !== params.cardFingerprint)
            }
          }
        })
      }
      void refreshGeminiDesktopBridgeStatus()
    } else {
      toast.error(res.message || '执行镜面卡片操作失败，请前往官方桌面端核实。')
    }
    return res
  } catch (error) {
    const message = error instanceof Error ? error.message : '执行镜面卡片操作失败'
    toast.error(message)
    return { ok: false, code: 'click_card_action_failed', message }
  }
}

export async function openOfficialGeminiDesktopApp(): Promise<boolean> {
  const api = window.api?.geminiDesktop
  if (api?.openOfficialApp) {
    try {
      const res = await api.openOfficialApp()
      if (res.ok) {
        return true
      }
      toast.info(res.message || '未检测到本机官方 Gemini 桌面端，请手动前往桌面 2 打开。')
      return false
    } catch {
      toast.info('无法直接唤起官方 Gemini 桌面端，请手动切到桌面 2 查看。')
      return false
    }
  }
  toast.info('请从系统开始菜单或切到虚拟桌面 2 打开官方 Gemini 桌面端。')
  return false
}
