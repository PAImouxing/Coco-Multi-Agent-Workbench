import { describe, expect, it } from 'vitest'
import {
  computeNotificationSoundGain,
  measureAudioBufferPeak,
  NOTIFICATION_SOUND_TARGET_PEAK
} from './notification-sound-gain'

describe('notification-sound-gain loudness normalization', () => {
  it('boosts quiet built-in sounds (thump/blip/bong) to consistent audible peak without clipping', () => {
    const quietPeaks = [0.0441, 0.0528, 0.0609, 0.1034, 0.4066]
    for (const peak of quietPeaks) {
      const gain = computeNotificationSoundGain(peak, 100)
      const effectivePeak = peak * gain
      expect(effectivePeak).toBeCloseTo(NOTIFICATION_SOUND_TARGET_PEAK, 2)
      expect(effectivePeak).toBeLessThanOrEqual(NOTIFICATION_SOUND_TARGET_PEAK + 0.001)
    }
  })

  it('caps loud custom audio cleanly and avoids amplifying pure silence', () => {
    expect(computeNotificationSoundGain(0.98, 100) * 0.98).toBeCloseTo(
      NOTIFICATION_SOUND_TARGET_PEAK,
      2
    )
    expect(computeNotificationSoundGain(0, 100)).toBe(1)
    expect(computeNotificationSoundGain(0.001, 50)).toBe(0.5)
    expect(computeNotificationSoundGain(0.05, 0)).toBe(0)
  })

  it('measures max absolute sample across multi-channel buffers', () => {
    const peak = measureAudioBufferPeak({
      numberOfChannels: 2,
      getChannelData: (ch) =>
        ch === 0 ? new Float32Array([0.1, -0.25, 0.2]) : new Float32Array([-0.62, 0.3, 0])
    })
    expect(peak).toBeCloseTo(0.62, 5)
  })
})
