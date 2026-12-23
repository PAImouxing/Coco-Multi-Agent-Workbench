import { randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { WebSocket, WebSocketServer, type RawData } from 'ws'
export * from './extension-runtime'
export type { GeminiWebEnvelope, GeminiWebWsServerOptions } from './ws-protocol'
import {
  DEFAULT_HEARTBEAT_INTERVAL_MS,
  DEFAULT_IDLE_TTL_MS,
  GEMINI_WEB_PROTOCOL_VERSION
} from './extension-runtime'
import {
  generateToken256,
  normalizeExtensionOrigin,
  parseWsEnvelope,
  safeTokenEqual,
  type GeminiWebEnvelope,
  type GeminiWebWsServerOptions
} from './ws-protocol'

type PendingRequest = {
  resolve: (envelope: GeminiWebEnvelope) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

type AuthWaiter = {
  resolve: (info: { sessionId: string; extensionOrigin: string }) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

export class GeminiWebWsServer {
  private readonly host: string
  private readonly idleTtlMs: number
  private readonly heartbeatIntervalMs: number
  private readonly onIdleTimeout?: () => void
  private readonly onEvent?: (envelope: GeminiWebEnvelope) => void

  private wss: WebSocketServer | null = null
  private activeSocket: WebSocket | null = null
  private port = 0
  private bootstrapToken: string | null = generateToken256()
  private reconnectToken: string | null = null
  private boundOrigin: string | null = null
  private sessionId = randomUUID()
  private seq = 0
  private lastHeartbeatAt: number | null = null
  private heartbeatCount = 0
  private lastActivityAt: number | null = null
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private pending = new Map<string, PendingRequest>()
  private authWaiters: AuthWaiter[] = []

  constructor(options: GeminiWebWsServerOptions = {}) {
    this.host = options.host ?? '127.0.0.1'
    this.idleTtlMs = options.idleTtlMs ?? DEFAULT_IDLE_TTL_MS
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS
    this.onIdleTimeout = options.onIdleTimeout
    this.onEvent = options.onEvent
  }

  async start(): Promise<{ port: number; token: string }> {
    if (this.wss) {
      return { port: this.port, token: this.bootstrapToken ?? '' }
    }
    const server = new WebSocketServer({ host: this.host, port: 0 })
    this.wss = server
    await new Promise<void>((res, rej) => {
      server.once('listening', () => res())
      server.once('error', (err) => rej(err))
    })
    const addr = server.address()
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind local WebSocket port')
    }
    this.port = addr.port
    server.on('connection', (ws, req) => this.handleConnection(ws, req))
    return { port: this.port, token: this.bootstrapToken ?? '' }
  }

  getStats() {
    return {
      port: this.port,
      authenticated: this.activeSocket !== null && this.activeSocket.readyState === WebSocket.OPEN,
      sessionId: this.sessionId,
      extensionOrigin: this.boundOrigin,
      lastHeartbeatAt: this.lastHeartbeatAt,
      heartbeatCount: this.heartbeatCount,
      lastActivityAt: this.lastActivityAt
    }
  }

  waitForAuthenticated(
    timeoutMs = 15_000
  ): Promise<{ sessionId: string; extensionOrigin: string }> {
    if (this.activeSocket && this.activeSocket.readyState === WebSocket.OPEN && this.boundOrigin) {
      return Promise.resolve({ sessionId: this.sessionId, extensionOrigin: this.boundOrigin })
    }
    return new Promise((resolveWait, rejectWait) => {
      const timer = setTimeout(() => {
        this.authWaiters = this.authWaiters.filter((w) => w !== waiter)
        rejectWait(new Error(`WS auth handshake timed out after ${timeoutMs}ms`))
      }, timeoutMs)
      const waiter: AuthWaiter = { resolve: resolveWait, reject: rejectWait, timer }
      this.authWaiters.push(waiter)
    })
  }

  sendRequest(
    type: string,
    payload: Record<string, unknown> = {},
    timeoutMs = 10_000
  ): Promise<GeminiWebEnvelope> {
    if (!this.activeSocket || this.activeSocket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('Gemini Web extension is not connected'))
    }
    const requestId = randomUUID()
    const envelope: GeminiWebEnvelope = {
      requestId,
      sessionId: this.sessionId,
      seq: ++this.seq,
      type,
      payload
    }
    return new Promise((resolveReq, rejectReq) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId)
        rejectReq(new Error(`WS request ${type} timed out after ${timeoutMs}ms`))
      }, timeoutMs)
      this.pending.set(requestId, { resolve: resolveReq, reject: rejectReq, timer })
      this.activeSocket?.send(JSON.stringify(envelope), (err) => {
        if (err) {
          clearTimeout(timer)
          this.pending.delete(requestId)
          rejectReq(err)
        }
      })
    })
  }

  async close(): Promise<void> {
    this.clearIdleTimer()
    for (const w of this.authWaiters.splice(0)) {
      clearTimeout(w.timer)
      w.reject(new Error('WS server closed'))
    }
    for (const [id, e] of this.pending.entries()) {
      clearTimeout(e.timer)
      e.reject(new Error('WS server closed'))
      this.pending.delete(id)
    }
    if (this.activeSocket) {
      this.activeSocket.terminate()
      this.activeSocket = null
    }
    if (this.wss) {
      const server = this.wss
      this.wss = null
      await new Promise<void>((res) => server.close(() => res()))
    }
  }

  private handleConnection(ws: WebSocket, req: IncomingMessage): void {
    const headerOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : null
    if (headerOrigin && !normalizeExtensionOrigin(headerOrigin)) {
      this.rejectAuth(ws, '', 'invalid_origin')
      return
    }
    let authed = false
    ws.on('message', (raw: RawData) => {
      const msg = parseWsEnvelope(raw)
      if (!msg) {
        if (!authed) {
          this.rejectAuth(ws, '', 'invalid_frame')
        }
        return
      }
      if (!authed) {
        authed = this.authenticateFrame(ws, msg, headerOrigin)
        return
      }
      this.handleAuthenticatedMessage(msg)
    })
    ws.on('close', () => {
      if (this.activeSocket === ws) {
        this.activeSocket = null
      }
    })
  }

  private authenticateFrame(
    ws: WebSocket,
    msg: GeminiWebEnvelope,
    headerOrigin: string | null
  ): boolean {
    if (msg.type !== 'AUTH') {
      this.rejectAuth(ws, msg.requestId, 'auth_required')
      return false
    }
    const { token, protocolVersion, extensionOrigin } = msg.payload
    if (protocolVersion !== GEMINI_WEB_PROTOCOL_VERSION) {
      this.rejectAuth(ws, msg.requestId, 'unsupported_protocol_version')
      return false
    }
    const normalized =
      typeof extensionOrigin === 'string' ? normalizeExtensionOrigin(extensionOrigin) : null
    const headerNormalized = headerOrigin ? normalizeExtensionOrigin(headerOrigin) : null
    if (!normalized || (headerNormalized && headerNormalized !== normalized)) {
      this.rejectAuth(ws, msg.requestId, 'invalid_origin')
      return false
    }
    if (this.boundOrigin && this.boundOrigin !== normalized) {
      this.rejectAuth(ws, msg.requestId, 'origin_mismatch')
      return false
    }
    const provided = typeof token === 'string' ? token : ''
    if (
      !safeTokenEqual(provided, this.bootstrapToken) &&
      !safeTokenEqual(provided, this.reconnectToken)
    ) {
      this.rejectAuth(ws, msg.requestId, 'invalid_token')
      return false
    }

    // Consume old token immediately and rotate to a fresh 256-bit reconnect token.
    this.bootstrapToken = null
    this.reconnectToken = generateToken256()
    this.boundOrigin = normalized
    if (this.activeSocket && this.activeSocket !== ws) {
      this.activeSocket.close(4000, 'replaced')
    }
    this.activeSocket = ws
    this.touchActivity()

    ws.send(
      JSON.stringify({
        requestId: msg.requestId,
        sessionId: this.sessionId,
        seq: ++this.seq,
        type: 'AUTH_OK',
        payload: {
          protocolVersion: GEMINI_WEB_PROTOCOL_VERSION,
          reconnectToken: this.reconnectToken,
          heartbeatIntervalMs: this.heartbeatIntervalMs
        }
      })
    )
    for (const w of this.authWaiters.splice(0)) {
      clearTimeout(w.timer)
      w.resolve({ sessionId: this.sessionId, extensionOrigin: normalized })
    }
    return true
  }

  private handleAuthenticatedMessage(msg: GeminiWebEnvelope): void {
    this.touchActivity()
    if (msg.type === 'HEARTBEAT') {
      this.lastHeartbeatAt = Date.now()
      this.heartbeatCount += 1
      return
    }
    const entry = this.pending.get(msg.requestId)
    if (entry) {
      clearTimeout(entry.timer)
      this.pending.delete(msg.requestId)
      entry.resolve(msg)
      return
    }
    this.onEvent?.(msg)
  }

  private rejectAuth(ws: WebSocket, requestId: string, reason: string): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          requestId,
          sessionId: '',
          seq: ++this.seq,
          type: 'AUTH_ERROR',
          payload: { reason }
        })
      )
    }
    ws.close(4001, reason)
  }

  private touchActivity(): void {
    this.lastActivityAt = Date.now()
    this.clearIdleTimer()
    if (this.idleTtlMs > 0) {
      this.idleTimer = setTimeout(() => {
        this.idleTimer = null
        this.onIdleTimeout?.()
      }, this.idleTtlMs)
    }
  }

  private clearIdleTimer(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
  }
}
