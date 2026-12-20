import {
  API_ENDPOINT_FINGERPRINT_PREFIX,
  buildApiEndpointFingerprint,
  resolveEffectiveBaseUrl,
  type CustomApiChatStreamEvent,
  type StartCustomApiChatStreamInput,
  type StartCustomApiChatStreamResult
} from '../../shared/api-tokens/custom-api-tokens'
import { electronHttpClient } from '../host/electron-http-client'
import type { CustomApiTokenStore } from './custom-api-token-store'
import {
  createGuardedCustomApiFetch,
  resolveElectronSessionProxy,
  type CustomApiDnsLookup,
  type CustomApiPinnedTransportFetch
} from './custom-api-guarded-fetch'
import type { CustomApiFetchImpl } from './custom-api-models-probe'
import { buildChatStreamEndpoint } from './custom-api-protocol-urls'
import { buildChatRequestBody } from './custom-api-direct-chat-request'
import {
  runDirectChatStream,
  type DirectChatActiveStreamState
} from './custom-api-direct-chat-runner'

export const CUSTOM_API_CHAT_STREAM_EVENT_CHANNEL = 'customApiTokens:chatStreamEvent'

export type CustomApiChatEventSender = {
  id: number
  isDestroyed: () => boolean
  send: (channel: string, payload: CustomApiChatStreamEvent) => void
  once?: (event: 'destroyed', listener: () => void) => void
  removeListener?: (event: 'destroyed', listener: () => void) => void
}

export type CustomApiDirectChatDeps = {
  tokenStore: Pick<CustomApiTokenStore, 'resolveById'>
  fetchImpl?: CustomApiFetchImpl
  directTransport?: CustomApiPinnedTransportFetch
  dnsLookup?: CustomApiDnsLookup
  timeoutMs?: number
}

const DEFAULT_STREAM_TIMEOUT_MS = 120_000

export class CustomApiDirectChatService {
  private readonly tokenStore: Pick<CustomApiTokenStore, 'resolveById'>
  private readonly fetchImpl: CustomApiFetchImpl
  private readonly timeoutMs: number
  private readonly activeStreams = new Map<string, DirectChatActiveStreamState>()

  constructor(deps: CustomApiDirectChatDeps) {
    this.tokenStore = deps.tokenStore
    this.fetchImpl = createGuardedCustomApiFetch({
      baseFetch: deps.fetchImpl ?? electronHttpClient.fetch,
      directTransport: deps.directTransport,
      usePinnedDirectByDefault: !deps.fetchImpl,
      dnsLookup: deps.dnsLookup,
      enforceDnsCheck: deps.dnsLookup || deps.directTransport ? true : !deps.fetchImpl,
      resolveProxy:
        deps.fetchImpl ||
        deps.directTransport ||
        !(typeof process !== 'undefined' && Boolean(process.versions?.electron))
          ? undefined
          : resolveElectronSessionProxy(() => electronHttpClient.proxySession())
    })
    this.timeoutMs = deps.timeoutMs ?? DEFAULT_STREAM_TIMEOUT_MS
  }

  async startStream(
    input: StartCustomApiChatStreamInput,
    sender: CustomApiChatEventSender
  ): Promise<StartCustomApiChatStreamResult> {
    const requestId = input.requestId.trim()
    const reject = (error: string): StartCustomApiChatStreamResult => ({
      accepted: false,
      requestId: requestId || input.requestId,
      error
    })
    if (!requestId) {
      return reject('缺少请求 ID。')
    }
    if (this.activeStreams.has(requestId)) {
      return reject('相同请求 ID 正在流式生成中。')
    }
    const [tokenId, model] = [input.tokenId.trim(), input.model.trim()]
    const expectedFingerprint =
      typeof input.expectedEndpointFingerprint === 'string'
        ? input.expectedEndpointFingerprint.trim()
        : ''
    if (!tokenId || !model || !Array.isArray(input.messages) || input.messages.length === 0) {
      return reject('令牌、模型或消息参数不完整。')
    }
    if (!expectedFingerprint || !expectedFingerprint.startsWith(API_ENDPOINT_FINGERPRINT_PREFIX)) {
      return reject(
        '缺少有效路径级接口归属指纹，为防止历史对话跨服务发送已拒绝请求，请新建对话后再试。'
      )
    }
    if (sender.isDestroyed()) {
      return reject('发起窗口已关闭。')
    }

    const controller = new AbortController()
    const emit = (payload: CustomApiChatStreamEvent): void => {
      if (!sender.isDestroyed()) {
        sender.send(CUSTOM_API_CHAT_STREAM_EVENT_CHANNEL, payload)
      }
    }
    const state: DirectChatActiveStreamState = {
      controller,
      settled: false,
      cancel: () => {
        if (state.settled) {
          return
        }
        state.settled = true
        emit({ type: 'aborted', requestId })
        controller.abort()
      },
      dispose: () => {
        state.settled = true
        controller.abort()
      }
    }
    const onDestroyed = (): void => state.dispose()
    const cleanup = (): void => {
      sender.removeListener?.('destroyed', onDestroyed)
      this.activeStreams.delete(requestId)
    }
    const failPreFetch = (error: string): StartCustomApiChatStreamResult => {
      cleanup()
      return reject(error)
    }
    sender.once?.('destroyed', onDestroyed)
    this.activeStreams.set(requestId, state)

    let token: Awaited<ReturnType<CustomApiTokenStore['resolveById']>>
    try {
      token = await this.tokenStore.resolveById(tokenId)
    } catch (error) {
      return failPreFetch(error instanceof Error ? error.message : '读取加密 API 令牌失败。')
    }
    if (state.settled || sender.isDestroyed()) {
      return failPreFetch('流式请求已取消。')
    }
    if (!token) {
      return failPreFetch('未找到对应的 API 令牌或令牌无法解密。')
    }
    if (!token.enabled) {
      return failPreFetch('该 API 令牌已禁用，请先启用后再发起对话。')
    }
    const actualFingerprint = buildApiEndpointFingerprint(
      token.provider,
      resolveEffectiveBaseUrl(token.provider, token.baseUrl)
    )
    if (actualFingerprint !== expectedFingerprint) {
      return failPreFetch(
        '该令牌的接口协议或服务地址已变更，为防止旧对话历史发送到新服务，请新建对话后再提问。'
      )
    }
    const endpoint = buildChatStreamEndpoint(token.provider, token.baseUrl, model)
    if (!endpoint.ok) {
      return failPreFetch(endpoint.error)
    }

    void runDirectChatStream({
      requestId,
      url: endpoint.url,
      provider: token.provider,
      apiKey: token.apiKey,
      body: buildChatRequestBody(
        token.provider,
        model,
        input.messages,
        input.systemPrompt,
        input.reasoningEffort
      ),
      timeoutMs: this.timeoutMs,
      fetchImpl: this.fetchImpl,
      state,
      emit,
      cleanup
    })
    return { accepted: true, requestId }
  }

  cancelStream(requestId: string): boolean {
    const state = this.activeStreams.get(requestId)
    if (!state) {
      return false
    }
    state.cancel()
    return true
  }

  disposeAll(): void {
    for (const state of this.activeStreams.values()) {
      state.dispose()
    }
    this.activeStreams.clear()
  }
}
