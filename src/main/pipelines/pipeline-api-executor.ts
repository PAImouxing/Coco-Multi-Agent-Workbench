import type { ResolvedCustomApiToken } from '../../shared/api-tokens/custom-api-tokens'
import {
  PIPELINE_MAX_API_TOOL_ROUNDS,
  type PipelineFailureClass,
  type PipelineStepPermission
} from '../../shared/pipelines/pipeline-types'
import {
  createGuardedCustomApiFetch,
  resolveElectronSessionProxy,
  type CustomApiDnsLookup,
  type CustomApiPinnedTransportFetch
} from '../api-tokens/custom-api-guarded-fetch'
import { containsApiSecret, redactApiSecret } from '../api-tokens/custom-api-protocol-urls'
import { electronHttpClient } from '../host/electron-http-client'
import {
  invokeCustomApiProvider,
  type PipelineFetchImpl,
  type ProviderMessage
} from './pipeline-api-providers'
import {
  buildSandboxToolSchemas,
  executeSandboxTool,
  resolveSafeSandboxPath
} from './pipeline-sandbox-tools'

export { resolveSafeSandboxPath }
export type { PipelineFetchImpl }

export type PipelineApiExecutionResult = {
  ok: boolean
  outputText: string
  logTail: string
  toolRoundsUsed: number
  durationMs: number
  failureClass: PipelineFailureClass | null
  errorMessage: string | null
}

function containsSecretInToolValue(value: unknown, secret: string): boolean {
  if (typeof value === 'string') {
    return containsApiSecret(value, secret)
  }
  if (Array.isArray(value)) {
    return value.some((item) => containsSecretInToolValue(item, secret))
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).some(
      ([k, v]) => containsApiSecret(k, secret) || containsSecretInToolValue(v, secret)
    )
  }
  return false
}

function defaultBaseFetch(input: string, init?: RequestInit): Promise<Response> {
  if (typeof process !== 'undefined' && process.versions?.electron) {
    return electronHttpClient.fetch(input, init)
  }
  return fetch(input, init)
}

function defaultModelForProvider(token: ResolvedCustomApiToken): string {
  if (token.defaultModel.trim()) {
    return token.defaultModel.trim()
  }
  if (token.models[0]?.trim()) {
    return token.models[0].trim()
  }
  if (token.provider === 'anthropic') {
    return 'claude-sonnet-4-6'
  }
  if (token.provider === 'google') {
    return 'gemini-2.5-pro'
  }
  return 'gpt-4o'
}

export async function runPipelineApiTokenStep(params: {
  token: ResolvedCustomApiToken
  modelOverride?: string
  permission: PipelineStepPermission
  workDir: string
  prompt: string
  timeoutSec: number
  maxToolRounds?: number
  signal?: AbortSignal
  fetchImpl?: PipelineFetchImpl
  directTransport?: CustomApiPinnedTransportFetch
  dnsLookup?: CustomApiDnsLookup
}): Promise<PipelineApiExecutionResult> {
  const startedAt = Date.now()
  const fetchImpl = createGuardedCustomApiFetch({
    baseFetch: params.fetchImpl ?? defaultBaseFetch,
    directTransport: params.directTransport,
    usePinnedDirectByDefault: !params.fetchImpl,
    dnsLookup: params.dnsLookup,
    enforceDnsCheck: params.dnsLookup || params.directTransport ? true : !params.fetchImpl,
    resolveProxy:
      params.fetchImpl ||
      params.directTransport ||
      !(typeof process !== 'undefined' && Boolean(process.versions?.electron))
        ? undefined
        : resolveElectronSessionProxy(() => electronHttpClient.proxySession())
  })
  const allowWrite = params.permission === 'workspace-write'
  const model = params.modelOverride?.trim() || defaultModelForProvider(params.token)
  const maxRounds = Math.max(
    1,
    Math.min(PIPELINE_MAX_API_TOOL_ROUNDS, params.maxToolRounds ?? PIPELINE_MAX_API_TOOL_ROUNDS)
  )
  const tools = buildSandboxToolSchemas(allowWrite)
  const logs: string[] = []

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(
    () => {
      timedOut = true
      controller.abort()
    },
    Math.max(10, params.timeoutSec) * 1000
  )

  const onExternalAbort = (): void => controller.abort()
  if (params.signal) {
    if (params.signal.aborted) {
      controller.abort()
    } else {
      params.signal.addEventListener('abort', onExternalAbort, { once: true })
    }
  }

  const systemPrompt = allowWrite
    ? '你是 Coco Bot 团队无状态机械流水线的隔离写码步骤执行器。请使用提供的文件工具在隔离工作区内精准完成改动，严禁尝试访问工作区之外的路径。完成后请用简洁中文总结修改的文件与核心变更。'
    : '你是 Coco Bot 团队无状态机械流水线的只读分析步骤执行器。可使用只读工具查看工作区文件，严禁修改任何文件，请直接输出清晰、可执行的 Markdown 契约报告。'

  const messages: ProviderMessage[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: params.prompt }
  ]

  let useTools = true
  let toolRoundsUsed = 0
  let lastText = ''

  try {
    for (let round = 0; round <= maxRounds; round += 1) {
      const response = await invokeCustomApiProvider({
        fetchImpl,
        token: params.token,
        model,
        messages,
        tools,
        useTools,
        signal: controller.signal
      })

      if (!response.ok) {
        const safeBody = redactApiSecret(response.body, params.token.apiKey).slice(0, 800)
        if (useTools && response.status === 400 && /tool|function|unsupported/i.test(safeBody)) {
          useTools = false
          if (!allowWrite) {
            logs.push('[compat] 该模型端点不支持 tools，已自动切换纯文本只读模式重试。')
            continue
          }
          return {
            ok: false,
            outputText: '',
            logTail: safeBody,
            toolRoundsUsed,
            durationMs: Math.max(0, Date.now() - startedAt),
            failureClass: 'agent_error',
            errorMessage: `模型「${model}」的 API 端点不支持工具调用（Function Calling），无法在隔离写码步自动改写文件。请将该写码步切换为支持工具调用的 API 模型或本机 CLI。`
          }
        }
        const authError = response.status === 401 || response.status === 403
        return {
          ok: false,
          outputText: '',
          logTail: safeBody,
          toolRoundsUsed,
          durationMs: Math.max(0, Date.now() - startedAt),
          failureClass: authError ? 'auth_blocked' : 'agent_error',
          errorMessage: authError
            ? `API 令牌鉴权失败（HTTP ${response.status}），请检查「设置 → 代理与 API Key」中的令牌与权限。`
            : `API 调用失败（HTTP ${response.status}）：${safeBody}`
        }
      }

      const { text, toolCalls } = response.turn
      const safeText = redactApiSecret(text, params.token.apiKey)
      if (safeText) {
        lastText = safeText
      }
      if (toolCalls.length === 0) {
        return {
          ok: true,
          outputText: redactApiSecret(lastText || 'API 令牌步骤执行完成。', params.token.apiKey),
          logTail: redactApiSecret(logs.join('\n'), params.token.apiKey),
          toolRoundsUsed,
          durationMs: Math.max(0, Date.now() - startedAt),
          failureClass: null,
          errorMessage: null
        }
      }

      toolRoundsUsed += 1
      if (toolRoundsUsed > maxRounds) {
        return {
          ok: false,
          outputText: redactApiSecret(lastText, params.token.apiKey),
          logTail: redactApiSecret(logs.join('\n'), params.token.apiKey),
          toolRoundsUsed: maxRounds,
          durationMs: Math.max(0, Date.now() - startedAt),
          failureClass: 'agent_error',
          errorMessage: `API 令牌步骤工具调用达到硬上限（${maxRounds} 轮），为防止死循环耗尽额度已自动熔断。`
        }
      }

      messages.push({ role: 'assistant', content: safeText, toolCalls })
      for (const call of toolCalls) {
        if (containsSecretInToolValue(call.args, params.token.apiKey)) {
          const blockedMsg =
            '错误：工具调用参数包含敏感 API 密钥，为防止密钥明文写入工作区已拦截本次操作。'
          logs.push(`[tool #${toolRoundsUsed}] ${call.name} -> ${blockedMsg}`)
          messages.push({
            role: 'tool',
            toolCallId: call.id,
            toolName: call.name,
            content: blockedMsg
          })
          continue
        }
        const toolOpts = { forbiddenSecret: params.token.apiKey }
        const result = await executeSandboxTool(
          params.workDir,
          allowWrite,
          call.name,
          call.args,
          toolOpts
        )
        const safeResult = redactApiSecret(result, params.token.apiKey)
        const logLine = `[tool #${toolRoundsUsed}] ${call.name}(${JSON.stringify(call.args).slice(0, 120)}) -> ${safeResult.slice(0, 140)}`
        logs.push(redactApiSecret(logLine, params.token.apiKey))
        messages.push({
          role: 'tool',
          toolCallId: call.id,
          toolName: call.name,
          content: safeResult
        })
      }
    }

    return {
      ok: true,
      outputText: redactApiSecret(lastText || 'API 令牌步骤执行完成。', params.token.apiKey),
      logTail: redactApiSecret(logs.join('\n'), params.token.apiKey),
      toolRoundsUsed,
      durationMs: Math.max(0, Date.now() - startedAt),
      failureClass: null,
      errorMessage: null
    }
  } catch (error) {
    const safeMsg = redactApiSecret(
      error instanceof Error ? error.message : String(error),
      params.token.apiKey
    )
    const safeOutput = redactApiSecret(lastText, params.token.apiKey)
    const safeLogTail = redactApiSecret(logs.join('\n'), params.token.apiKey)
    if (params.signal?.aborted) {
      return {
        ok: false,
        outputText: safeOutput,
        logTail: safeLogTail,
        toolRoundsUsed,
        durationMs: Math.max(0, Date.now() - startedAt),
        failureClass: 'cancelled',
        errorMessage: 'API 令牌步骤已被手动停止。'
      }
    }
    if (timedOut) {
      return {
        ok: false,
        outputText: safeOutput,
        logTail: safeLogTail,
        toolRoundsUsed,
        durationMs: Math.max(0, Date.now() - startedAt),
        failureClass: 'timeout',
        errorMessage: `API 令牌步骤超过 ${params.timeoutSec} 秒未响应已超时中断。`
      }
    }
    return {
      ok: false,
      outputText: safeOutput,
      logTail: safeLogTail,
      toolRoundsUsed,
      durationMs: Math.max(0, Date.now() - startedAt),
      failureClass: 'agent_error',
      errorMessage: `API 请求网络或协议异常：${safeMsg}`
    }
  } finally {
    clearTimeout(timer)
    params.signal?.removeEventListener('abort', onExternalAbort)
  }
}
