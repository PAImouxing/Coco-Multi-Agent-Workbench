import { net } from 'electron'
import type { ResolvedCustomApiToken } from '../../shared/api-tokens/custom-api-tokens'
import {
  PIPELINE_MAX_API_TOOL_ROUNDS,
  type PipelineFailureClass,
  type PipelineStepPermission
} from '../../shared/pipelines/pipeline-types'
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

function redactSecret(text: string, secret: string): string {
  if (!secret || secret.length < 6) {
    return text
  }
  return text.split(secret).join('[REDACTED_API_KEY]')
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

const defaultFetch: PipelineFetchImpl = (input, init) => net.fetch(input, init)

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
}): Promise<PipelineApiExecutionResult> {
  const startedAt = Date.now()
  const fetchImpl = params.fetchImpl ?? defaultFetch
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
        const safeBody = redactSecret(response.body, params.token.apiKey).slice(0, 800)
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
      if (text) {
        lastText = text
      }
      if (toolCalls.length === 0) {
        return {
          ok: true,
          outputText: lastText || 'API 令牌步骤执行完成。',
          logTail: logs.join('\n'),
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
          outputText: lastText,
          logTail: logs.join('\n'),
          toolRoundsUsed: maxRounds,
          durationMs: Math.max(0, Date.now() - startedAt),
          failureClass: 'agent_error',
          errorMessage: `API 令牌步骤工具调用达到硬上限（${maxRounds} 轮），为防止死循环耗尽额度已自动熔断。`
        }
      }

      messages.push({ role: 'assistant', content: text, toolCalls })
      for (const call of toolCalls) {
        const result = executeSandboxTool(params.workDir, allowWrite, call.name, call.args)
        logs.push(
          `[tool #${toolRoundsUsed}] ${call.name}(${JSON.stringify(call.args).slice(0, 120)}) -> ${result.slice(0, 140)}`
        )
        messages.push({ role: 'tool', toolCallId: call.id, toolName: call.name, content: result })
      }
    }

    return {
      ok: true,
      outputText: lastText || 'API 令牌步骤执行完成。',
      logTail: logs.join('\n'),
      toolRoundsUsed,
      durationMs: Math.max(0, Date.now() - startedAt),
      failureClass: null,
      errorMessage: null
    }
  } catch (error) {
    const safeMsg = redactSecret(
      error instanceof Error ? error.message : String(error),
      params.token.apiKey
    )
    if (params.signal?.aborted) {
      return {
        ok: false,
        outputText: lastText,
        logTail: logs.join('\n'),
        toolRoundsUsed,
        durationMs: Math.max(0, Date.now() - startedAt),
        failureClass: 'cancelled',
        errorMessage: 'API 令牌步骤已被手动停止。'
      }
    }
    if (timedOut) {
      return {
        ok: false,
        outputText: lastText,
        logTail: logs.join('\n'),
        toolRoundsUsed,
        durationMs: Math.max(0, Date.now() - startedAt),
        failureClass: 'timeout',
        errorMessage: `API 令牌步骤超过 ${params.timeoutSec} 秒未响应已超时中断。`
      }
    }
    return {
      ok: false,
      outputText: lastText,
      logTail: logs.join('\n'),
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
