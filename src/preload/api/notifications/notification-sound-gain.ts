// 目标峰值约 -2.85 dBFS：让所有内置/自定义通知音清晰均衡且留足余量防削波破音
export const NOTIFICATION_SOUND_TARGET_PEAK = 0.72
const MIN_NORMALIZABLE_PEAK = 0.005
const MAX_NORMALIZATION_GAIN = 18

export function measureAudioBufferPeak(buffer: {
  numberOfChannels: number
  getChannelData: (channel: number) => Float32Array
}): number {
  let peak = 0
  for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) {
    const data = buffer.getChannelData(ch)
    for (let i = 0; i < data.length; i += 1) {
      const amp = Math.abs(data[i])
      if (amp > peak) {
        peak = amp
      }
    }
  }
  return peak
}

/** 计算归一化后的播放增益：补偿极轻内置音效（如 thump/blip/bong），同时确保响亮音频不削波。 */
export function computeNotificationSoundGain(peak: number, volumePercent?: number): number {
  const volumeScale =
    typeof volumePercent === 'number' && Number.isFinite(volumePercent)
      ? Math.min(1, Math.max(0, volumePercent / 100))
      : 1

  if (volumeScale <= 0) {
    return 0
  }

  if (!Number.isFinite(peak) || peak < MIN_NORMALIZABLE_PEAK) {
    return volumeScale
  }

  const normalizedGain =
    peak < NOTIFICATION_SOUND_TARGET_PEAK
      ? Math.min(NOTIFICATION_SOUND_TARGET_PEAK / peak, MAX_NORMALIZATION_GAIN)
      : Math.min(1, NOTIFICATION_SOUND_TARGET_PEAK / peak)

  return normalizedGain * volumeScale
}
