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
  GeminiDesktopSetModeParams,
  GeminiDesktopToggleDeepResearchParams
} from '../../../../preload/api/agent-accounts/gemini-desktop-bridge'
import {
  refreshGeminiDesktopBridgeStatus,
  useCocoGeminiDesktopBridgeStore
} from './coco-gemini-desktop-bridge-client'
import {
  getControlsRefreshStartPatch,
  getStaleControlsResetPatch,
  mergeControlsSnapshot
} from './coco-gemini-desktop-controls-snapshot'

function failControlAction(code: string, message: string): GeminiDesktopControlActionResult {
  toast.error(message)
  return { ok: false, code, message }
}

function commitControlsSnapshot(
  controls: GeminiDesktopControlsSnapshot,
  options?: { isFullRefresh?: boolean }
): void {
  useCocoGeminiDesktopBridgeStore.setState((prev) => ({
    controls: mergeControlsSnapshot(prev.controls, controls, options),
    controlsUpdatedAt: Math.max(Date.now(), prev.controlsUpdatedAt + 1),
    controlsProcessId: controls.processInstanceId.trim() || prev.controlsProcessId
  }))
}

export async function refreshGeminiDesktopControls(
  expectedProcessInstanceId?: string
): Promise<GeminiDesktopControlActionResult | null> {
  const api = window.api?.geminiDesktop
  if (!api?.listControls) {
    return null
  }
  const targetPid = expectedProcessInstanceId?.trim() || ''
  useCocoGeminiDesktopBridgeStore.setState((prev) => getControlsRefreshStartPatch(prev, targetPid))
  try {
    const res = await api.listControls(
      targetPid ? { expectedProcessInstanceId: targetPid } : undefined
    )
    if (res.ok) {
      commitControlsSnapshot(res.controls, { isFullRefresh: true })
    } else {
      useCocoGeminiDesktopBridgeStore.setState((prev) =>
        getStaleControlsResetPatch(prev, targetPid)
      )
    }
    return res
  } catch (error) {
    useCocoGeminiDesktopBridgeStore.setState((prev) => getStaleControlsResetPatch(prev, targetPid))
    return {
      ok: false,
      code: 'list_controls_failed',
      message: error instanceof Error ? error.message : '读取官方 Gemini 网页端模型与控件失败'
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
    return failControlAction('unsupported', '当前运行环境不支持同步切换官方 Gemini 网页端模型')
  }
  useCocoGeminiDesktopBridgeStore.setState({ loadingControls: true })
  try {
    const res = await api.selectModel(params)
    if (res.ok) {
      let confirmed = res.controls
      const wantModel = params.modelLabel?.trim().toLowerCase()
      const wantThink = params.thinkingLevel?.trim().toLowerCase()
      const mismatched = (c: GeminiDesktopControlsSnapshot): boolean =>
        Boolean(wantModel && c.currentModel.trim().toLowerCase() !== wantModel) ||
        Boolean(wantThink && (c.thinkingLevel?.trim().toLowerCase() ?? '') !== wantThink)
      if ((mismatched(confirmed) || confirmed.models.length === 0) && api.listControls) {
        const pid = confirmed.processInstanceId
        const rb = await api
          .listControls(pid ? { expectedProcessInstanceId: pid } : undefined)
          .catch(() => null)
        if (rb?.ok) {
          confirmed = rb.controls
        }
      }
      commitControlsSnapshot(confirmed)
      if (mismatched(confirmed)) {
        toast.warning('已向官方 Gemini 网页端发送切换指令，但回读状态尚未一致，请稍后刷新模型确认')
      }
      void refreshGeminiDesktopBridgeStatus()
    } else {
      toast.error(res.message || '切换官方 Gemini 网页端模型失败')
    }
    return res
  } catch (error) {
    return failControlAction(
      'select_model_failed',
      error instanceof Error ? error.message : '切换官方 Gemini 网页端模型失败'
    )
  } finally {
    useCocoGeminiDesktopBridgeStore.setState({ loadingControls: false })
  }
}

export async function toggleGeminiDesktopDeepResearch(
  params?: GeminiDesktopToggleDeepResearchParams
): Promise<GeminiDesktopControlActionResult> {
  const api = window.api?.geminiDesktop
  if (!api?.toggleDeepResearch) {
    return failControlAction('unsupported', '当前运行环境不支持切换 Deep research')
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
    return failControlAction(
      'toggle_deep_research_failed',
      error instanceof Error ? error.message : '切换 Deep research 失败'
    )
  } finally {
    useCocoGeminiDesktopBridgeStore.setState({ loadingControls: false })
  }
}

export async function setGeminiDesktopMode(
  params: GeminiDesktopSetModeParams
): Promise<GeminiDesktopControlActionResult> {
  const api = window.api?.geminiDesktop
  if (!api?.setMode) {
    return failControlAction('unsupported', '当前运行环境不支持切换官方 Gemini 网页端对话/工作模式')
  }
  useCocoGeminiDesktopBridgeStore.setState({ loadingControls: true })
  try {
    const res = await api.setMode(params)
    if (res.ok) {
      commitControlsSnapshot({
        ...res.controls,
        uiMode: res.controls.uiMode ?? params.mode,
        pageView: res.controls.pageView ?? params.mode
      })
      void refreshGeminiDesktopBridgeStatus()
    } else {
      toast.error(res.message || '切换官方 Gemini 网页端模式失败')
    }
    return res
  } catch (error) {
    return failControlAction(
      'set_mode_failed',
      error instanceof Error ? error.message : '切换官方 Gemini 网页端模式失败'
    )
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
      message: '当前运行环境不支持镜面卡片操作，请前往官方 Gemini 网页端处理。'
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
      message: '未绑定官方 Gemini 网页端实例，请先点击「连接体检」刷新状态。'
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
      toast.error(res.message || '执行镜面卡片操作失败，请前往官方 Gemini 网页端核实。')
    }
    return res
  } catch (error) {
    const message = error instanceof Error ? error.message : '执行镜面卡片操作失败'
    toast.error(message)
    return { ok: false, code: 'click_card_action_failed', message }
  }
}

export async function openOfficialGeminiDesktopApp(): Promise<boolean> {
  const openOfficialApp = window.api?.geminiDesktop?.openOfficialApp
  if (!openOfficialApp) {
    toast.info('当前运行环境暂无法自动打开官方 Gemini 网页端窗口，请手动打开查看。')
    return false
  }
  try {
    const res = await openOfficialApp()
    if (res.ok) {
      return true
    }
    toast.info(res.message || '未能打开官方 Gemini 网页端窗口，请手动打开查看。')
  } catch {
    toast.info('无法直接唤起官方 Gemini 网页端窗口，请手动打开查看。')
  }
  return false
}
