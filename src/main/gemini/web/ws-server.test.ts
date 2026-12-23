import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'
import {
  GEMINI_WEB_PROTOCOL_VERSION,
  GeminiWebWsServer,
  prepareExtensionRuntimeDir,
  type GeminiWebEnvelope
} from './ws-server'

const createdDirs: string[] = []
const activeServers: GeminiWebWsServer[] = []
const activeSockets: WebSocket[] = []

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  createdDirs.push(dir)
  return dir
}

function openClient(port: number, origin?: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(
      `ws://127.0.0.1:${port}`,
      origin ? { headers: { Origin: origin } } : undefined
    )
    activeSockets.push(ws)
    ws.once('open', () => resolve(ws))
    ws.once('error', reject)
  })
}

function nextMessage(ws: WebSocket): Promise<GeminiWebEnvelope> {
  return new Promise((resolve, reject) => {
    ws.once('message', (raw) => {
      const parsed: GeminiWebEnvelope = JSON.parse(raw.toString())
      resolve(parsed)
    })
    ws.once('error', reject)
  })
}

function waitClose(ws: WebSocket): Promise<{ code: number; reason: string }> {
  return new Promise((resolve) => {
    if (ws.readyState === WebSocket.CLOSED) {
      resolve({ code: 0, reason: '' })
      return
    }
    ws.once('close', (code, reason) => resolve({ code, reason: reason.toString('utf8') }))
  })
}

afterEach(async () => {
  for (const ws of activeSockets.splice(0)) {
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      ws.terminate()
    }
  }
  for (const server of activeServers.splice(0)) {
    await server.close()
  }
  for (const dir of createdDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true })
  }
})

describe('GeminiWebWsServer', () => {
  it('消费一次性启动令牌并在重连时轮换 reconnectToken', async () => {
    const server = new GeminiWebWsServer({ idleTtlMs: 60_000 })
    activeServers.push(server)
    const { port, token } = await server.start()
    expect(token).toMatch(/^[0-9a-f]{64}$/)

    const extOrigin = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop/'
    const ws1 = await openClient(port, extOrigin)
    const authOk1Promise = nextMessage(ws1)
    ws1.send(
      JSON.stringify({
        requestId: 'a1',
        sessionId: '',
        seq: 1,
        type: 'AUTH',
        payload: { token, protocolVersion: GEMINI_WEB_PROTOCOL_VERSION, extensionOrigin: extOrigin }
      })
    )
    const authOk1 = await authOk1Promise
    expect(authOk1.type).toBe('AUTH_OK')
    const reconnect1 = String(authOk1.payload.reconnectToken)
    expect(reconnect1).toMatch(/^[0-9a-f]{64}$/)
    expect(reconnect1).not.toBe(token)
    ws1.close()

    // Old one-time bootstrap token must be rejected immediately.
    const wsReplay = await openClient(port, extOrigin)
    const replayClose = waitClose(wsReplay)
    const replayErr = nextMessage(wsReplay)
    wsReplay.send(
      JSON.stringify({
        requestId: 'a2',
        sessionId: '',
        seq: 2,
        type: 'AUTH',
        payload: { token, protocolVersion: GEMINI_WEB_PROTOCOL_VERSION, extensionOrigin: extOrigin }
      })
    )
    expect((await replayErr).payload.reason).toBe('invalid_token')
    expect((await replayClose).code).toBe(4001)

    // Reconnecting with reconnectToken succeeds and rotates again.
    const ws2 = await openClient(port, extOrigin)
    const authOk2Promise = nextMessage(ws2)
    ws2.send(
      JSON.stringify({
        requestId: 'a3',
        sessionId: '',
        seq: 3,
        type: 'AUTH',
        payload: {
          token: reconnect1,
          protocolVersion: GEMINI_WEB_PROTOCOL_VERSION,
          extensionOrigin: extOrigin
        }
      })
    )
    const authOk2 = await authOk2Promise
    expect(authOk2.type).toBe('AUTH_OK')
    expect(String(authOk2.payload.reconnectToken)).not.toBe(reconnect1)
  })

  it('拒绝非 chrome-extension:// Origin 与错误协议版本', async () => {
    const server = new GeminiWebWsServer({ idleTtlMs: 60_000 })
    activeServers.push(server)
    const { port, token } = await server.start()

    // Non-extension Origin in payload is rejected.
    const wsBadOrigin = await openClient(port)
    const badOriginClose = waitClose(wsBadOrigin)
    const badOriginMsg = nextMessage(wsBadOrigin)
    wsBadOrigin.send(
      JSON.stringify({
        requestId: 'o1',
        sessionId: '',
        seq: 1,
        type: 'AUTH',
        payload: { token, protocolVersion: 1, extensionOrigin: 'https://evil.example.com' }
      })
    )
    expect((await badOriginMsg).payload.reason).toBe('invalid_origin')
    expect((await badOriginClose).code).toBe(4001)

    // Wrong protocolVersion is rejected.
    const wsBadVer = await openClient(port)
    const badVerClose = waitClose(wsBadVer)
    const badVerMsg = nextMessage(wsBadVer)
    wsBadVer.send(
      JSON.stringify({
        requestId: 'v1',
        sessionId: '',
        seq: 1,
        type: 'AUTH',
        payload: { token, protocolVersion: 99, extensionOrigin: 'chrome-extension://test-ext-id' }
      })
    )
    expect((await badVerMsg).payload.reason).toBe('unsupported_protocol_version')
    expect((await badVerClose).code).toBe(4001)
  })

  it('支持信封 sendRequest 成功往返与超时报错', async () => {
    const server = new GeminiWebWsServer({ idleTtlMs: 60_000 })
    activeServers.push(server)
    const { port, token } = await server.start()
    const extOrigin = 'chrome-extension://probe-ext-01'

    const ws = await openClient(port, extOrigin)
    const authOk = nextMessage(ws)
    ws.send(
      JSON.stringify({
        requestId: 'auth-req',
        sessionId: '',
        seq: 1,
        type: 'AUTH',
        payload: { token, protocolVersion: 1, extensionOrigin: extOrigin }
      })
    )
    await authOk
    await server.waitForAuthenticated(1000)

    ws.on('message', (raw) => {
      const incoming: GeminiWebEnvelope = JSON.parse(raw.toString())
      if (incoming.type === 'PING') {
        ws.send(
          JSON.stringify({
            requestId: incoming.requestId,
            sessionId: incoming.sessionId,
            seq: 10,
            type: 'PONG',
            payload: { ok: true, echo: incoming.payload.echo }
          })
        )
      }
    })

    const pong = await server.sendRequest('PING', { echo: 'hello' }, 1000)
    expect(pong.type).toBe('PONG')
    expect(pong.payload.echo).toBe('hello')

    await expect(server.sendRequest('NO_REPLY', {}, 80)).rejects.toThrow(/timed out/)
  })

  it('记录心跳保活并在超过闲置 TTL 时触发回调', async () => {
    let idleFired = 0
    const server = new GeminiWebWsServer({
      idleTtlMs: 120,
      onIdleTimeout: () => {
        idleFired += 1
      }
    })
    activeServers.push(server)
    const { port, token } = await server.start()
    const extOrigin = 'chrome-extension://hb-ext-01'

    const ws = await openClient(port, extOrigin)
    const authOk = nextMessage(ws)
    ws.send(
      JSON.stringify({
        requestId: 'hb-auth',
        sessionId: '',
        seq: 1,
        type: 'AUTH',
        payload: { token, protocolVersion: 1, extensionOrigin: extOrigin }
      })
    )
    await authOk

    // Heartbeat after 60ms keeps idle timer alive beyond original 120ms window.
    await new Promise((r) => setTimeout(r, 60))
    ws.send(
      JSON.stringify({
        requestId: 'hb-1',
        sessionId: '',
        seq: 2,
        type: 'HEARTBEAT',
        payload: { now: Date.now() }
      })
    )
    await new Promise((r) => setTimeout(r, 80))
    expect(server.getStats().heartbeatCount).toBe(1)
    expect(server.getStats().lastHeartbeatAt).toBeTypeOf('number')
    expect(idleFired).toBe(0)

    // Stopping heartbeats triggers idle TTL callback.
    await new Promise((r) => setTimeout(r, 120))
    expect(idleFired).toBe(1)
  })

  it('prepareExtensionRuntimeDir 仅在探针模式向可写副本追加白名单且不修改源文件', async () => {
    const srcDir = await makeTempDir('coco-ext-src-')
    const dstDir = await makeTempDir('coco-ext-dst-')
    const originalManifest = {
      manifest_version: 3,
      name: 'Test',
      version: '0.1.0',
      host_permissions: ['https://gemini.google.com/*'],
      content_scripts: [{ matches: ['https://gemini.google.com/*'], js: ['content.js'] }]
    }
    await writeFile(
      join(srcDir, 'manifest.json'),
      JSON.stringify(originalManifest, null, 2),
      'utf8'
    )
    await writeFile(join(srcDir, 'content.js'), '// content', 'utf8')

    const { bootstrapPath, manifestPath } = await prepareExtensionRuntimeDir(srcDir, dstDir, {
      port: 54321,
      token: 'secret-token-value',
      probeOrigins: ['http://127.0.0.1/*']
    })

    const bootstrap: Record<string, unknown> = JSON.parse(await readFile(bootstrapPath, 'utf8'))
    expect(bootstrap.port).toBe(54321)
    expect(bootstrap.token).toBe('secret-token-value')
    expect(bootstrap.protocolVersion).toBe(1)

    const dstManifest: typeof originalManifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    expect(dstManifest.host_permissions).toContain('http://127.0.0.1/*')
    expect(dstManifest.content_scripts[0].matches).toContain('http://127.0.0.1/*')

    // Source manifest must remain untouched.
    const srcManifest: typeof originalManifest = JSON.parse(
      await readFile(join(srcDir, 'manifest.json'), 'utf8')
    )
    expect(srcManifest.host_permissions).toEqual(['https://gemini.google.com/*'])
  })
})
