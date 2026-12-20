import type { ApiReasoningEffort, CustomApiTokenProvider } from './custom-api-tokens'

const GOOGLE_REASONING_RE = /(?:gemini-2\.5|gemini-3|thinking)/i
const ANTHROPIC_REASONING_RE = /(?:claude-(?:3-7|3\.7|sonnet-4|opus-4|haiku-4-5|haiku-4\.5|4))/i
const OPENAI_REASONING_RE = /(?:^|\/)(?:o1|o3|o4|gpt-5)(?:$|[-.])/i
// Why: base gpt-5 / gpt-5-mini / gpt-5-nano / gpt-5.1 cap at `high`; only gpt-5.2+ and gpt-5.1-codex-max accept `xhigh`.
const OPENAI_XHIGH_REASONING_RE =
  /(?:^|\/)gpt-5(?:\.(?:[2-9]|\d{2,})(?:$|[-.])|\.1-codex-max(?:$|[-.]))/i
const COMPATIBLE_REASONING_RE =
  /(?:deepseek-r1|deepseek-reasoner|qwq|qwen3|glm-4\.5|glm-z1|kimi-k2-thinking|grok-3-mini|minimax-m1|thinking|reasoner)/i

/** Returns whether an OpenAI model officially accepts `xhigh` reasoning effort. */
export function supportsOpenAiXhighReasoningEffort(modelId: string | null | undefined): boolean {
  const cleanModel = (modelId ?? '').trim()
  return cleanModel.length > 0 && OPENAI_XHIGH_REASONING_RE.test(cleanModel)
}

/** Shared single-source-of-truth for supported composer and wire reasoning levels per API provider/model. */
export function resolveApiModelReasoningEfforts(
  provider: CustomApiTokenProvider | null | undefined,
  modelId: string | null | undefined
): readonly ApiReasoningEffort[] {
  const cleanModel = (modelId ?? '').trim()
  if (!provider || !cleanModel) {
    return []
  }
  if (provider === 'google') {
    return GOOGLE_REASONING_RE.test(cleanModel) ? ['low', 'medium', 'high'] : []
  }
  if (provider === 'anthropic') {
    return ANTHROPIC_REASONING_RE.test(cleanModel) ? ['low', 'medium', 'high', 'xhigh'] : []
  }
  if (provider === 'openai') {
    if (!OPENAI_REASONING_RE.test(cleanModel)) {
      return []
    }
    return supportsOpenAiXhighReasoningEffort(cleanModel)
      ? ['low', 'medium', 'high', 'xhigh']
      : ['low', 'medium', 'high']
  }
  if (
    OPENAI_REASONING_RE.test(cleanModel) ||
    GOOGLE_REASONING_RE.test(cleanModel) ||
    ANTHROPIC_REASONING_RE.test(cleanModel) ||
    COMPATIBLE_REASONING_RE.test(cleanModel)
  ) {
    return ['low', 'medium', 'high']
  }
  return []
}

/** Clamps a normalized reasoning effort to the highest level supported by the target provider/model. */
export function clampApiReasoningEffort(
  provider: CustomApiTokenProvider,
  modelId: string,
  effort: ApiReasoningEffort | undefined
): ApiReasoningEffort | undefined {
  if (!effort) {
    return undefined
  }
  const supported = resolveApiModelReasoningEfforts(provider, modelId)
  if (supported.length === 0) {
    if (provider === 'openai-compatible') {
      return effort === 'xhigh' ? 'high' : effort
    }
    return undefined
  }
  if (supported.includes(effort)) {
    return effort
  }
  return supported.at(-1)
}
