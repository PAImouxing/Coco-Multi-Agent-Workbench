import { COCO_THEME_STYLE_PROFILES } from './coco-theme-style-profiles'
import type { CocoTactileSfxKind, CocoThemeId } from './coco-theme-types'

let sharedTactileCtx: AudioContext | null = null
let lastTactileAt = 0

function getTactileCtx(): AudioContext | null {
  if (typeof window === 'undefined' || window.AudioContext === undefined) {
    return null
  }
  if (!sharedTactileCtx) {
    sharedTactileCtx = new window.AudioContext()
  }
  if (sharedTactileCtx.state === 'suspended') {
    void sharedTactileCtx.resume().catch(() => undefined)
  }
  return sharedTactileCtx
}

/**
 * Synthesizes warm, restrained ASMR-style tactile UI micro-sounds
 * (soft mechanical key click / glass droplet switch / gentle chime confirm)
 * instead of harsh raw oscillator beeps.
 */
export function playCocoTactileSfx(themeId: CocoThemeId, kind: CocoTactileSfxKind): void {
  const nowMs = Date.now()
  if (nowMs - lastTactileAt < 55) {
    return
  }
  lastTactileAt = nowMs

  try {
    const ctx = getTactileCtx()
    if (!ctx) {
      return
    }
    const baseHz = COCO_THEME_STYLE_PROFILES[themeId].tactileBaseHz
    const t0 = ctx.currentTime

    // Warm low-pass filter removes harsh digital fizz
    const lpf = ctx.createBiquadFilter()
    lpf.type = 'lowpass'
    lpf.frequency.setValueAtTime(kind === 'click' ? 1650 : 2400, t0)
    lpf.Q.setValueAtTime(0.8, t0)
    lpf.connect(ctx.destination)

    if (kind === 'click') {
      // Crisp wooden/mechanical micro-thock: short pitched body decaying in 42ms
      const osc = ctx.createOscillator()
      const env = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(baseHz * 0.68, t0)
      osc.frequency.exponentialRampToValueAtTime(baseHz * 0.34, t0 + 0.04)

      env.gain.setValueAtTime(0.0001, t0)
      env.gain.linearRampToValueAtTime(0.024, t0 + 0.004)
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.045)

      osc.connect(env)
      env.connect(lpf)
      osc.start(t0)
      osc.stop(t0 + 0.05)
      return
    }

    if (kind === 'switch') {
      // Liquid glass droplet: soft upward sine glide
      const osc = ctx.createOscillator()
      const env = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(baseHz * 0.85, t0)
      osc.frequency.exponentialRampToValueAtTime(baseHz * 1.18, t0 + 0.085)

      env.gain.setValueAtTime(0.0001, t0)
      env.gain.linearRampToValueAtTime(0.022, t0 + 0.01)
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11)

      osc.connect(env)
      env.connect(lpf)
      osc.start(t0)
      osc.stop(t0 + 0.12)
      return
    }

    // Confirm: gentle two-note warm bell interval
    const osc1 = ctx.createOscillator()
    const osc2 = ctx.createOscillator()
    const env = ctx.createGain()

    osc1.type = 'sine'
    osc2.type = 'sine'
    osc1.frequency.setValueAtTime(baseHz, t0)
    osc2.frequency.setValueAtTime(baseHz * 1.25, t0 + 0.05)

    env.gain.setValueAtTime(0.0001, t0)
    env.gain.linearRampToValueAtTime(0.026, t0 + 0.014)
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2)

    osc1.connect(env)
    osc2.connect(env)
    env.connect(lpf)
    osc1.start(t0)
    osc2.start(t0 + 0.05)
    osc1.stop(t0 + 0.21)
    osc2.stop(t0 + 0.22)
  } catch {
    // Ignore WebAudio restrictions in headless/test environments.
  }
}
