import {
  resolveEffectiveBaseUrl,
  validateCustomApiBaseUrl,
  type CustomApiTokenProvider
} from '../../shared/api-tokens/custom-api-tokens'

export type ModelsListEndpointResult =
  | { ok: true; url: string; displayPath: string }
  | { ok: false; error: string }

export type ChatStreamEndpointResult = { ok: true; url: string } | { ok: false; error: string }

type NormalizedBase = { ok: true; origin: string; pathname: string } | { ok: false; error: string }

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '')
}

function normalizeEndpointBase(
  provider: CustomApiTokenProvider,
  rawBaseUrl?: string | null
): NormalizedBase {
  const effective = resolveEffectiveBaseUrl(provider, rawBaseUrl)
  if (!effective) {
    return { ok: false, error: '请先填写 Base URL 地址。' }
  }
  const validated = validateCustomApiBaseUrl(effective)
  if (!validated.ok) {
    return validated
  }
  const parsed = new URL(validated.normalizedUrl)
  const pathname = trimTrailingSlash(parsed.pathname)
  return { ok: true, origin: validated.origin, pathname }
}

function stripPathSuffix(pathname: string, suffix: string): string {
  if (pathname.endsWith(suffix)) {
    return trimTrailingSlash(pathname.slice(0, -suffix.length))
  }
  return pathname
}

function buildSecretVariants(secret?: string | null): string[] {
  if (!secret) {
    return []
  }
  const out: string[] = []
  const push = (val: string): void => {
    if (val.length > 0 && !out.includes(val)) {
      out.push(val)
    }
  }
  const trimmed = secret.trim()
  push(trimmed)
  push(secret)
  if (trimmed.length > 0) {
    push(encodeURIComponent(trimmed))
  }
  return out
}

export function redactApiSecret(text: string, secret?: string | null): string {
  if (!text) {
    return text
  }
  const variants = buildSecretVariants(secret)
  if (variants.length === 0) {
    return text
  }
  let output = text
  for (const variant of variants) {
    output = output.split(variant).join('[REDACTED_API_KEY]')
  }
  return output
}

/** 统一先对完整错误文本脱敏再截断，严防截断边界落在密钥内部导致部分明文泄露。 */
export function redactAndTruncateApiText(
  text: string,
  secret: string | null | undefined,
  maxLen: number
): string {
  if (!text) {
    return ''
  }
  return redactApiSecret(text, secret).trim().slice(0, maxLen)
}

export function containsApiSecret(text: string, secret?: string | null): boolean {
  if (!text) {
    return false
  }
  return buildSecretVariants(secret).some((variant) => text.includes(variant))
}

/** 跨 SSE chunk 精确前缀扣留脱敏器：正常文字 0 延迟直出，仅当尾部命中密钥前缀时扣留等待下一片拼接核验。 */
export class StreamingSecretRedactor {
  private readonly variants: string[]
  private tail = ''

  constructor(secret?: string | null) {
    this.variants = buildSecretVariants(secret)
  }

  private findPartialPrefixHold(text: string): number {
    let hold = 0
    for (const variant of this.variants) {
      const maxCheck = Math.min(text.length, variant.length - 1)
      for (let len = maxCheck; len > hold; len -= 1) {
        if (variant.startsWith(text.slice(text.length - len))) {
          hold = len
          break
        }
      }
    }
    return hold
  }

  push(chunk: string): string {
    if (!chunk) {
      return ''
    }
    if (this.variants.length === 0) {
      return chunk
    }
    let combined = this.tail + chunk
    for (const variant of this.variants) {
      combined = combined.split(variant).join('[REDACTED_API_KEY]')
    }
    const hold = this.findPartialPrefixHold(combined)
    if (hold === 0) {
      this.tail = ''
      return combined
    }
    const safeEnd = combined.length - hold
    this.tail = combined.slice(safeEnd)
    return combined.slice(0, safeEnd)
  }

  flush(): string {
    if (!this.tail) {
      return ''
    }
    let out = this.tail
    this.tail = ''
    for (const variant of this.variants) {
      out = out.split(variant).join('[REDACTED_API_KEY]')
    }
    return out
  }
}

export function buildModelsListEndpoint(
  provider: CustomApiTokenProvider,
  rawBaseUrl?: string | null
): ModelsListEndpointResult {
  const base = normalizeEndpointBase(provider, rawBaseUrl)
  if (!base.ok) {
    return base
  }

  let finalPath: string
  if (provider === 'openai' || provider === 'openai-compatible') {
    const stripped = stripPathSuffix(base.pathname, '/chat/completions')
    if (stripped.endsWith('/models')) {
      finalPath = stripped
    } else if (!stripped || stripped === '/') {
      finalPath = '/v1/models'
    } else {
      finalPath = `${stripped}/models`
    }
  } else if (provider === 'anthropic') {
    const stripped = stripPathSuffix(base.pathname, '/messages')
    if (stripped.endsWith('/models')) {
      finalPath = stripped
    } else if (!stripped || stripped === '/') {
      finalPath = '/v1/models'
    } else if (stripped.endsWith('/v1')) {
      finalPath = `${stripped}/models`
    } else {
      finalPath = `${stripped}/v1/models`
    }
  } else {
    if (base.pathname.endsWith('/models')) {
      finalPath = base.pathname
    } else if (base.pathname.endsWith('/v1beta') || base.pathname.endsWith('/v1')) {
      finalPath = `${base.pathname}/models`
    } else {
      finalPath = `${base.pathname}/v1beta/models`
    }
  }

  return {
    ok: true,
    url: `${base.origin}${finalPath}`,
    displayPath: finalPath
  }
}

export function buildChatStreamEndpoint(
  provider: CustomApiTokenProvider,
  rawBaseUrl: string | null | undefined,
  model: string
): ChatStreamEndpointResult {
  const base = normalizeEndpointBase(provider, rawBaseUrl)
  if (!base.ok) {
    return base
  }

  if (provider === 'openai' || provider === 'openai-compatible') {
    if (base.pathname.endsWith('/chat/completions')) {
      return { ok: true, url: `${base.origin}${base.pathname}` }
    }
    const suffix =
      !base.pathname || base.pathname === '/' ? '/v1/chat/completions' : '/chat/completions'
    return { ok: true, url: `${base.origin}${base.pathname}${suffix}` }
  }

  if (provider === 'anthropic') {
    if (base.pathname.endsWith('/messages')) {
      return { ok: true, url: `${base.origin}${base.pathname}` }
    }
    const suffix = base.pathname.endsWith('/v1') ? '/messages' : '/v1/messages'
    return { ok: true, url: `${base.origin}${base.pathname}${suffix}` }
  }

  const normalizedModel = model.trim().replace(/^models\//, '')
  if (!normalizedModel) {
    return { ok: false, error: '请先选择有效的模型名称。' }
  }
  const encoded = encodeURIComponent(normalizedModel)
  const prefix =
    base.pathname.endsWith('/v1beta') || base.pathname.endsWith('/v1')
      ? base.pathname
      : `${base.pathname}/v1beta`
  return {
    ok: true,
    url: `${base.origin}${prefix}/models/${encoded}:streamGenerateContent?alt=sse`
  }
}

export function buildProviderAuthHeaders(
  provider: CustomApiTokenProvider,
  apiKey: string
): Record<string, string> {
  if (provider === 'anthropic') {
    return {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    }
  }
  if (provider === 'google') {
    return { 'x-goog-api-key': apiKey }
  }
  return { Authorization: `Bearer ${apiKey}` }
}
