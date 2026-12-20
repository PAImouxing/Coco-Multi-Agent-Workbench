import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CocoGeminiBridgeBinaryCheckResult } from './coco-gemini-bridge-binary'
import type { BridgeChildProcess } from './coco-gemini-bridge-session'
import { NativeGeminiDesktopBridgeTransport } from './coco-gemini-bridge-transport'

function encodeFrame(payload: Record<string, unknown>): Buffer {
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  const frame = Buffer.alloc(4 + body.length)
  frame.writeUInt32BE(body.length, 0)
  body.copy(frame, 4)
  return frame
}

function makeReadyCheck(
  binaryPath = 'C:\\fake\\coco-gemini-bridge.exe'
): CocoGeminiBridgeBinaryCheckResult {
  return {
    ok: true,
    status: 'ready',
    binDir: 'C:\\fake',
    binaryPath,
    manifestPath: 'C:\\fake\\coco-gemini-bridge.sha256.json',
    dotnetRuntimePath: 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319',
    verifiedFiles: { 'coco-gemini-bridge.exe': 'a'.repeat(64) }
  }
}

type FakeBridgeChild = {
  process: BridgeChildProcess
  receivedFrames: Record<string, unknown>[]
  stdout: EventEmitter
  stdin: EventEmitter & {
    write: ReturnType<typeof vi.fn>
    end: ReturnType<typeof vi.fn>
  }
  kill: ReturnType<typeof vi.fn>
  emitClose: (code?: number | null) => void
  emitStdoutFrame: (payload: Record<string, unknown>, splitSizes?: number[]) => void
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function createFakeBridgeChild(
  onRequest?: (req: Record<string, unknown>, child: FakeBridgeChild, index: number) => void
): FakeBridgeChild {
  const emitter = new EventEmitter()
  const stdout = new EventEmitter()
  const stderr = new EventEmitter()
  const stdinEmitter = new EventEmitter()
  const receivedFrames: Record<string, unknown>[] = []
  let stdinBuf: Buffer = Buffer.alloc(0)

  const kill = vi.fn(() => true)
  const end = vi.fn(() => undefined)
  const stdin = Object.assign(stdinEmitter, {
    write: vi.fn((chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      stdinBuf = stdinBuf.length === 0 ? buf : Buffer.concat([stdinBuf, buf])
      while (stdinBuf.length >= 4) {
        const len = stdinBuf.readUInt32BE(0)
        if (stdinBuf.length < 4 + len) {
          break
        }
        const parsed: unknown = JSON.parse(stdinBuf.subarray(4, 4 + len).toString('utf8'))
        const req: Record<string, unknown> = isPlainRecord(parsed) ? parsed : {}
        stdinBuf = Buffer.from(stdinBuf.subarray(4 + len))
        const idx = receivedFrames.length
        receivedFrames.push(req)
        onRequest?.(req, fake, idx)
      }
      return true
    }),
    end
  })
  const proc: BridgeChildProcess = Object.assign(emitter, {
    stdin,
    stdout,
    stderr,
    kill
  })

  const fake: FakeBridgeChild = {
    process: proc,
    receivedFrames,
    stdout,
    stdin,
    kill,
    emitClose: (code = 0) => {
      emitter.emit('close', code, null)
    },
    emitStdoutFrame: (payload, splitSizes) => {
      const frame = encodeFrame(payload)
      if (!splitSizes || splitSizes.length === 0) {
        stdout.emit('data', frame)
        return
      }
      let offset = 0
      for (const size of splitSizes) {
        if (offset >= frame.length) {
          break
        }
        const next = Math.min(offset + size, frame.length)
        stdout.emit('data', frame.subarray(offset, next))
        offset = next
      }
      if (offset < frame.length) {
        stdout.emit('data', frame.subarray(offset))
      }
    }
  }

  return fake
}

describe('NativeGeminiDesktopBridgeTransport', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('reuses a single persistent child across sequential frames and verifies binary only once', async () => {
    const children: FakeBridgeChild[] = []
    const verifyBinaryImpl = vi.fn(async () => makeReadyCheck())
    const spawnImpl = vi.fn(() => {
      const child = createFakeBridgeChild((req, c, index) => {
        queueMicrotask(() => {
          c.emitStdoutFrame({ ok: true, seq: index, action: req.action })
        })
      })
      children.push(child)
      return child.process
    })

    const transport = new NativeGeminiDesktopBridgeTransport({
      idleTimeoutMs: 60_000,
      spawnImpl,
      verifyBinaryImpl
    })

    const r1 = await transport.probe()
    const r2 = await transport.pollReply({ expectedProcessInstanceId: 'inst-1' })
    const r3 = await transport.stopGeneration({ expectedProcessInstanceId: 'inst-1' })

    expect(r1.ok).toBe(true)
    expect(r2.ok).toBe(true)
    expect(r3.ok).toBe(true)
    expect(verifyBinaryImpl).toHaveBeenCalledTimes(1)
    expect(spawnImpl).toHaveBeenCalledTimes(1)
    expect(children[0]?.receivedFrames.map((f) => f.action)).toEqual([
      'probe',
      'poll_reply',
      'stop_generation'
    ])

    transport.dispose()
  })

  it('serializes 3 concurrent requests strictly FIFO without interleaving or mismatching responses', async () => {
    const order: string[] = []
    const resolvers: (() => void)[] = []

    const spawnImpl = vi.fn(() => {
      const child = createFakeBridgeChild((req, c) => {
        const prompt = String(req.expected_prompt ?? req.action)
        order.push(`recv:${prompt}`)
        resolvers.push(() => {
          order.push(`reply:${prompt}`)
          c.emitStdoutFrame({ ok: true, reply_text: `ans:${prompt}` })
        })
      })
      return child.process
    })

    const transport = new NativeGeminiDesktopBridgeTransport({
      idleTimeoutMs: 60_000,
      spawnImpl,
      verifyBinaryImpl: vi.fn(async () => makeReadyCheck())
    })

    const p1 = transport.pollReply({ expectedPrompt: 'p1' })
    const p2 = transport.pollReply({ expectedPrompt: 'p2' })
    const p3 = transport.pollReply({ expectedPrompt: 'p3' })

    // Only the first request should have been written to stdin before its response arrives.
    await vi.waitFor(() => expect(resolvers).toHaveLength(1))
    expect(order).toEqual(['recv:p1'])
    resolvers[0]?.()

    await vi.waitFor(() => expect(resolvers).toHaveLength(2))
    expect(order).toEqual(['recv:p1', 'reply:p1', 'recv:p2'])
    resolvers[1]?.()

    await vi.waitFor(() => expect(resolvers).toHaveLength(3))
    expect(order).toEqual(['recv:p1', 'reply:p1', 'recv:p2', 'reply:p2', 'recv:p3'])
    resolvers[2]?.()

    const [res1, res2, res3] = await Promise.all([p1, p2, p3])
    expect(res1.reply_text).toBe('ans:p1')
    expect(res2.reply_text).toBe('ans:p2')
    expect(res3.reply_text).toBe('ans:p3')
    expect(spawnImpl).toHaveBeenCalledTimes(1)

    transport.dispose()
  })

  it('reassembles fragmented stdout chunks including split 2+2 header and segmented payload', async () => {
    const spawnImpl = vi.fn(() => {
      const child = createFakeBridgeChild((_req, c) => {
        queueMicrotask(() => {
          // 2 bytes + 2 bytes for 4-byte BE header, then small payload fragments.
          c.emitStdoutFrame(
            {
              ok: true,
              reply_text: 'segmented-unicode-回复-payload-1234567890',
              busy: false
            },
            [2, 2, 5, 7, 11]
          )
        })
      })
      return child.process
    })

    const transport = new NativeGeminiDesktopBridgeTransport({
      idleTimeoutMs: 60_000,
      spawnImpl,
      verifyBinaryImpl: vi.fn(async () => makeReadyCheck())
    })

    const res = await transport.pollReply({ expectedPrompt: 'frag' })
    expect(res.ok).toBe(true)
    expect(res.reply_text).toBe('segmented-unicode-回复-payload-1234567890')

    transport.dispose()
  })

  it('passes wait_ms and last_reply_len through pollReply as truncated integers', async () => {
    let capturedChild: FakeBridgeChild | null = null
    const spawnImpl = vi.fn(() => {
      const child = createFakeBridgeChild((_req, c) => {
        queueMicrotask(() => {
          c.emitStdoutFrame({ ok: true, busy: false })
        })
      })
      capturedChild = child
      return child.process
    })

    const transport = new NativeGeminiDesktopBridgeTransport({
      idleTimeoutMs: 60_000,
      spawnImpl,
      verifyBinaryImpl: vi.fn(async () => makeReadyCheck())
    })

    await transport.pollReply({
      expectedProcessInstanceId: 'inst-42',
      baselineFingerprint: 'fp-1',
      expectedPrompt: 'hello',
      baselineTail: 'tail',
      waitMs: 1000.9,
      lastReplyLen: -1
    })
    await transport.pollReply({
      waitMs: Number.NaN,
      lastReplyLen: 128.4
    })

    expect(capturedChild).not.toBeNull()
    expect(capturedChild!.receivedFrames[0]).toEqual({
      action: 'poll_reply',
      expected_process_instance_id: 'inst-42',
      baseline_fingerprint: 'fp-1',
      expected_prompt: 'hello',
      baseline_tail: 'tail',
      wait_ms: 1000,
      last_reply_len: -1
    })
    expect(capturedChild!.receivedFrames[1]).toEqual({
      action: 'poll_reply',
      last_reply_len: 128
    })

    transport.dispose()
  })

  it('shuts down idle child after idleTimeoutMs and re-verifies + respawns on next request', async () => {
    vi.useFakeTimers()
    const children: FakeBridgeChild[] = []
    const verifyBinaryImpl = vi.fn(async () => makeReadyCheck())
    const spawnImpl = vi.fn(() => {
      const child = createFakeBridgeChild((_req, c) => {
        queueMicrotask(() => {
          c.emitStdoutFrame({ ok: true })
        })
      })
      children.push(child)
      return child.process
    })

    const transport = new NativeGeminiDesktopBridgeTransport({
      idleTimeoutMs: 500,
      spawnImpl,
      verifyBinaryImpl
    })

    await transport.probe()
    expect(verifyBinaryImpl).toHaveBeenCalledTimes(1)
    expect(spawnImpl).toHaveBeenCalledTimes(1)
    expect(children[0]?.stdin.end).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(500)
    expect(children[0]?.stdin.end).toHaveBeenCalledTimes(1)
    expect(children[0]?.kill).toHaveBeenCalledTimes(1)

    await transport.probe()
    expect(verifyBinaryImpl).toHaveBeenCalledTimes(2)
    expect(spawnImpl).toHaveBeenCalledTimes(2)

    transport.dispose()
  })

  it('destroys child without auto-retry on timeout or crash, then recovers on next request', async () => {
    vi.useFakeTimers()
    const children: FakeBridgeChild[] = []
    const verifyBinaryImpl = vi.fn(async () => makeReadyCheck())
    let mode: 'timeout' | 'crash' | 'ok' = 'timeout'

    const spawnImpl = vi.fn(() => {
      const child = createFakeBridgeChild((_req, c) => {
        if (mode === 'crash') {
          queueMicrotask(() => c.emitClose(1))
        } else if (mode === 'ok') {
          queueMicrotask(() => c.emitStdoutFrame({ ok: true, reply_text: 'recovered' }))
        }
        // mode === 'timeout': intentionally never respond
      })
      children.push(child)
      return child.process
    })

    const transport = new NativeGeminiDesktopBridgeTransport({
      idleTimeoutMs: 60_000,
      spawnImpl,
      verifyBinaryImpl
    })

    // 1. Frame timeout destroys child and rejects without retrying.
    const timeoutPromise = transport.pollReply({ expectedPrompt: 'slow' })
    const timeoutAssertion = expect(timeoutPromise).rejects.toThrow(/timed out/i)
    await vi.advanceTimersByTimeAsync(10_000)
    await timeoutAssertion
    expect(children[0]?.kill).toHaveBeenCalledTimes(1)
    expect(spawnImpl).toHaveBeenCalledTimes(1)

    // 2. Next request spawns a fresh child; unexpected close destroys and rejects without retrying.
    mode = 'crash'
    await expect(transport.pollReply({ expectedPrompt: 'crash' })).rejects.toThrow(
      /exited without frame/i
    )
    expect(children[1]?.kill).toHaveBeenCalledTimes(1)
    expect(spawnImpl).toHaveBeenCalledTimes(2)
    expect(verifyBinaryImpl).toHaveBeenCalledTimes(2)

    // 3. Subsequent request rebuilds cleanly and succeeds.
    mode = 'ok'
    const recovered = await transport.pollReply({ expectedPrompt: 'ok' })
    expect(recovered.ok).toBe(true)
    expect(recovered.reply_text).toBe('recovered')
    expect(spawnImpl).toHaveBeenCalledTimes(3)
    expect(verifyBinaryImpl).toHaveBeenCalledTimes(3)

    transport.dispose()
  })

  it('dispose() idempotently cleans up active child, pending frame, and idle timer', async () => {
    vi.useFakeTimers()
    const children: FakeBridgeChild[] = []
    const spawnImpl = vi.fn(() => {
      const child = createFakeBridgeChild(() => {
        // Hold request open until dispose().
      })
      children.push(child)
      return child.process
    })

    const transport = new NativeGeminiDesktopBridgeTransport({
      idleTimeoutMs: 1_000,
      spawnImpl,
      verifyBinaryImpl: vi.fn(async () => makeReadyCheck())
    })

    const inFlight = transport.probe()
    await vi.waitFor(() => expect(children).toHaveLength(1))

    transport.dispose()
    await expect(inFlight).rejects.toThrow(/disposed/i)
    expect(children[0]?.stdin.end).toHaveBeenCalledTimes(1)
    expect(children[0]?.kill).toHaveBeenCalledTimes(1)

    // Calling dispose() again is a safe no-op.
    expect(() => transport.dispose()).not.toThrow()
    expect(children[0]?.kill).toHaveBeenCalledTimes(1)

    // Advancing timers after dispose triggers no further side effects.
    await vi.advanceTimersByTimeAsync(5_000)
    expect(spawnImpl).toHaveBeenCalledTimes(1)
  })

  it('R1 P1#7: dispose() rejects queued FIFO tasks and never spawns after async verifyBinary settles', async () => {
    // 1. Queued FIFO follow-up requests must reject without respawning a child.
    const children: FakeBridgeChild[] = []
    const spawnImpl1 = vi.fn(() => {
      const child = createFakeBridgeChild(() => {
        // Hold first frame until dispose().
      })
      children.push(child)
      return child.process
    })
    const t1 = new NativeGeminiDesktopBridgeTransport({
      idleTimeoutMs: 60_000,
      spawnImpl: spawnImpl1,
      verifyBinaryImpl: vi.fn(async () => makeReadyCheck())
    })
    const first = t1.probe()
    const queued = t1.pollReply({ expectedPrompt: 'queued-after-dispose' })
    await vi.waitFor(() => expect(children).toHaveLength(1))

    t1.dispose()
    await expect(first).rejects.toThrow(/disposed/i)
    await expect(queued).rejects.toThrow(/disposed/i)
    expect(spawnImpl1).toHaveBeenCalledTimes(1)

    // 2. dispose() while async verifyBinary() is pending must prevent spawning once check resolves.
    let resolveVerify!: (res: CocoGeminiBridgeBinaryCheckResult) => void
    const verifyPending = new Promise<CocoGeminiBridgeBinaryCheckResult>((resolve) => {
      resolveVerify = resolve
    })
    const spawnImpl2 = vi.fn(() => createFakeBridgeChild().process)
    const t2 = new NativeGeminiDesktopBridgeTransport({
      idleTimeoutMs: 60_000,
      spawnImpl: spawnImpl2,
      verifyBinaryImpl: vi.fn(() => verifyPending)
    })
    const pendingCall = t2.probe()
    t2.dispose()
    resolveVerify(makeReadyCheck())
    await expect(pendingCall).rejects.toThrow(/disposed/i)
    expect(spawnImpl2).not.toHaveBeenCalled()
  })

  it('preserves detected_model field from native bridge probe JSON frame', async () => {
    const child = createFakeBridgeChild((_req, c) => {
      c.emitStdoutFrame({
        ok: true,
        window_found: true,
        multiple_windows: false,
        pid: 1234,
        process_instance_id: '1234:999',
        executable_path:
          'C:\\Users\\demo\\AppData\\Local\\Programs\\Gemini\\app-1.29.2\\Gemini.exe',
        is_app_executable: true,
        signature_valid: true,
        signature_subject: 'CN=Google LLC',
        signature_error: '',
        minimized: false,
        cloaked: 2,
        virtual_desktop_checked: true,
        on_current_virtual_desktop: false,
        isolated_other_desktop: true,
        editor_found: true,
        editor_empty: true,
        editor_placeholder: 'Ask Gemini',
        chat_button_state: 'on',
        task_button_state: 'off',
        in_chat_mode: true,
        busy: false,
        send_button_ready: false,
        has_confirm_card: false,
        safety_state: 'ok',
        safety_reason: '',
        transcript_fingerprint: 'fp-neon',
        detected_model: 'Neon',
        gemini_memory_mb: 320,
        process_count: 4
      })
    })

    const transport = new NativeGeminiDesktopBridgeTransport({
      idleTimeoutMs: 60_000,
      spawnImpl: vi.fn(() => child.process),
      verifyBinaryImpl: vi.fn(async () => makeReadyCheck())
    })

    const result = await transport.probe()
    expect(result.detected_model).toBe('Neon')
    transport.dispose()
  })
})
