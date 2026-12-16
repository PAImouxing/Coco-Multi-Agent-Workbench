import http from 'node:http'
import https from 'node:https'
import { isIP } from 'node:net'
import type { Duplex } from 'node:stream'
import tls from 'node:tls'
import { isBlockedRemoteTargetIp } from '../../shared/api-tokens/custom-api-url-policy'
import {
  createResponseFromIncoming,
  normalizePinnedHeaders,
  serializePinnedRequestBody,
  type PinnedHttpRequestHandle,
  type PinnedHttpRequestLike,
  type PinnedTargetAddress
} from './custom-api-pinned-http'

export type PinnedProxyEndpoint = {
  scheme: 'PROXY' | 'HTTP'
  host: string
  port: number
}

export type PinnedConnectRequestHandle = {
  on(
    event: 'connect',
    listener: (res: http.IncomingMessage, socket: Duplex, head: Buffer) => void
  ): unknown
  on(event: 'response', listener: (res: http.IncomingMessage) => void): unknown
  on(event: 'error', listener: (err: Error) => void): unknown
  end: () => unknown
  destroy: (error?: Error) => unknown
}

export type PinnedConnectRequestLike = (options: http.RequestOptions) => PinnedConnectRequestHandle

export type PinnedTlsUpgradeLike = (options: {
  socket: Duplex
  servername?: string
  rejectUnauthorized: boolean
}) => Duplex

export type PinnedProxyTransportOverrides = {
  connectRequest?: PinnedConnectRequestLike
  upgradeTls?: PinnedTlsUpgradeLike
  httpsRequest?: PinnedHttpRequestLike
}

function formatConnectAuthority(pinned: PinnedTargetAddress, port: string): string {
  return pinned.family === 6 ? `[${pinned.address}]:${port}` : `${pinned.address}:${port}`
}

/**
 * 经 HTTP 代理建立目标 IP 锁定的 HTTPS CONNECT 隧道：
 * 1. 向代理直接发送 `CONNECT <已验证公网IP>:<端口>`，杜绝代理侧二次 DNS 重绑定。
 * 2. 隧道内升级 TLS 并以原始域名做 SNI 与证书校验，Host 头保持原始域名，零 3xx 重定向跟随。
 */
export async function fetchPinnedHttpProxyTarget(
  url: string,
  init: RequestInit | undefined,
  proxy: PinnedProxyEndpoint,
  pinned: PinnedTargetAddress,
  overrides?: PinnedProxyTransportOverrides
): Promise<Response> {
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:') {
    throw new Error('代理目标 IP 锁定隧道仅支持 https:// 远程接口。')
  }
  const ipVersion = isIP(pinned.address)
  if ((ipVersion !== 4 && ipVersion !== 6) || isBlockedRemoteTargetIp(pinned.address)) {
    throw new Error('代理目标 IP 未通过公网地址校验，已拒绝建立 CONNECT 隧道。')
  }
  const signal = init?.signal
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('The operation was aborted.', 'AbortError')
  }

  const payload = await serializePinnedRequestBody(init?.body)
  const headers = normalizePinnedHeaders(init?.headers)
  const method = (init?.method ?? 'GET').toUpperCase()
  const targetPort = parsed.port || '443'
  const connectAuthority = formatConnectAuthority(pinned, targetPort)
  const bareHost = parsed.hostname.replace(/^\[|\]$/g, '')
  const servername = isIP(bareHost) ? undefined : parsed.hostname

  const connectReqFn: PinnedConnectRequestLike = overrides?.connectRequest ?? http.request
  const upgradeTlsFn: PinnedTlsUpgradeLike = overrides?.upgradeTls ?? ((opts) => tls.connect(opts))
  const httpsReqFn: PinnedHttpRequestLike = overrides?.httpsRequest ?? https.request

  return new Promise<Response>((resolve, reject) => {
    let settled = false
    let activeTlsSocket: Duplex | null = null
    let activeInnerReq: PinnedHttpRequestHandle | null = null
    let activeIncomingRes: http.IncomingMessage | null = null

    const cleanupAbort = (): void => {
      signal?.removeEventListener('abort', onAbort)
    }
    const settleResolve = (response: Response): void => {
      if (settled) {
        return
      }
      settled = true
      // 收到响应头后保留 AbortSignal 监听直至响应正文结束或关闭，确保流式读体可及时取消
      resolve(response)
    }
    const settleReject = (err: unknown): void => {
      if (settled) {
        return
      }
      settled = true
      cleanupAbort()
      activeIncomingRes?.destroy()
      activeInnerReq?.destroy()
      activeTlsSocket?.destroy()
      reject(err instanceof Error ? err : new Error(String(err)))
    }

    const connectReq = connectReqFn({
      host: proxy.host,
      port: proxy.port,
      method: 'CONNECT',
      path: connectAuthority,
      headers: { Host: connectAuthority },
      agent: false
    })

    const onAbort = (): void => {
      const reason = signal?.reason ?? new DOMException('The operation was aborted.', 'AbortError')
      const err = reason instanceof Error ? reason : new Error(String(reason))
      cleanupAbort()
      connectReq.destroy(err)
      activeIncomingRes?.destroy(err)
      activeInnerReq?.destroy(err)
      activeTlsSocket?.destroy(err)
      if (!settled) {
        settleReject(err)
      }
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    connectReq.on('error', settleReject)
    connectReq.on('response', (res) => {
      res.resume()
      settleReject(new Error(`代理拒绝建立 CONNECT 隧道（HTTP ${res.statusCode ?? 0}）。`))
    })

    connectReq.on('connect', (connectRes, socket, head) => {
      try {
        if (settled) {
          socket.destroy()
          return
        }
        const connectStatus = connectRes.statusCode ?? 0
        if (connectStatus !== 200) {
          socket.destroy()
          settleReject(new Error(`代理 CONNECT 隧道建立失败（HTTP ${connectStatus}）。`))
          return
        }
        if (head.length > 0) {
          socket.unshift(head)
        }
        const tlsSocket = upgradeTlsFn({
          socket,
          ...(servername ? { servername } : {}),
          rejectUnauthorized: true
        })
        activeTlsSocket = tlsSocket
        tlsSocket.on('error', settleReject)

        // 不传 agent: false，确保 Node 原生 https.request 直接走显式 createConnection 复用既有 TLS 隧道
        const innerReq = httpsReqFn(
          {
            protocol: 'https:',
            hostname: parsed.hostname,
            port: parsed.port || undefined,
            path: `${parsed.pathname}${parsed.search}`,
            method,
            headers,
            ...(servername ? { servername } : {}),
            createConnection: () => tlsSocket
          },
          (res) => {
            try {
              activeIncomingRes = res
              res.once('end', cleanupAbort)
              res.once('close', cleanupAbort)
              res.once('error', cleanupAbort)
              const response = createResponseFromIncoming(res, method)
              if (signal?.aborted) {
                onAbort()
                return
              }
              settleResolve(response)
            } catch (err) {
              res.destroy()
              settleReject(err)
            }
          }
        )
        activeInnerReq = innerReq
        innerReq.on('close', () => {
          if (!activeIncomingRes) {
            cleanupAbort()
          }
        })
        innerReq.on('error', settleReject)
        if (payload) {
          innerReq.write(payload)
        }
        innerReq.end()
      } catch (err) {
        socket.destroy()
        settleReject(err)
      }
    })

    connectReq.end()
  })
}
