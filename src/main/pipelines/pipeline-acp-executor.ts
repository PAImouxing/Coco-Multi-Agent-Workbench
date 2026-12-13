import { createOutputSink } from '@orca/process-host/bounded-output-sink'
import { spawnSourceControlAgent } from '../text-generation/execution/source-control-agent-launch'
import { killSourceControlAgentProcess } from '../text-generation/execution/source-control-agent-termination'
import type { PipelineCliExecutionResult } from './pipeline-cli-executor'
import {
  AcpCallError,
  decodeStderrTail,
  formatAcpErrorText,
  isWriteLikePermissionRequest,
  MAX_ACP_STDERR_BYTES,
  pickPermissionOptionId,
  type AcpJsonRpcMessage,
  type AcpPendingRequest
} from './pipeline-acp-protocol'
import {
  formatCliAuthBlockedMessage,
  isAuthBlockedErrorText,
  sanitizePipelineChildEnv
} from './pipeline-cli-guardrails'
import type { PipelineStepPermission } from '../../shared/pipelines/pipeline-types'

export async function runPipelineAcpStep(params: {
  cliId: string
  cliCommand: string
  acpArgs: readonly string[]
  permission: PipelineStepPermission
  cwd: string
  prompt: string
  timeoutSec: number
  signal?: AbortSignal
  env?: NodeJS.ProcessEnv
}): Promise<PipelineCliExecutionResult> {
  const startedAt = Date.now()
  const tokens = params.cliCommand.trim().split(/\s+/).filter(Boolean)
  const binary = tokens[0] ?? params.cliCommand.trim()
  const launchArgs = [...tokens.slice(1), ...params.acpArgs]
  const isReadOnly = params.permission === 'read-only'

  const stderrSink = createOutputSink(MAX_ACP_STDERR_BYTES, 'tail')
  const logs: string[] = []
  const answerParts: string[] = ['']
  let nextRpcId = 0
  let pending: AcpPendingRequest | null = null
  let childExited = false
  let exitCode: number | null = null
  let timedOut = false
  let cancelled = false

  const child = spawnSourceControlAgent({
    binary,
    args: launchArgs,
    cwd: params.cwd,
    useCwdForNative: true,
    stdinMode: 'pipe',
    env: sanitizePipelineChildEnv(process.env, params.env)
  })

  const buildLogTail = (): string => {
    const stderr = decodeStderrTail(stderrSink)
    return [...logs, stderr].filter(Boolean).join('\n').slice(-12_000)
  }

  const sendMessage = (payload: Record<string, unknown>): void => {
    if (!child.stdin || child.stdin.destroyed || childExited) {
      throw new AcpCallError('ACP 子进程输入通道已关闭。', 'agent_error')
    }
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...payload })}\n`, 'utf8')
  }

  const rejectPending = (err: AcpCallError): void => {
    if (!pending) {
      return
    }
    const current = pending
    pending = null
    current.reject(err)
  }

  const handleIncoming = (msg: AcpJsonRpcMessage): void => {
    if (pending && msg.id !== undefined && msg.method === undefined && msg.id === nextRpcId) {
      const current = pending
      pending = null
      if (msg.error !== undefined) {
        const errText = formatAcpErrorText(msg.error)
        const errCode = typeof msg.error === 'object' && msg.error ? msg.error.code : undefined
        const authBlocked = errCode === -32000 || isAuthBlockedErrorText(errText)
        current.reject(
          new AcpCallError(
            authBlocked
              ? formatCliAuthBlockedMessage(params.cliId, errText)
              : `ACP ${current.method} 失败：${errText.slice(0, 400)}`,
            authBlocked ? 'auth_blocked' : 'agent_error'
          )
        )
        return
      }
      current.resolve((msg.result ?? {}) as Record<string, unknown>)
      return
    }

    const method = msg.method
    const msgParams = (msg.params ?? {}) as Record<string, unknown>
    if (method === 'session/update') {
      const update = (msgParams.update ?? {}) as Record<string, unknown>
      if (update.sessionUpdate === 'agent_message_chunk') {
        const content = (update.content ?? {}) as Record<string, unknown>
        if (content.type === 'text' && typeof content.text === 'string') {
          answerParts[answerParts.length - 1] += content.text
        }
      } else if (update.sessionUpdate === 'tool_call') {
        const kind = typeof update.kind === 'string' ? update.kind : ''
        const title = typeof update.title === 'string' ? update.title : ''
        logs.push(`[ACP 工具] ${kind} ${title}`.trim())
        answerParts.push('')
      }
      return
    }

    if (method === 'session/request_permission' && msg.id !== undefined) {
      const options = Array.isArray(msgParams.options)
        ? (msgParams.options as Record<string, unknown>[])
        : []
      if (isReadOnly && isWriteLikePermissionRequest(msgParams)) {
        logs.push('[ACP 只读拦截] 已拒绝只读步骤中的写入/执行权限请求')
        sendMessage({ id: msg.id, result: { outcome: { outcome: 'cancelled' } } })
        return
      }
      const optionId = pickPermissionOptionId(options)
      const outcome = optionId ? { outcome: 'selected', optionId } : { outcome: 'cancelled' }
      sendMessage({ id: msg.id, result: { outcome } })
      return
    }

    if (method && msg.id !== undefined) {
      sendMessage({
        id: msg.id,
        error: { code: -32601, message: 'Method not offered by Coco ACP client' }
      })
    }
  }

  let lineBuffer = ''
  child.stdin?.on('error', () => {})
  child.stderr?.on('data', stderrSink.write)
  child.stdout?.on('data', (chunk: Buffer) => {
    lineBuffer += chunk.toString('utf8')
    let newlineIndex = lineBuffer.indexOf('\n')
    while (newlineIndex >= 0) {
      const rawLine = lineBuffer.slice(0, newlineIndex).trim()
      lineBuffer = lineBuffer.slice(newlineIndex + 1)
      if (rawLine) {
        try {
          const parsed = JSON.parse(rawLine) as unknown
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            handleIncoming(parsed as AcpJsonRpcMessage)
          }
        } catch {
          // Ignore non-JSON stdout banners from CLI wrappers
        }
      }
      newlineIndex = lineBuffer.indexOf('\n')
    }
  })

  child.on('error', (err: NodeJS.ErrnoException) => {
    childExited = true
    const missing = err.code === 'ENOENT'
    rejectPending(
      new AcpCallError(
        missing
          ? `未在当前电脑找到 ACP 可执行命令「${binary}」，请在步骤中切换至已安装的 CLI 或自定义 API 令牌模型。`
          : `启动 ACP CLI 失败：${err.message}`,
        missing ? 'cli_missing' : 'agent_error'
      )
    )
  })

  child.on('close', (code) => {
    childExited = true
    exitCode = code
    const tail = buildLogTail()
    if (cancelled) {
      rejectPending(new AcpCallError('步骤已被手动停止并强杀 ACP 子进程树。', 'cancelled'))
      return
    }
    if (timedOut) {
      rejectPending(
        new AcpCallError(`ACP 步骤执行超过 ${params.timeoutSec} 秒已超时强杀。`, 'timeout')
      )
      return
    }
    const authBlocked = isAuthBlockedErrorText(tail)
    rejectPending(
      new AcpCallError(
        authBlocked
          ? formatCliAuthBlockedMessage(params.cliId, `退出码 ${code ?? 'unknown'}`)
          : `ACP 子进程提前退出（退出码 ${code ?? 'unknown'}）。`,
        authBlocked ? 'auth_blocked' : 'agent_error'
      )
    )
  })

  const timer = setTimeout(
    () => {
      timedOut = true
      rejectPending(
        new AcpCallError(`ACP 步骤执行超过 ${params.timeoutSec} 秒已超时强杀。`, 'timeout')
      )
      void killSourceControlAgentProcess(child)
    },
    Math.max(10, params.timeoutSec) * 1000
  )

  const onAbort = (): void => {
    cancelled = true
    rejectPending(new AcpCallError('步骤已被手动停止并强杀 ACP 子进程树。', 'cancelled'))
    void killSourceControlAgentProcess(child)
  }
  if (params.signal) {
    if (params.signal.aborted) {
      onAbort()
    } else {
      params.signal.addEventListener('abort', onAbort, { once: true })
    }
  }

  const request = (
    method: string,
    reqParams: Record<string, unknown>
  ): Promise<Record<string, unknown>> =>
    new Promise((resolve, reject) => {
      if (cancelled) {
        reject(new AcpCallError('步骤已被手动停止并强杀 ACP 子进程树。', 'cancelled'))
        return
      }
      if (timedOut) {
        reject(new AcpCallError(`ACP 步骤执行超过 ${params.timeoutSec} 秒已超时强杀。`, 'timeout'))
        return
      }
      nextRpcId += 1
      pending = { method, resolve, reject }
      try {
        sendMessage({ id: nextRpcId, method, params: reqParams })
      } catch (err) {
        const callErr =
          err instanceof AcpCallError ? err : new AcpCallError(String(err), 'agent_error')
        rejectPending(callErr)
      }
    })

  try {
    // Why: Read version from env instead of electron.app so ACP executor remains pure-Node testable.
    const clientVersion =
      process.env.ORCA_APP_VERSION?.trim() || process.env.npm_package_version?.trim() || '0.0.0'
    await request('initialize', {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: 'coco', version: clientVersion }
    })
    const opened = await request('session/new', { cwd: params.cwd, mcpServers: [] })
    const sessionId = typeof opened.sessionId === 'string' ? opened.sessionId : ''
    if (!sessionId) {
      throw new AcpCallError('ACP 会话初始化未返回 sessionId。', 'agent_error')
    }
    await request('session/prompt', {
      sessionId,
      prompt: [{ type: 'text', text: params.prompt }]
    })
    const trimmed = answerParts.map((part) => part.trim()).filter(Boolean)
    const outputText = trimmed.at(-1) || trimmed.join('\n\n') || 'ACP 执行完成（无文本输出）。'
    return {
      ok: true,
      outputText,
      logTail: buildLogTail(),
      exitCode: 0,
      durationMs: Math.max(0, Date.now() - startedAt),
      failureClass: null,
      errorMessage: null
    }
  } catch (error) {
    const callErr =
      error instanceof AcpCallError
        ? error
        : new AcpCallError(error instanceof Error ? error.message : String(error), 'agent_error')
    return {
      ok: false,
      outputText: answerParts
        .map((p) => p.trim())
        .filter(Boolean)
        .join('\n\n'),
      logTail: buildLogTail(),
      exitCode,
      durationMs: Math.max(0, Date.now() - startedAt),
      failureClass: callErr.failureClass,
      errorMessage: callErr.message
    }
  } finally {
    clearTimeout(timer)
    params.signal?.removeEventListener('abort', onAbort)
    try {
      child.stdin?.end()
    } catch {
      // Ignore already-closed stdin
    }
    await killSourceControlAgentProcess(child)
  }
}
