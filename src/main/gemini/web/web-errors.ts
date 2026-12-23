export type GeminiWebSafetyWallCode =
  | 'captcha'
  | 'auth_wall'
  | 'rate_limited'
  | 'dom_mismatch'
  | 'browser_rejected'

export type GeminiWebErrorCode =
  | GeminiWebSafetyWallCode
  | 'consent_required'
  | 'single_flight_busy'
  | 'cooldown_active'
  | 'circuit_tripped'
  | 'unknown_send_result'
  | 'browser_not_found'
  | 'window_helper_failed'
  | 'ws_handshake_timeout'
  | 'ws_disconnected'
  | 'ws_request_timeout'
  | 'stop_unconfirmed'
  | 'model_switch_failed'
  | 'mode_switch_failed'
  | 'deep_research_toggle_failed'
  | 'invalid_text'
  | 'attachment_too_large'
  | 'attachment_total_too_large'
  | 'attachment_upload_failed'
  | 'attachment_not_ready'
  | 'image_fetch_failed'
  | 'card_expired'
  | 'card_session_mismatch'
  | 'card_action_not_found'
  | 'stream_first_token_timeout'
  | 'stream_idle_timeout'
  | 'stream_total_timeout'
  | 'model_mismatch'
  | 'mode_mismatch'
  | 'session_anchor_mismatch'

export type GeminiWebMappedError = {
  code: GeminiWebErrorCode
  message: string
  actionHint: string
  retryable: boolean
  detail?: string
}

type ErrorCatalogEntry = {
  message: string
  actionHint: string
  retryable: boolean
}

const SAFETY_WALL_CODES: ReadonlySet<string> = new Set<GeminiWebSafetyWallCode>([
  'captcha',
  'auth_wall',
  'rate_limited',
  'dom_mismatch',
  'browser_rejected'
])

const ERROR_CATALOG: Record<GeminiWebErrorCode, ErrorCatalogEntry> = {
  consent_required: {
    message: '尚未签署 Gemini Web 桥接知情同意书，无法执行网页交互。',
    actionHint: '请先阅读并确认 web-v1 知情同意书后再重试。',
    retryable: false
  },
  single_flight_busy: {
    message: '当前已有正在进行的 Gemini Web 任务，无法并发发送。',
    actionHint: '请等待当前回复完成或先停止当前任务后再发送。',
    retryable: true
  },
  cooldown_active: {
    message: '发送过于频繁，防连点保护正在冷却中。',
    actionHint: '请等待 2 秒冷却结束后再发送下一条消息。',
    retryable: true
  },
  circuit_tripped: {
    message: 'Gemini Web 桥接已触发安全熔断，已暂停自动交互。',
    actionHint: '请打开隔离浏览器窗口处理验证或页面异常，确认恢复后执行健康检查解除熔断。',
    retryable: false
  },
  captcha: {
    message: '检测到 Gemini 网页弹出人机验证，已自动熔断并停止操作。',
    actionHint: '请点击「打开 Gemini 验证」手动完成验证，切勿自动绕过。',
    retryable: false
  },
  auth_wall: {
    message: '检测到 Gemini 网页需要登录或会话已失效，已自动熔断。',
    actionHint: '请点击「打开 Gemini 验证」在隔离窗口中手动登录账号后重试。',
    retryable: false
  },
  rate_limited: {
    message: 'Gemini 官方网页返回限流提示，已自动熔断保护账号安全。',
    actionHint: '请稍作等待并在隔离窗口确认恢复正常后再继续。',
    retryable: false
  },
  dom_mismatch: {
    message: 'Gemini 网页结构与扩展预期不匹配，已自动熔断防止误操作。',
    actionHint: '请打开隔离窗口核对页面状态，必要时更新扩展适配后再试。',
    retryable: false
  },
  browser_rejected: {
    message: '远端服务拒绝受控浏览器访问，已立即触发熔断并停止连接。',
    actionHint: '请勿尝试绕过限制；请核对浏览器环境或在隔离窗口确认后改用其他官方接入方式。',
    retryable: false
  },
  unknown_send_result: {
    message: '发送过程中连接中断或超时，结果状态不明；为防重复提交已冻结当前会话且不会自动重发。',
    actionHint: '请打开隔离窗口确认消息是否已发出，核对完成后手动解除冻结再操作。',
    retryable: false
  },
  browser_not_found: {
    message: '未检测到可用的 Microsoft Edge 或 Google Chrome 浏览器。',
    actionHint: '请先安装 Microsoft Edge（推荐）或 Google Chrome 后重新启用。',
    retryable: false
  },
  window_helper_failed: {
    message: '隔离浏览器窗口助手启动或控制失败。',
    actionHint: '请检查本地窗口助手组件完整性，或重新启动 Gemini Web 桥接。',
    retryable: true
  },
  ws_handshake_timeout: {
    message: '隔离浏览器已启动，但扩展未在限定时间内完成本机通信握手。',
    actionHint: '请打开浏览器扩展页检查扩展是否已启用且未被安全软件拦截。',
    retryable: true
  },
  ws_disconnected: {
    message: '与 Gemini Web 浏览器扩展的本机连接已断开。',
    actionHint: '请重新连接或执行健康检查以恢复桥接会话。',
    retryable: true
  },
  ws_request_timeout: {
    message: '等待 Gemini Web 扩展响应超时。',
    actionHint: '请检查隔离窗口中的网页是否卡顿或需要人工处理后重试。',
    retryable: true
  },
  stop_unconfirmed: {
    message: '未能确认停止生成，网页任务可能仍在运行，请打开隔离窗口核对后再操作。',
    actionHint: '请点击「打开 Gemini 验证」查看隔离窗口中的实际生成状态。',
    retryable: false
  },
  model_switch_failed: {
    message: '切换 Gemini 网页模型或思考深度失败，回读状态与目标不一致。',
    actionHint: '请打开隔离窗口检查当前账号是否支持该模型选项后重试。',
    retryable: true
  },
  mode_switch_failed: {
    message: '切换 Gemini 网页 Chat/Task 模式失败，回读状态与目标不一致。',
    actionHint: '请打开隔离窗口确认当前页面是否支持目标模式后重试。',
    retryable: true
  },
  deep_research_toggle_failed: {
    message: '切换 Deep Research 开关失败，回读状态与目标不一致。',
    actionHint: '请打开隔离窗口检查 Deep Research 控件是否可用后重试。',
    retryable: true
  },
  invalid_text: {
    message: '发送内容不能为空。',
    actionHint: '请输入有效的提问内容后再发送。',
    retryable: false
  },
  attachment_too_large: {
    message: '单个附件体积超出允许上限（100 MB），无法上传。',
    actionHint: '请压缩或拆分文件后重新选择附件再发送。',
    retryable: false
  },
  attachment_total_too_large: {
    message: '本轮附件总体积超出允许上限（200 MB），无法上传。',
    actionHint: '请减少本轮附件数量或分多轮发送。',
    retryable: false
  },
  attachment_upload_failed: {
    message: '附件分块上传至 Gemini 网页失败。',
    actionHint: '请检查本地文件是否可读以及本机扩展连接状态后重试。',
    retryable: true
  },
  attachment_not_ready: {
    message: '附件已上传但网页端未在限定时间内完成就绪校验。',
    actionHint: '请打开隔离窗口确认附件是否被网页拒收或仍在处理中，确认后再重试。',
    retryable: true
  },
  image_fetch_failed: {
    message: '获取 Gemini 网页生成图失败，未能保存到本地缓存。',
    actionHint: '请打开隔离窗口查看原图，或稍后重试。',
    retryable: true
  },
  card_expired: {
    message: '该交互卡片已失效或已被使用，无法重复点击。',
    actionHint: '请重新扫描当前页面卡片或打开隔离窗口核对最新状态。',
    retryable: false
  },
  card_session_mismatch: {
    message: '交互卡片所属会话与当前会话不匹配，已拒绝点击。',
    actionHint: '请切换回对应会话或重新扫描当前页面卡片后再操作。',
    retryable: false
  },
  card_action_not_found: {
    message: '未在当前交互卡片中找到目标操作按钮，或按钮已从页面移除。',
    actionHint: '请重新扫描页面卡片或在隔离窗口中手动操作。',
    retryable: false
  },
  stream_first_token_timeout: {
    message:
      '等待 Gemini 网页首字响应超时，已保留当前状态且未自动重发，请打开隔离窗口确认是否仍在生成。',
    actionHint: '请打开隔离窗口确认页面是否仍在生成或存在异常，核对完成后手动解除冻结再操作。',
    retryable: false
  },
  stream_idle_timeout: {
    message: 'Gemini 网页生成中途长时间无新输出，已保留部分结果并标记为未完成，未自动重发。',
    actionHint: '请打开隔离窗口确认是否已完成或中断，核对完成后手动解除冻结再操作。',
    retryable: false
  },
  stream_total_timeout: {
    message: 'Gemini 网页本轮生成已达总时限，已保留部分结果并标记为未完成，未自动重发。',
    actionHint: '请打开隔离窗口查看完整输出或手动停止生成，核对完成后手动解除冻结再操作。',
    retryable: false
  },
  model_mismatch: {
    message: '当前 Gemini 网页实际选中的模型与期望选择不一致，已停止静默降级。',
    actionHint: '请重新切换目标模型或打开隔离窗口确认当前账号可用的模型选项。',
    retryable: true
  },
  mode_mismatch: {
    message: '当前 Gemini 网页实际所处模式与期望选择不一致，已停止静默降级。',
    actionHint: '请重新切换目标模式或打开隔离窗口确认当前页面支持的模式选项。',
    retryable: true
  },
  session_anchor_mismatch: {
    message: '当前 Gemini 网页会话锚点与目标会话不匹配，已阻止发送并保留草稿。',
    actionHint: '请打开隔离窗口确认当前所在对话标签页，或新建对话后重试。',
    retryable: false
  }
}

export const ALL_GEMINI_WEB_ERROR_CODES: readonly GeminiWebErrorCode[] = Object.keys(
  ERROR_CATALOG
).filter((code): code is GeminiWebErrorCode => Object.hasOwn(ERROR_CATALOG, code))

const MAX_DETAIL_LENGTH = 280

export function isSafetyWallCode(code: unknown): code is GeminiWebSafetyWallCode {
  return typeof code === 'string' && SAFETY_WALL_CODES.has(code)
}

export function isGeminiWebErrorCode(code: unknown): code is GeminiWebErrorCode {
  return typeof code === 'string' && Object.hasOwn(ERROR_CATALOG, code)
}

/**
 * Strips auth tokens, cookies, and long secret-like strings before exposing diagnostic details.
 */
export function redactErrorDetail(detail: unknown): string {
  if (detail === null || detail === undefined) {
    return ''
  }
  const raw = detail instanceof Error ? detail.message : String(detail)
  const sanitized = raw
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer ***')
    .replace(/(?:set-)?cookie\s*[:=]\s*[^\r\n;]+(?:;\s*[^\r\n]+)*/gi, 'cookie=***')
    .replace(
      /\b(token|reconnectToken|bootstrapToken|authorization|api[_-]?key|secret|password|sid|hsid|ssid|apisid|sapisid|__secure-[a-z0-9_-]+)\s*[:=]\s*["']?[^\s"',;}{]+["']?/gi,
      '$1=***'
    )
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '***')
    .replace(/\b[0-9a-f]{32,}\b/gi, '***')
    .replace(/\s+/g, ' ')
    .trim()
  return sanitized.length > MAX_DETAIL_LENGTH
    ? `${sanitized.slice(0, MAX_DETAIL_LENGTH - 3)}...`
    : sanitized
}

export function mapGeminiWebError(
  code: GeminiWebErrorCode,
  detail?: unknown
): GeminiWebMappedError {
  const entry = ERROR_CATALOG[code]
  const safeDetail = redactErrorDetail(detail)
  return safeDetail ? { code, ...entry, detail: safeDetail } : { code, ...entry }
}
