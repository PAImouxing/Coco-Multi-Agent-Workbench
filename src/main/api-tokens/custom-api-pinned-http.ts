import http from 'node:http'
import https from 'node:https'
import { isIP } from 'node:net'
import type { Readable } from 'node:stream'

export type PinnedTargetAddress = {
  address: string
  family: 4 | 6
}

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304])

export function normalizePinnedHeaders(headers?: RequestInit['headers']): Record<string, string> {
  const out: Record<string, string> = {}
  if (!headers) {
    return out
  }
  new Headers(headers).forEach((value, key) => {
    out[key] = value
  })
  return out
}

function toWebBody(stream: Readable): ReadableStream<Uint8Array> {
  const iterator = stream[Symbol.asyncIterator]()
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await iterator.next()
      if (done) {
        controller.close()
        return
      }
      controller.enqueue(value instanceof Uint8Array ? value : Buffer.from(value))
    },
    cancel() {
      stream.destroy()
    }
  })
}

export async function serializePinnedRequestBody(
  body: RequestInit['body']
): Promise<Buffer | null> {
  if (body === undefined || body === null) {
    return null
  }
  if (typeof body === 'string') {
    return Buffer.from(body, 'utf8')
  }
  if (body instanceof Uint8Array) {
    return Buffer.from(body)
  }
  if (body instanceof ArrayBuffer) {
    return Buffer.from(body)
  }
  return Buffer.from(await new Response(body).arrayBuffer())
}

/** 统一保护异步响应构造：拦截 3xx 重定向、校验 200..599 合法状态码并转换 Web Response。 */
export function createResponseFromIncoming(res: http.IncomingMessage, method: string): Response {
  const status = res.statusCode ?? 500
  if (status >= 300 && status < 400) {
    res.resume()
    throw new Error(`为防范 SSRF 重定向跳转，已拦截上游 HTTP ${status} 重定向响应。`)
  }
  if (!Number.isInteger(status) || status < 200 || status > 599) {
    res.destroy()
    throw new Error(`上游返回了无效 HTTP 状态码（${status}）。`)
  }
  const resHeaders = new Headers()
  for (const [key, value] of Object.entries(res.headers)) {
    if (value !== undefined) {
      resHeaders.set(key, Array.isArray(value) ? value.join(', ') : value)
    }
  }
  const bodyless = NULL_BODY_STATUSES.has(status) || method === 'HEAD'
  return new Response(bodyless ? null : toWebBody(res), {
    status,
    statusText: res.statusMessage ?? '',
    headers: resHeaders
  })
}

export type PinnedHttpRequestHandle = {
  on(event: 'close', listener: () => void): unknown
  on(event: 'error', listener: (err: Error) => void): unknown
  write: (chunk: Buffer) => unknown
  end: () => unknown
  destroy: (error?: Error) => unknown
}

export type PinnedHttpRequestLike = (
  options: https.RequestOptions,
  callback: (res: http.IncomingMessage) => void
) => PinnedHttpRequestHandle

/** 直连路径使用已授权 IP 锁定 TCP/TLS 连接目标（保持 SNI 与 Host 校验、零二次 DNS 解析、绝不自动跟随重定向）。 */
export async function fetchPinnedDirectTarget(
  url: string,
  init: RequestInit | undefined,
  pinned: PinnedTargetAddress | null,
  requestOverride?: PinnedHttpRequestLike
): Promise<Response> {
  const parsed = new URL(url)
  const signal = init?.signal
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('The operation was aborted.', 'AbortError')
  }
  const payload = await serializePinnedRequestBody(init?.body)
  const headers = normalizePinnedHeaders(init?.headers)
  const method = (init?.method ?? 'GET').toUpperCase()
  const isHttps = parsed.protocol === 'https:'
  const requestFn: PinnedHttpRequestLike =
    requestOverride ?? (isHttps ? https.request : http.request)

  const pinnedLookup = pinned
    ? (
        _hostname: string,
        options: unknown,
        callback: (
          err: NodeJS.ErrnoException | null,
          address: string | { address: string; family: number }[],
          family?: number
        ) => void
      ): void => {
        const wantsAll =
          typeof options === 'object' &&
          options !== null &&
          'all' in options &&
          Boolean(Reflect.get(options, 'all'))
        if (wantsAll) {
          callback(null, [{ address: pinned.address, family: pinned.family }])
        } else {
          callback(null, pinned.address, pinned.family)
        }
      }
    : undefined

  return new Promise<Response>((resolve, reject) => {
    let settled = false
    const settleResolve = (response: Response): void => {
      if (settled) {
        return
      }
      settled = true
      resolve(response)
    }
    const settleReject = (err: unknown): void => {
      if (settled) {
        return
      }
      settled = true
      reject(err instanceof Error ? err : new Error(String(err)))
    }

    const req = requestFn(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || undefined,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers,
        ...(isHttps && !isIP(parsed.hostname.replace(/^\[|\]$/g, ''))
          ? { servername: parsed.hostname }
          : {}),
        ...(pinnedLookup ? { lookup: pinnedLookup } : {})
      },
      (res) => {
        try {
          settleResolve(createResponseFromIncoming(res, method))
        } catch (err) {
          res.destroy()
          settleReject(err)
        }
      }
    )

    const onAbort = (): void => {
      const reason = signal?.reason ?? new DOMException('The operation was aborted.', 'AbortError')
      req.destroy(reason instanceof Error ? reason : new Error(String(reason)))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    req.on('close', () => signal?.removeEventListener('abort', onAbort))
    req.on('error', settleReject)
    if (payload) {
      req.write(payload)
    }
    req.end()
  })
}
