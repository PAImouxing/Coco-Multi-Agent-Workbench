import {
  sanitizeGeminiInteractiveCard,
  type GeminiDesktopBridgeEvent,
  type GeminiDesktopControlActionResult,
  type GeminiDesktopControlsSnapshot,
  type GeminiDesktopHealthCheckItem,
  type GeminiDesktopInteractiveCard,
  type GeminiDesktopInteractiveCardActionKind,
  type GeminiDesktopInteractiveCardKind,
  type GeminiDesktopModelOption,
  type GeminiDesktopModelTier,
  type GeminiDesktopPageView,
  type GeminiDesktopSafetyState,
  type GeminiDesktopThinkingOption,
  type GeminiDesktopUiMode
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import type {
  BridgeControlsPayload,
  BridgeInteractiveCardWire
} from './coco-gemini-bridge-transport-types'

function normalizeCardKind(value: unknown): GeminiDesktopInteractiveCardKind {
  if (
    value === 'research_plan' ||
    value === 'structured_question' ||
    value === 'dismissible_notice' ||
    value === 'sensitive_confirm' ||
    value === 'unknown_dialog'
  ) {
    return value
  }
  return 'unknown_dialog'
}

function normalizeActionKind(value: unknown): GeminiDesktopInteractiveCardActionKind {
  if (
    value === 'primary' ||
    value === 'secondary' ||
    value === 'dismiss' ||
    value === 'option' ||
    value === 'submit'
  ) {
    return value
  }
  return 'secondary'
}

function normalizeModelTier(value: unknown): GeminiDesktopModelTier | undefined {
  if (value === 'auto' || value === 'helium' || value === 'neon' || value === 'carbon') {
    return value
  }
  return undefined
}

export function normalizeBridgePageView(value: unknown): GeminiDesktopPageView | undefined {
  if (value === 'chat' || value === 'task' || value === 'non_chat_page' || value === 'unknown') {
    return value
  }
  return undefined
}

export function normalizeBridgeUiMode(value: unknown): GeminiDesktopUiMode | undefined {
  if (value === 'chat' || value === 'task') {
    return value
  }
  return undefined
}

export function normalizeWireInteractiveCards(
  rawCards: readonly BridgeInteractiveCardWire[] | undefined,
  safetyState?: GeminiDesktopSafetyState
): GeminiDesktopInteractiveCard[] {
  // Class 4 hard block: never expose clickable actions when captcha, login wall, or rate limit is active.
  if (
    safetyState === 'captcha' ||
    safetyState === 'auth_wall' ||
    safetyState === 'rate_limited' ||
    !Array.isArray(rawCards)
  ) {
    return []
  }
  const normalized: GeminiDesktopInteractiveCard[] = []
  for (const raw of rawCards) {
    if (!raw || typeof raw.fingerprint !== 'string' || !raw.fingerprint.trim()) {
      continue
    }
    const kind = normalizeCardKind(raw.kind)
    const actions = Array.isArray(raw.actions)
      ? raw.actions
          .filter((a) => a && typeof a.name === 'string' && a.name.trim().length > 0)
          .map((a) => ({
            name: a.name.trim(),
            label: typeof a.label === 'string' && a.label.trim() ? a.label.trim() : a.name.trim(),
            kind: normalizeActionKind(a.kind),
            ...(typeof a.index === 'number' && a.index > 0 ? { index: Math.trunc(a.index) } : {}),
            ...(a.selected === true ? { selected: true } : {})
          }))
      : []
    const card = sanitizeGeminiInteractiveCard({
      fingerprint: raw.fingerprint.trim(),
      kind,
      title: typeof raw.title === 'string' ? raw.title : '',
      body: typeof raw.body === 'string' ? raw.body : '',
      ...(Array.isArray(raw.steps) && raw.steps.length > 0 ? { steps: raw.steps } : {}),
      actions,
      ...(raw.allows_custom_input === true ? { allowsCustomInput: true } : {}),
      ...(typeof raw.custom_input_placeholder === 'string' && raw.custom_input_placeholder.trim()
        ? { customInputPlaceholder: raw.custom_input_placeholder.trim() }
        : {}),
      ...(raw.high_risk === true || kind === 'sensitive_confirm' || kind === 'unknown_dialog'
        ? { highRisk: true }
        : {})
    })
    if (card) {
      normalized.push(card)
    }
  }
  return normalized
}

export function normalizeWireControlsPayload(
  raw: BridgeControlsPayload
): GeminiDesktopControlActionResult {
  if (!raw || !raw.ok) {
    return {
      ok: false,
      code: raw?.code || 'controls_unavailable',
      message: raw?.error || '读取或操作 Gemini 桌面端控件失败。',
      ...(typeof raw?.foreground_unchanged === 'boolean'
        ? { foregroundUnchanged: raw.foreground_unchanged }
        : {})
    }
  }
  const models: GeminiDesktopModelOption[] = Array.isArray(raw.models)
    ? raw.models
        .filter((m) => m && typeof m.label === 'string' && m.label.trim().length > 0)
        .map((m) => {
          const tier = normalizeModelTier(m.tier)
          return {
            id:
              typeof m.id === 'string' && m.id.trim() ? m.id.trim() : m.label.trim().toLowerCase(),
            label: m.label.trim(),
            ...(typeof m.description === 'string' && m.description.trim()
              ? { description: m.description.trim() }
              : {}),
            selected: Boolean(m.selected),
            ...(tier ? { tier } : {})
          }
        })
    : []
  const thinkingLevels: GeminiDesktopThinkingOption[] = Array.isArray(raw.thinking_levels)
    ? raw.thinking_levels
        .filter((t) => t && typeof t.label === 'string' && t.label.trim().length > 0)
        .map((t) => ({
          id: typeof t.id === 'string' && t.id.trim() ? t.id.trim() : t.label.trim().toLowerCase(),
          label: t.label.trim(),
          selected: Boolean(t.selected)
        }))
    : []
  const uiMode = normalizeBridgeUiMode(raw.ui_mode)
  const pageView = normalizeBridgePageView(raw.page_view)
  const snapshot: GeminiDesktopControlsSnapshot = {
    processInstanceId: typeof raw.process_instance_id === 'string' ? raw.process_instance_id : '',
    ...(uiMode ? { uiMode } : {}),
    ...(pageView ? { pageView } : {}),
    currentModel: typeof raw.current_model === 'string' ? raw.current_model.trim() : '',
    models,
    ...(typeof raw.thinking_level === 'string' && raw.thinking_level.trim()
      ? { thinkingLevel: raw.thinking_level.trim() }
      : {}),
    thinkingLevels,
    deepResearchEnabled: Boolean(raw.deep_research_enabled),
    deepResearchAvailable: Boolean(raw.deep_research_available),
    foregroundUnchanged: raw.foreground_unchanged !== false
  }
  return {
    ok: true,
    controls: snapshot,
    foregroundUnchanged: snapshot.foregroundUnchanged
  }
}

export function buildInteractiveCardKey(cards: readonly GeminiDesktopInteractiveCard[]): string {
  return cards
    .map(
      (c) =>
        `${c.fingerprint}:${c.actions.map((a) => `${a.name}=${a.selected ? '1' : '0'}`).join(',')}`
    )
    .join('|')
}

export function reconcilePolledInteractiveCards(params: {
  poll: {
    interactive_cards?: readonly BridgeInteractiveCardWire[]
    safety_state?: GeminiDesktopSafetyState
    process_instance_id?: string
  }
  allowPush: boolean
  lastKey: string
  sessionId: string
  fallbackInstanceId: string
  emit: (event: GeminiDesktopBridgeEvent) => void
}): { cards: GeminiDesktopInteractiveCard[]; nextKey: string } {
  if (!params.allowPush) {
    if (params.lastKey !== '') {
      params.emit({
        type: 'interactive_cards',
        sessionId: params.sessionId,
        processInstanceId: params.fallbackInstanceId,
        cards: []
      })
    }
    return { cards: [], nextKey: '' }
  }
  return syncPolledInteractiveCards(
    params.poll,
    params.lastKey,
    params.sessionId,
    params.fallbackInstanceId,
    params.emit
  )
}

export function syncPolledInteractiveCards(
  poll: {
    interactive_cards?: readonly BridgeInteractiveCardWire[]
    safety_state?: GeminiDesktopSafetyState
    process_instance_id?: string
  },
  lastKey: string,
  sessionId: string,
  fallbackInstanceId: string,
  emit: (event: GeminiDesktopBridgeEvent) => void
): { cards: GeminiDesktopInteractiveCard[]; nextKey: string } {
  const cards = normalizeWireInteractiveCards(poll.interactive_cards, poll.safety_state)
  const nextKey = buildInteractiveCardKey(cards)
  if (nextKey !== lastKey) {
    emit({
      type: 'interactive_cards',
      sessionId,
      processInstanceId: poll.process_instance_id || fallbackInstanceId,
      cards
    })
  }
  return { cards, nextKey }
}

export function buildChatAndEditorHealthItems(params: {
  chatModeOk: boolean
  isTaskMode?: boolean
  isNonChatPage: boolean
  nonChatPageName: string
  editorReadyOk: boolean
  editorFound: boolean
  busy: boolean
  editorEmpty: boolean
}): GeminiDesktopHealthCheckItem[] {
  const chatItem: GeminiDesktopHealthCheckItem = {
    id: 'chat_mode',
    label: '处于对话或工作模式',
    status: params.chatModeOk ? 'pass' : 'fail',
    detail: params.chatModeOk
      ? params.isTaskMode
        ? '当前为工作模式（Task Mode）'
        : '当前为对话模式（Chat Mode）'
      : params.isNonChatPage
        ? `桌面端当前停留在非交互页（${params.nonChatPageName || '设置/内容库'}），请先切回对话或工作页`
        : '桌面端当前不在对话或工作模式',
    ...(params.chatModeOk
      ? {}
      : {
          actionHint: params.isNonChatPage
            ? '请在桌面 2 点击左侧「新建对话 / 任务」切回交互界面后刷新。'
            : '请切回对话模式或工作模式后重新检查。'
        })
  }
  const editorItem: GeminiDesktopHealthCheckItem = params.isNonChatPage
    ? {
        id: 'editor_ready',
        label: '输入框空闲且为空',
        status: 'warn',
        detail: '等待切回对话页后自动检测输入框状态'
      }
    : {
        id: 'editor_ready',
        label: '输入框空闲且为空',
        status: params.editorReadyOk ? 'pass' : 'fail',
        detail: !params.editorFound
          ? '未找到聊天输入框（可能未登录或界面改版）'
          : params.busy
            ? 'Gemini 桌面端正在生成回答，当前忙碌'
            : !params.editorEmpty
              ? '桌面端输入框内已有未发内容，为防误拼接已拦截'
              : '输入框空闲且为空，可安全写入',
        ...(params.editorReadyOk
          ? {}
          : { actionHint: '请等待桌面端回复结束并清空其输入框后再试。' })
      }
  return [chatItem, editorItem]
}
