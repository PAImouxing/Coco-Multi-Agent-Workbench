import { redactAndTruncateApiText } from './custom-api-protocol-urls'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const readString = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

function dedupeOrdered(items: readonly string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of items) {
    const clean = item.trim()
    if (clean && !seen.has(clean)) {
      seen.add(clean)
      out.push(clean)
    }
  }
  return out
}

function extractErrorPayloadMessage(payload: Record<string, unknown>, apiKey: string): string {
  const nested = isRecord(payload.error) ? readString(payload.error.message) : ''
  const detail = nested || readString(payload.message) || readString(payload.error)
  return detail ? redactAndTruncateApiText(detail, apiKey, 240) : ''
}

export function extractHttpErrorSummary(status: number, bodyText: string, apiKey: string): string {
  const trimmed = bodyText.trim()
  if (!trimmed) {
    return `HTTP ${status}`
  }
  try {
    const parsed: unknown = JSON.parse(trimmed)
    if (isRecord(parsed)) {
      const detail = extractErrorPayloadMessage(parsed, apiKey)
      if (detail) {
        return `HTTP ${status}: ${detail}`
      }
    }
  } catch {
    // 非 JSON 错误体先完整脱敏再截断展示
  }
  return `HTTP ${status}: ${redactAndTruncateApiText(trimmed, apiKey, 240)}`
}

export type ParsedCatalogResult =
  | { recognized: true; models: string[] }
  | { recognized: false; error: string }

export function parseOpenAiOrAnthropicModels(
  payload: unknown,
  apiKey: string
): ParsedCatalogResult {
  if (!isRecord(payload)) {
    return { recognized: false, error: '模型列表接口返回了无法识别的响应结构，已保留原模型目录。' }
  }
  if ((payload.error !== undefined && payload.error !== null) || payload.ok === false) {
    const detail = extractErrorPayloadMessage(payload, apiKey)
    return {
      recognized: false,
      error: detail
        ? `模型列表接口返回错误：${detail}`
        : '模型列表接口返回错误响应，已保留原模型目录。'
    }
  }
  const dataList = Array.isArray(payload.data) ? payload.data : null
  const modelsList = Array.isArray(payload.models) ? payload.models : null
  if (!dataList && !modelsList) {
    return { recognized: false, error: '模型列表接口未返回有效的模型目录结构，已保留原模型目录。' }
  }
  const found: string[] = []
  if (dataList) {
    for (const item of dataList) {
      if (!isRecord(item)) {
        return { recognized: false, error: '模型列表接口包含损坏的模型条目，已保留原模型目录。' }
      }
      const id = readString(item.id)
      if (!id) {
        return {
          recognized: false,
          error: '模型列表接口包含缺少有效 ID 的条目，已保留原模型目录。'
        }
      }
      found.push(id)
    }
  }
  if (modelsList) {
    for (const item of modelsList) {
      if (typeof item === 'string') {
        const clean = item.trim()
        if (!clean) {
          return { recognized: false, error: '模型列表接口包含空白模型条目，已保留原模型目录。' }
        }
        found.push(clean)
      } else if (isRecord(item)) {
        const id = readString(item.id) || readString(item.name)
        if (!id) {
          return {
            recognized: false,
            error: '模型列表接口包含缺少有效名称的条目，已保留原模型目录。'
          }
        }
        found.push(id)
      } else {
        return { recognized: false, error: '模型列表接口包含损坏的模型条目，已保留原模型目录。' }
      }
    }
  }
  return { recognized: true, models: dedupeOrdered(found) }
}

export type GoogleModelCandidate = { id: string; supportsGenerateContent: boolean }

export function parseGoogleModelsPage(
  payload: unknown,
  apiKey: string
):
  | { recognized: true; items: GoogleModelCandidate[]; nextPageToken: string }
  | { recognized: false; error: string } {
  if (!isRecord(payload)) {
    return { recognized: false, error: '模型列表接口返回了无法识别的响应结构，已保留原模型目录。' }
  }
  if ((payload.error !== undefined && payload.error !== null) || payload.ok === false) {
    const detail = extractErrorPayloadMessage(payload, apiKey)
    return {
      recognized: false,
      error: detail
        ? `模型列表接口返回错误：${detail}`
        : '模型列表接口返回错误响应，已保留原模型目录。'
    }
  }
  if (!Array.isArray(payload.models)) {
    return {
      recognized: false,
      error: 'Google 模型列表接口缺少 models 目录数组，已保留原模型目录。'
    }
  }
  const items: GoogleModelCandidate[] = []
  for (const entry of payload.models) {
    if (!isRecord(entry) || typeof entry.name !== 'string') {
      return {
        recognized: false,
        error: 'Google 模型列表接口包含损坏的模型条目，已保留原模型目录。'
      }
    }
    const id = entry.name.trim().replace(/^models\//, '')
    if (!id) {
      return {
        recognized: false,
        error: 'Google 模型列表接口包含空白模型名称，已保留原模型目录。'
      }
    }
    if (
      entry.supportedGenerationMethods !== undefined &&
      (!Array.isArray(entry.supportedGenerationMethods) ||
        entry.supportedGenerationMethods.some((m) => typeof m !== 'string'))
    ) {
      return {
        recognized: false,
        error: 'Google 模型列表接口包含损坏的能力声明字段，已保留原模型目录。'
      }
    }
    const methods = Array.isArray(entry.supportedGenerationMethods)
      ? entry.supportedGenerationMethods
      : []
    items.push({ id, supportsGenerateContent: methods.includes('generateContent') })
  }
  if (
    payload.nextPageToken !== undefined &&
    (typeof payload.nextPageToken !== 'string' ||
      (payload.nextPageToken.length > 0 && !payload.nextPageToken.trim()))
  ) {
    return {
      recognized: false,
      error: 'Google 模型列表接口分页标记字段损坏，已保留原模型目录。'
    }
  }
  return {
    recognized: true,
    items,
    nextPageToken: typeof payload.nextPageToken === 'string' ? payload.nextPageToken.trim() : ''
  }
}

export function finalizeGoogleModels(candidates: readonly GoogleModelCandidate[]): string[] {
  const preferred = candidates.filter((item) => item.supportsGenerateContent)
  return dedupeOrdered((preferred.length > 0 ? preferred : candidates).map((item) => item.id))
}
