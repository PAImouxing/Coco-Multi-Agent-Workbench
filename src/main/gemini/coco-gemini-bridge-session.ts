export const MAX_RESPONSE_FRAME_BYTES = 524_288

export type BridgeChildProcess = {
  stdin: {
    write?: (chunk: Buffer | string) => unknown
    end: (chunk?: Buffer | string) => unknown
    on: (event: 'error', listener: (error: unknown) => void) => unknown
  }
  stdout: {
    on: ((event: 'data', listener: (chunk: Buffer | string) => void) => unknown) &
      ((event: 'error', listener: (error: unknown) => void) => unknown)
  }
  stderr?: {
    on: (event: 'error', listener: (error: unknown) => void) => unknown
  } | null
  on: ((event: 'error', listener: (error: unknown) => void) => unknown) &
    ((event: 'close', listener: (code: number | null) => void) => unknown)
  kill: () => unknown
}

export type BridgeSpawnImpl = (spec: {
  program: string
  args: string[]
  stdio: 'pipe'
}) => BridgeChildProcess

type PendingFrame = {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

export type ActiveBridgeChild = {
  child: BridgeChildProcess
  readBuffer: Buffer
  pending: PendingFrame | null
  destroyed: boolean
}

export function encodeBridgeRequestFrame(request: Record<string, unknown>): Buffer {
  const payload = Buffer.from(JSON.stringify(request), 'utf8')
  const frame = Buffer.alloc(4 + payload.length)
  frame.writeUInt32BE(payload.length, 0)
  payload.copy(frame, 4)
  return frame
}

export function destroyBridgeChildSession(
  session: ActiveBridgeChild,
  error: Error,
  graceful: boolean,
  onClearActive: (session: ActiveBridgeChild) => void
): void {
  if (session.destroyed) {
    return
  }
  session.destroyed = true
  onClearActive(session)
  const pending = session.pending
  session.pending = null
  if (pending) {
    clearTimeout(pending.timer)
    pending.reject(error)
  }
  if (graceful) {
    try {
      if (typeof session.child.stdin?.end === 'function') {
        session.child.stdin.end()
      }
    } catch {
      // Stdin already closed.
    }
  }
  try {
    session.child.kill()
  } catch {
    // Process already exited.
  }
}

export function spawnBridgeChildSession(params: {
  binaryPath: string
  spawnImpl: BridgeSpawnImpl
  onDestroy: (session: ActiveBridgeChild, error: Error, graceful: boolean) => void
}): ActiveBridgeChild {
  const child = params.spawnImpl({
    program: params.binaryPath,
    args: ['--stdio-json-frame', '--parent-pid', String(process.pid)],
    stdio: 'pipe'
  })
  const session: ActiveBridgeChild = {
    child,
    readBuffer: Buffer.alloc(0),
    pending: null,
    destroyed: false
  }
  const onStreamError = (error: unknown): void => {
    params.onDestroy(session, error instanceof Error ? error : new Error(String(error)), false)
  }
  child.stdin.on('error', onStreamError)
  child.stdout.on('error', onStreamError)
  child.stderr?.on('error', onStreamError)
  child.stdout.on('data', (chunk) => {
    consumeBridgeStdoutChunk(session, chunk, params.onDestroy)
  })
  child.on('error', onStreamError)
  child.on('close', (code) => {
    params.onDestroy(
      session,
      new Error(`Native Gemini bridge exited without frame (code=${code ?? 'null'})`),
      false
    )
  })
  return session
}

export async function sendBridgeFrameOnSession<TResponse>(params: {
  session: ActiveBridgeChild
  request: Record<string, unknown>
  timeoutMs: number
  onDestroy: (session: ActiveBridgeChild, error: Error, graceful: boolean) => void
}): Promise<TResponse> {
  const { session, request, timeoutMs, onDestroy } = params
  if (session.destroyed) {
    throw new Error('Native Gemini bridge session is no longer active')
  }
  return await new Promise<TResponse>((resolvePromise, rejectPromise) => {
    const timer = setTimeout(() => {
      onDestroy(session, new Error(`Native Gemini bridge timed out after ${timeoutMs}ms`), false)
    }, timeoutMs)

    session.pending = {
      resolve: (value: unknown) => {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: bridge protocol responses are validated by action-specific schema in callers after JSON framing.
        resolvePromise(value as TResponse)
      },
      reject: rejectPromise,
      timer
    }

    const frame = encodeBridgeRequestFrame(request)
    try {
      if (typeof session.child.stdin.write === 'function') {
        session.child.stdin.write(frame)
      } else {
        // Fallback for legacy test mocks that only stub stdin.end.
        session.child.stdin.end(frame)
      }
    } catch (error) {
      onDestroy(session, error instanceof Error ? error : new Error(String(error)), false)
    }
  })
}

export function consumeBridgeStdoutChunk(
  session: ActiveBridgeChild,
  chunk: Buffer | string,
  destroy: (session: ActiveBridgeChild, error: Error, graceful: boolean) => void
): void {
  if (session.destroyed) {
    return
  }
  const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
  if (session.readBuffer.length + buf.length > MAX_RESPONSE_FRAME_BYTES + 4) {
    destroy(session, new Error('Native Gemini bridge response exceeded maximum frame size'), false)
    return
  }
  session.readBuffer =
    session.readBuffer.length === 0 ? buf : Buffer.concat([session.readBuffer, buf])

  if (session.readBuffer.length < 4) {
    return
  }
  const len = session.readBuffer.readUInt32BE(0)
  if (len === 0 || len > MAX_RESPONSE_FRAME_BYTES) {
    destroy(
      session,
      new Error(`Malformed response frame from native Gemini bridge (len=${len})`),
      false
    )
    return
  }
  if (session.readBuffer.length < 4 + len) {
    return
  }

  const payloadText = session.readBuffer.subarray(4, 4 + len).toString('utf8')
  const remaining = session.readBuffer.subarray(4 + len)
  session.readBuffer = remaining.length === 0 ? Buffer.alloc(0) : Buffer.from(remaining)

  let parsed: unknown
  try {
    parsed = JSON.parse(payloadText)
  } catch (error) {
    destroy(
      session,
      new Error(
        `Failed to parse native Gemini bridge JSON: ${error instanceof Error ? error.message : String(error)}`
      ),
      false
    )
    return
  }

  const pending = session.pending
  session.pending = null
  if (!pending) {
    destroy(
      session,
      new Error('Unexpected response frame from native Gemini bridge without active request'),
      false
    )
    return
  }
  clearTimeout(pending.timer)
  pending.resolve(parsed)
}
