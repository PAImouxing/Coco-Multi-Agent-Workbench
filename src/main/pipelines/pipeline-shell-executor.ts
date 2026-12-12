import { runProcess } from '@orca/process-host'
import { windowsSystem32Binary } from '@orca/process-host/windows-system-binary'
import { decodeWindowsShellOutput } from '../windows/windows-shell-output-decoding'

const MAX_SHELL_OUTPUT_CHARS = 16_000
const MAX_SHELL_OUTPUT_BYTES = MAX_SHELL_OUTPUT_CHARS * 4

export type PipelineShellResult = {
  ok: boolean
  skipped: boolean
  exitCode: number | null
  timedOut: boolean
  cancelled: boolean
  durationMs: number
  logTail: string
  errorMessage: string | null
}

function decodeTailBytes(bytes: Buffer | undefined, truncated: boolean | undefined): string {
  if (!bytes || bytes.length === 0) {
    return ''
  }
  let start = 0
  while (truncated && start < 3 && (bytes[start] & 0xc0) === 0x80) {
    start += 1
  }
  const decoded = decodeWindowsShellOutput(bytes.subarray(start))
  return decoded.length > MAX_SHELL_OUTPUT_CHARS ? decoded.slice(-MAX_SHELL_OUTPUT_CHARS) : decoded
}

export async function runPipelineShellGate(params: {
  command: string
  cwd: string
  timeoutSec: number
  signal?: AbortSignal
}): Promise<PipelineShellResult> {
  const trimmed = params.command.trim()
  if (!trimmed) {
    return {
      ok: true,
      skipped: true,
      exitCode: 0,
      timedOut: false,
      cancelled: false,
      durationMs: 0,
      logTail: '门禁命令为空，已按非项目目录默认策略跳过。',
      errorMessage: null
    }
  }

  const startedAt = Date.now()
  const isWin = process.platform === 'win32'
  // Why: cmd.exe /d /s /c with windowsVerbatimArguments matches Node shell:true without corrupting quoted args.
  const program = isWin ? windowsSystem32Binary('cmd.exe') : '/bin/sh'
  const args = isWin ? ['/d', '/s', '/c', `"${trimmed}"`] : ['-c', trimmed]

  try {
    const result = await runProcess(
      {
        program,
        args,
        cwd: params.cwd,
        env: process.env,
        timeoutMs: Math.max(1, params.timeoutSec) * 1000,
        signal: params.signal,
        maxOutputBytes: MAX_SHELL_OUTPUT_BYTES,
        captureStdoutAsBytes: true,
        captureStderrAsBytes: true,
        windowsVerbatimArguments: isWin
      },
      'tail'
    )

    const out = decodeTailBytes(result.stdoutBytes, result.outputTruncated).trim()
    const err = decodeTailBytes(result.stderrBytes, result.outputTruncated).trim()
    const combined = [out, err].filter(Boolean).join('\n').slice(-MAX_SHELL_OUTPUT_CHARS)
    const durationMs = Math.max(0, Date.now() - startedAt)

    if (params.signal?.aborted) {
      return {
        ok: false,
        skipped: false,
        exitCode: result.code,
        timedOut: false,
        cancelled: true,
        durationMs,
        logTail: combined,
        errorMessage: '门禁步骤已被手动停止并清理子进程树。'
      }
    }
    if (result.timedOut) {
      return {
        ok: false,
        skipped: false,
        exitCode: result.code,
        timedOut: true,
        cancelled: false,
        durationMs,
        logTail: combined,
        errorMessage: `门禁命令执行超过 ${params.timeoutSec} 秒已超时强杀。`
      }
    }
    const passed = result.code === 0
    return {
      ok: passed,
      skipped: false,
      exitCode: result.code,
      timedOut: false,
      cancelled: false,
      durationMs,
      logTail: combined || (passed ? '命令退出码 0（无额外输出）' : `命令退出码 ${result.code}`),
      errorMessage: passed ? null : `门禁命令未通过（退出码 ${result.code ?? '未知'}）。`
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      ok: false,
      skipped: false,
      exitCode: null,
      timedOut: false,
      cancelled: false,
      durationMs: Math.max(0, Date.now() - startedAt),
      logTail: '',
      errorMessage: `门禁进程启动失败：${message}`
    }
  }
}
