import type { createOutputSink } from '@orca/process-host/bounded-output-sink'
import { decodeBoundedWindowsOutput } from './pipeline-cli-guardrails'
import type { PipelineFailureClass } from '../../shared/pipelines/pipeline-types'

export const MAX_ACP_STDERR_BYTES = 64 * 1024

const READ_ONLY_DENIED_TOOL_PATTERN =
  /\b(write|edit|delete|remove|patch|create|move|rename|execute|exec|bash|shell|terminal|command|run)\b/i

export type AcpJsonRpcMessage = {
  jsonrpc?: string
  id?: number | string
  method?: string
  params?: Record<string, unknown>
  result?: Record<string, unknown>
  error?: { code?: number; message?: string; data?: unknown } | string
}

export type AcpPendingRequest = {
  method: string
  resolve: (result: Record<string, unknown>) => void
  reject: (err: AcpCallError) => void
}

export class AcpCallError extends Error {
  readonly failureClass: PipelineFailureClass
  constructor(message: string, failureClass: PipelineFailureClass) {
    super(message)
    this.failureClass = failureClass
  }
}

export function formatAcpErrorText(error: AcpJsonRpcMessage['error']): string {
  if (!error) {
    return '未知 ACP 错误'
  }
  if (typeof error === 'string') {
    return error
  }
  const msg = typeof error.message === 'string' ? error.message : JSON.stringify(error)
  return error.code !== undefined ? `[${error.code}] ${msg}` : msg
}

export function isWriteLikePermissionRequest(params: Record<string, unknown>): boolean {
  const toolCall = (params.toolCall ?? {}) as Record<string, unknown>
  const kind = typeof toolCall.kind === 'string' ? toolCall.kind : ''
  const title = typeof toolCall.title === 'string' ? toolCall.title : ''
  return READ_ONLY_DENIED_TOOL_PATTERN.test(`${kind} ${title}`)
}

export function pickPermissionOptionId(options: readonly Record<string, unknown>[]): string | null {
  for (const preferred of ['allow_once', 'allow_always']) {
    const hit = options.find((item) => item.kind === preferred && typeof item.optionId === 'string')
    if (hit && typeof hit.optionId === 'string') {
      return hit.optionId
    }
  }
  return null
}

export function decodeStderrTail(sink: ReturnType<typeof createOutputSink>): string {
  return decodeBoundedWindowsOutput(sink.buffer(), sink.truncated()).trim()
}
