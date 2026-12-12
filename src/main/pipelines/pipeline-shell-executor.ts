import { spawn, type ChildProcess } from 'node:child_process'
import { createOutputSink } from '@orca/process-host/bounded-output-sink'
import { childProcessHasExited } from '@orca/process-host/process-tree-termination'
import { windowsSystem32Binary } from '@orca/process-host/windows-system-binary'
import { admitSelfInitiatedTreeKill } from '../pty/process-retirement/own-chromium-tree-kill-guard'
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

function decodeTail(sink: ReturnType<typeof createOutputSink>): string {
  const bytes = sink.buffer()
  let start = 0
  while (sink.truncated() && start < 3 && (bytes[start] & 0xc0) === 0x80) {
    start += 1
  }
  const decoded = decodeWindowsShellOutput(bytes.subarray(start))
  return decoded.length > MAX_SHELL_OUTPUT_CHARS ? decoded.slice(-MAX_SHELL_OUTPUT_CHARS) : decoded
}

function killShellProcessTree(child: ChildProcess): void {
  const pid = child.pid
  if (!pid || childProcessHasExited(child)) {
    try {
      child.kill()
    } catch {
      // Ignore already exited child
    }
    return
  }
  if (process.platform === 'win32') {
    if (
      admitSelfInitiatedTreeKill({
        pid,
        site: 'pipeline-shell-cancel',
        scope: 'win-taskkill-tree'
      })
    ) {
      try {
        spawn(windowsSystem32Binary('taskkill.exe'), ['/PID', String(pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore'
        })
        return
      } catch {
        // Fallback to direct kill
      }
    }
  }
  try {
    child.kill('SIGKILL')
  } catch {
    // Ignore
  }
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
  const stdoutSink = createOutputSink(MAX_SHELL_OUTPUT_BYTES, 'tail')
  const stderrSink = createOutputSink(MAX_SHELL_OUTPUT_BYTES, 'tail')

  return await new Promise<PipelineShellResult>((resolve) => {
    let settled = false
    let timedOut = false
    let cancelled = false

    // Why: shell:true on Windows sets windowsVerbatimArguments so quoted commands (e.g. node -e "...") are not corrupted by libuv escaping.
    const child = spawn(trimmed, {
      cwd: params.cwd,
      env: process.env,
      shell: true,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })

    child.stdout?.on('data', stdoutSink.write)
    child.stderr?.on('data', stderrSink.write)

    const timer = setTimeout(
      () => {
        timedOut = true
        killShellProcessTree(child)
      },
      Math.max(1, params.timeoutSec) * 1000
    )

    const onAbort = (): void => {
      cancelled = true
      killShellProcessTree(child)
    }
    if (params.signal) {
      if (params.signal.aborted) {
        onAbort()
      } else {
        params.signal.addEventListener('abort', onAbort, { once: true })
      }
    }

    const finalize = (exitCode: number | null, spawnError: string | null): void => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timer)
      params.signal?.removeEventListener('abort', onAbort)
      const out = decodeTail(stdoutSink).trim()
      const err = decodeTail(stderrSink).trim()
      const combined = [out, err].filter(Boolean).join('\n').slice(-MAX_SHELL_OUTPUT_CHARS)
      const durationMs = Math.max(0, Date.now() - startedAt)

      if (cancelled) {
        resolve({
          ok: false,
          skipped: false,
          exitCode,
          timedOut: false,
          cancelled: true,
          durationMs,
          logTail: combined,
          errorMessage: '门禁步骤已被手动停止并清理子进程树。'
        })
        return
      }
      if (timedOut) {
        resolve({
          ok: false,
          skipped: false,
          exitCode,
          timedOut: true,
          cancelled: false,
          durationMs,
          logTail: combined,
          errorMessage: `门禁命令执行超过 ${params.timeoutSec} 秒已超时强杀。`
        })
        return
      }
      if (spawnError) {
        resolve({
          ok: false,
          skipped: false,
          exitCode: null,
          timedOut: false,
          cancelled: false,
          durationMs,
          logTail: combined,
          errorMessage: `门禁进程启动失败：${spawnError}`
        })
        return
      }
      const passed = exitCode === 0
      resolve({
        ok: passed,
        skipped: false,
        exitCode,
        timedOut: false,
        cancelled: false,
        durationMs,
        logTail: combined || (passed ? '命令退出码 0（无额外输出）' : `命令退出码 ${exitCode}`),
        errorMessage: passed ? null : `门禁命令未通过（退出码 ${exitCode ?? '未知'}）。`
      })
    }

    child.on('error', (error) => finalize(null, error.message))
    child.on('close', (code) => finalize(code, null))
  })
}
