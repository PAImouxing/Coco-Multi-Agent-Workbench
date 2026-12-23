import { spawnProcess } from '@orca/process-host'
import { randomUUID } from 'node:crypto'
import {
  COCO_WINDOW_HOST_EXE_NAME,
  COCO_WINDOW_HOST_MANIFEST_NAME,
  COCO_WINDOW_HOST_MANIFEST_SCHEMA_VERSION,
  computeSha256Hex,
  resolveWindowHostBinDir,
  validateWindowHostManifest,
  verifyWindowHostBinary,
  type VerifyWindowHostBinaryOptions,
  type WindowHostBinaryCheckResult,
  type WindowHostBinaryFailureStatus,
  type WindowHostManifest
} from './window-host-binary'

export {
  COCO_WINDOW_HOST_EXE_NAME,
  COCO_WINDOW_HOST_MANIFEST_NAME,
  COCO_WINDOW_HOST_MANIFEST_SCHEMA_VERSION,
  computeSha256Hex,
  resolveWindowHostBinDir,
  validateWindowHostManifest,
  verifyWindowHostBinary,
  type VerifyWindowHostBinaryOptions,
  type WindowHostBinaryCheckResult,
  type WindowHostBinaryFailureStatus,
  type WindowHostManifest
}

export type WindowHostRect = { left: number; top: number; right: number; bottom: number }

export type WindowHostResponseEvent = {
  type: 'response'
  id: string
  ok: boolean
  hwnd?: number | null
  offscreen?: boolean
  offscreenX?: number
  offscreenY?: number
  origRect?: WindowHostRect | null
  foregroundPid?: number
  error?: string
}

export type WindowHostEvent =
  | { type: 'launched'; browserPid: number; jobAssigned: boolean }
  | { type: 'hidden'; hwnd: number; offscreenX: number; offscreenY: number; foregroundPid: number }
  | { type: 'exited'; code: number }
  | WindowHostResponseEvent

export type WindowHelperChildProcess = ReturnType<typeof spawnProcess>

export type WindowHelperSpawnOptions = VerifyWindowHostBinaryOptions & {
  parentPid?: number
  browserExe: string
  browserArgs: readonly string[]
  startHidden?: boolean
  spawnImpl?: (command: string, args: readonly string[]) => WindowHelperChildProcess
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseWindowHostRect(value: unknown): WindowHostRect | null | undefined {
  if (value === null) {
    return null
  }
  if (!isPlainRecord(value)) {
    return undefined
  }
  if (
    typeof value.left === 'number' &&
    typeof value.top === 'number' &&
    typeof value.right === 'number' &&
    typeof value.bottom === 'number'
  ) {
    return { left: value.left, top: value.top, right: value.right, bottom: value.bottom }
  }
  return undefined
}

function parseWindowHostEvent(value: unknown): WindowHostEvent | null {
  if (!isPlainRecord(value) || typeof value.type !== 'string') {
    return null
  }
  if (
    value.type === 'launched' &&
    typeof value.browserPid === 'number' &&
    typeof value.jobAssigned === 'boolean'
  ) {
    return { type: 'launched', browserPid: value.browserPid, jobAssigned: value.jobAssigned }
  }
  if (
    value.type === 'hidden' &&
    typeof value.hwnd === 'number' &&
    typeof value.offscreenX === 'number' &&
    typeof value.offscreenY === 'number' &&
    typeof value.foregroundPid === 'number'
  ) {
    return {
      type: 'hidden',
      hwnd: value.hwnd,
      offscreenX: value.offscreenX,
      offscreenY: value.offscreenY,
      foregroundPid: value.foregroundPid
    }
  }
  if (value.type === 'exited' && typeof value.code === 'number') {
    return { type: 'exited', code: value.code }
  }
  if (value.type === 'response' && typeof value.id === 'string' && typeof value.ok === 'boolean') {
    return {
      type: 'response',
      id: value.id,
      ok: value.ok,
      ...(typeof value.hwnd === 'number' || value.hwnd === null ? { hwnd: value.hwnd } : {}),
      ...(typeof value.offscreen === 'boolean' ? { offscreen: value.offscreen } : {}),
      ...(typeof value.offscreenX === 'number' ? { offscreenX: value.offscreenX } : {}),
      ...(typeof value.offscreenY === 'number' ? { offscreenY: value.offscreenY } : {}),
      ...(parseWindowHostRect(value.origRect) !== undefined
        ? { origRect: parseWindowHostRect(value.origRect) }
        : {}),
      ...(typeof value.foregroundPid === 'number' ? { foregroundPid: value.foregroundPid } : {}),
      ...(typeof value.error === 'string' ? { error: value.error } : {})
    }
  }
  return null
}

export function buildWindowHostArgs(params: {
  parentPid: number
  browserExe: string
  startHidden?: boolean
  browserArgs: readonly string[]
}): string[] {
  return [
    '--parent-pid',
    String(params.parentPid),
    '--browser-exe',
    params.browserExe,
    ...(params.startHidden ? ['--start-hidden'] : []),
    '--',
    ...params.browserArgs
  ]
}

export class WindowHelperProcess {
  private readonly pending = new Map<
    string,
    {
      resolve: (res: WindowHostResponseEvent) => void
      reject: (err: Error) => void
      timer: ReturnType<typeof setTimeout>
    }
  >()
  private readonly listeners = new Set<(event: WindowHostEvent) => void>()
  private buffer = ''
  private launchedEvent: Extract<WindowHostEvent, { type: 'launched' }> | null = null
  private disposed = false

  constructor(private readonly child: WindowHelperChildProcess) {
    this.child.stdout?.on('data', (chunk: Buffer | string) =>
      this.consumeStdout(chunk.toString('utf8'))
    )
    this.child.once('exit', () => this.rejectAllPending(new Error('Window helper exited')))
    this.child.once('error', (err) => this.rejectAllPending(err))
  }

  onEvent(listener: (event: WindowHostEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  waitForLaunched(timeoutMs = 10_000): Promise<Extract<WindowHostEvent, { type: 'launched' }>> {
    if (this.launchedEvent) {
      return Promise.resolve(this.launchedEvent)
    }
    return new Promise((resolveWait, rejectWait) => {
      const timer = setTimeout(() => {
        off()
        rejectWait(new Error(`Window helper did not emit launched within ${timeoutMs}ms`))
      }, timeoutMs)
      const off = this.onEvent((event) => {
        if (event.type === 'launched') {
          clearTimeout(timer)
          off()
          resolveWait(event)
        }
      })
    })
  }

  hide(timeoutMs = 5_000): Promise<WindowHostResponseEvent> {
    return this.sendCommand('hide', timeoutMs)
  }

  show(timeoutMs = 5_000): Promise<WindowHostResponseEvent> {
    return this.sendCommand('show', timeoutMs)
  }

  status(timeoutMs = 5_000): Promise<WindowHostResponseEvent> {
    return this.sendCommand('status', timeoutMs)
  }

  async shutdown(timeoutMs = 3_000): Promise<void> {
    if (this.disposed) {
      return
    }
    this.disposed = true
    try {
      await this.sendCommand('shutdown', timeoutMs)
    } catch {
      // Closing stdin + killing child ensures the Windows Job Object tears down the browser tree.
    } finally {
      this.child.stdin?.end()
      if (!this.child.killed && this.child.exitCode === null) {
        this.child.kill()
      }
      this.rejectAllPending(new Error('Window helper shut down'))
    }
  }

  private sendCommand(
    cmd: 'hide' | 'show' | 'status' | 'shutdown',
    timeoutMs: number
  ): Promise<WindowHostResponseEvent> {
    const stdin = this.child.stdin
    if (!stdin || stdin.destroyed) {
      return Promise.reject(new Error('Window helper stdin is not writable'))
    }
    const id = randomUUID()
    return new Promise((resolveCmd, rejectCmd) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        rejectCmd(new Error(`Window helper command ${cmd} timed out after ${timeoutMs}ms`))
      }, timeoutMs)
      this.pending.set(id, { resolve: resolveCmd, reject: rejectCmd, timer })
      stdin.write(`${JSON.stringify({ id, cmd })}\n`, (err) => {
        if (err) {
          clearTimeout(timer)
          this.pending.delete(id)
          rejectCmd(err)
        }
      })
    })
  }

  private consumeStdout(chunk: string): void {
    this.buffer += chunk
    let idx = this.buffer.indexOf('\n')
    while (idx !== -1) {
      const line = this.buffer.slice(0, idx).trim()
      this.buffer = this.buffer.slice(idx + 1)
      if (line) {
        this.handleLine(line)
      }
      idx = this.buffer.indexOf('\n')
    }
  }

  private handleLine(line: string): void {
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      return
    }
    const event = parseWindowHostEvent(parsed)
    if (!event) {
      return
    }
    if (event.type === 'launched') {
      this.launchedEvent = event
    }
    if (event.type === 'response') {
      const pending = this.pending.get(event.id)
      if (pending) {
        clearTimeout(pending.timer)
        this.pending.delete(event.id)
        pending.resolve(event)
      }
    }
    for (const listener of this.listeners) {
      listener(event)
    }
  }

  private rejectAllPending(err: Error): void {
    for (const [id, entry] of this.pending.entries()) {
      clearTimeout(entry.timer)
      entry.reject(err)
      this.pending.delete(id)
    }
  }
}

export async function spawnWindowHelper(
  options: WindowHelperSpawnOptions
): Promise<
  | { ok: true; helper: WindowHelperProcess; binaryPath: string; args: string[] }
  | { ok: false; failure: Extract<WindowHostBinaryCheckResult, { ok: false }> }
> {
  const check = await verifyWindowHostBinary(options)
  if (!check.ok) {
    return { ok: false, failure: check }
  }
  const args = buildWindowHostArgs({
    parentPid: options.parentPid ?? process.pid,
    browserExe: options.browserExe,
    startHidden: options.startHidden,
    browserArgs: options.browserArgs
  })
  const child = options.spawnImpl
    ? options.spawnImpl(check.binaryPath, args)
    : spawnProcess({ program: check.binaryPath, args, stdio: ['pipe', 'pipe', 'pipe'] })
  return { ok: true, helper: new WindowHelperProcess(child), binaryPath: check.binaryPath, args }
}
