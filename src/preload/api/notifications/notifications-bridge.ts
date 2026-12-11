import { ipcRenderer } from 'electron'
import type {
  NotificationAttentionAcknowledgement,
  NotificationDispatchRequest,
  NotificationDeliveryProbeResult,
  NotificationDismissResult,
  NotificationDispatchResult,
  NotificationPermissionStatusResult,
  NotificationSoundDataResult,
  NotificationSoundPathResult,
  NotificationSoundResult,
  StructuredNotificationRead
} from '../../../shared/notifications/notification-settings-types'
import type { AgentSessionExecutionLocation } from '../../../shared/agent-session/lifecycle/agent-session-record'
import type { PreloadApi } from '../../api-types'
import { computeNotificationSoundGain, measureAudioBufferPeak } from './notification-sound-gain'

// Reuse sound data to avoid reading large files for every notification.
let cachedNotificationSound: {
  path: string
  blobUrl: string
  audio: HTMLAudioElement
  decodedBuffer: AudioBuffer | null
  decodedPeak: number | null
} | null = null
let sharedAudioContext: AudioContext | null = null
let activeBufferSource: AudioBufferSourceNode | null = null

function stopActiveBufferSource(): void {
  if (!activeBufferSource) {
    return
  }
  try {
    activeBufferSource.stop()
  } catch {
    // 音源已自然结束时忽略
  }
  activeBufferSource.disconnect()
  activeBufferSource = null
}

function getSharedAudioContext(): AudioContext | null {
  if (typeof AudioContext === 'undefined') {
    return null
  }
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    sharedAudioContext = new AudioContext()
  }
  return sharedAudioContext
}

async function decodeNotificationBuffer(
  bytes: Uint8Array
): Promise<{ buffer: AudioBuffer; peak: number } | null> {
  const ctx = getSharedAudioContext()
  if (!ctx) {
    return null
  }
  try {
    const copy = new ArrayBuffer(bytes.byteLength)
    new Uint8Array(copy).set(bytes)
    const buffer = await ctx.decodeAudioData(copy)
    return { buffer, peak: measureAudioBufferPeak(buffer) }
  } catch {
    return null
  }
}

function disposeCachedNotificationSound(): void {
  stopActiveBufferSource()
  if (cachedNotificationSound) {
    cachedNotificationSound.audio.pause()
    cachedNotificationSound.audio.src = ''
    URL.revokeObjectURL(cachedNotificationSound.blobUrl)
    cachedNotificationSound = null
  }
}

export const notificationsApi = {
  getDesktopAwayState: (): Promise<boolean | undefined> =>
    ipcRenderer.invoke('notifications:getDesktopAwayState'),
  dispatch: (args: Record<string, unknown>): Promise<NotificationDispatchResult> =>
    ipcRenderer.invoke('notifications:dispatch', args),
  acknowledgeAttention: (
    acknowledgement: NotificationAttentionAcknowledgement,
    executionHost?: NotificationDispatchRequest['executionHost']
  ): Promise<NotificationDismissResult> =>
    ipcRenderer.invoke('notifications:acknowledgeAttention', acknowledgement, executionHost),
  dismiss: (
    ids: string[],
    paneKeys?: string[],
    reads?: StructuredNotificationRead[]
  ): Promise<NotificationDismissResult> =>
    reads === undefined
      ? ipcRenderer.invoke('notifications:dismiss', ids, paneKeys)
      : ipcRenderer.invoke('notifications:dismiss', ids, paneKeys, reads),
  settleStructuredPrompts: (
    scope: AgentSessionExecutionLocation,
    sessionId: string,
    executionHost?: NotificationDispatchRequest['executionHost']
  ): Promise<void> =>
    ipcRenderer.invoke('notifications:settleStructuredPrompts', scope, sessionId, executionHost),
  openSystemSettings: (): Promise<void> => ipcRenderer.invoke('notifications:openSystemSettings'),
  getPermissionStatus: (): Promise<NotificationPermissionStatusResult> =>
    ipcRenderer.invoke('notifications:getPermissionStatus'),
  probeDelivery: (args?: { force?: boolean }): Promise<NotificationDeliveryProbeResult> =>
    ipcRenderer.invoke('notifications:probeDelivery', args),
  playSound: async (options?: {
    force?: boolean
    volume?: number
  }): Promise<NotificationSoundResult> => {
    try {
      const resolved: NotificationSoundPathResult = await ipcRenderer.invoke(
        'notifications:resolveSoundPath',
        { force: options?.force === true }
      )
      if (!resolved.ok) {
        // System Focus suppression is transient; keep the decoded sound for later plays.
        if (resolved.reason !== 'focus-active' && cachedNotificationSound) {
          disposeCachedNotificationSound()
        }
        return { played: false, reason: resolved.reason }
      }

      let entry = cachedNotificationSound
      if (!entry || entry.path !== resolved.path) {
        const sound = (await ipcRenderer.invoke(
          'notifications:loadSound'
        )) as NotificationSoundDataResult
        if (!sound.ok) {
          disposeCachedNotificationSound()
          return { played: false, reason: sound.reason }
        }
        // Another playSound may have populated the cache during this load.
        const latestEntry = cachedNotificationSound
        if (latestEntry?.path === sound.path) {
          entry = latestEntry
        } else {
          const arrayBuffer = new ArrayBuffer(sound.data.byteLength)
          new Uint8Array(arrayBuffer).set(sound.data)
          const blob = new Blob([arrayBuffer], { type: sound.mimeType })
          const decoded = await decodeNotificationBuffer(sound.data)
          disposeCachedNotificationSound()
          const blobUrl = URL.createObjectURL(blob)
          entry = {
            path: sound.path,
            blobUrl,
            audio: new Audio(blobUrl),
            decodedBuffer: decoded?.buffer ?? null,
            decodedPeak: decoded?.peak ?? null
          }
          cachedNotificationSound = entry
        }
      }

      // 优先走 WebAudio GainNode 归一化播放，解决部分内置音效振幅仅 4%~6% 听不见的问题
      if (entry.decodedBuffer && entry.decodedPeak !== null) {
        const ctx = getSharedAudioContext()
        if (ctx) {
          try {
            if (ctx.state === 'suspended') {
              await ctx.resume()
            }
            stopActiveBufferSource()
            const source = ctx.createBufferSource()
            const gainNode = ctx.createGain()
            source.buffer = entry.decodedBuffer
            gainNode.gain.value = computeNotificationSoundGain(entry.decodedPeak, options?.volume)
            source.connect(gainNode)
            gainNode.connect(ctx.destination)
            activeBufferSource = source
            source.onended = () => {
              if (activeBufferSource === source) {
                activeBufferSource = null
              }
              source.disconnect()
              gainNode.disconnect()
            }
            source.start(0)
            return { played: true }
          } catch {
            // WebAudio 异常时自动回退至 HTMLAudioElement
          }
        }
      }

      const audio = entry.audio
      // Replay from the start so bursts do not stack copies.
      audio.currentTime = 0
      if (typeof options?.volume === 'number' && Number.isFinite(options.volume)) {
        audio.volume = Math.min(1, Math.max(0, options.volume / 100))
      }
      try {
        await audio.play()
      } catch {
        return { played: false, reason: 'playback-failed' }
      }
      return { played: true }
    } catch {
      return { played: false, reason: 'playback-failed' }
    }
  }
} satisfies PreloadApi['notifications']
