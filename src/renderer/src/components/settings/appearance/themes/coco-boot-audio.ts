import { COCO_THEME_STYLE_PROFILES } from './coco-theme-style-profiles'
import type {
  CocoBootCue,
  CocoSynthPreset,
  CocoThemeBootConfig,
  CocoThemeId,
  CocoUiSfxKind
} from './coco-theme-types'

type SynthRecipe = Readonly<{
  notes: readonly number[]
  type: OscillatorType
  harmonicRatio: number
  filterHz: number
  durationSec: number
  gain: number
}>

const SYNTH_RECIPES: Readonly<Record<CocoSynthPreset, SynthRecipe>> = {
  'nerv-cold': {
    notes: [523.25, 659.25, 783.99, 1046.5],
    type: 'sine',
    harmonicRatio: 1.5,
    filterHz: 2400,
    durationSec: 0.44,
    gain: 0.05
  },
  'rhine-chime': {
    notes: [440, 587.33, 659.25, 880],
    type: 'sine',
    harmonicRatio: 1.5,
    filterHz: 2200,
    durationSec: 0.46,
    gain: 0.05
  },
  'eva-berserk': {
    notes: [220, 329.63, 440, 659.25],
    type: 'sawtooth',
    harmonicRatio: 1.5,
    filterHz: 1500,
    durationSec: 0.4,
    gain: 0.032
  },
  'cyber-sweep': {
    notes: [293.66, 440, 587.33, 880],
    type: 'triangle',
    harmonicRatio: 1.5,
    filterHz: 2600,
    durationSec: 0.38,
    gain: 0.045
  },
  'vocaloid-arp': {
    notes: [587.33, 739.99, 880, 1174.66, 1318.51],
    type: 'triangle',
    harmonicRatio: 2,
    filterHz: 4200,
    durationSec: 0.36,
    gain: 0.055
  },
  'electro-koto': {
    notes: [329.63, 440, 493.88, 659.25, 880],
    type: 'triangle',
    harmonicRatio: 1.5,
    filterHz: 3000,
    durationSec: 0.48,
    gain: 0.05
  }
}

let sharedUiAudioCtx: AudioContext | null = null
let lastUiSfxAt = 0

function getOrCreateUiAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined' || window.AudioContext === undefined) {
    return null
  }
  if (!sharedUiAudioCtx) {
    sharedUiAudioCtx = new window.AudioContext()
  }
  if (sharedUiAudioCtx.state === 'suspended') {
    void sharedUiAudioCtx.resume().catch(() => undefined)
  }
  return sharedUiAudioCtx
}

export function playCocoInteractiveTone(freqHz: number, wave: OscillatorType = 'triangle'): void {
  try {
    const ctx = getOrCreateUiAudioCtx()
    if (!ctx) {
      return
    }
    const t0 = ctx.currentTime
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(3200, t0)
    filter.connect(ctx.destination)

    const osc = ctx.createOscillator()
    const oscHarm = ctx.createOscillator()
    const env = ctx.createGain()

    osc.type = wave
    oscHarm.type = 'sine'
    osc.frequency.setValueAtTime(freqHz, t0)
    oscHarm.frequency.setValueAtTime(freqHz * 1.5, t0)

    env.gain.setValueAtTime(0.0001, t0)
    env.gain.exponentialRampToValueAtTime(0.055, t0 + 0.02)
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34)

    osc.connect(env)
    oscHarm.connect(env)
    env.connect(filter)

    osc.start(t0)
    oscHarm.start(t0)
    osc.stop(t0 + 0.36)
    oscHarm.stop(t0 + 0.36)
  } catch {
    // Ignore headless WebAudio errors.
  }
}

export function playCocoUiSfx(themeId: CocoThemeId, kind: CocoUiSfxKind): void {
  const nowMs = Date.now()
  if (nowMs - lastUiSfxAt < 65) {
    return
  }
  lastUiSfxAt = nowMs

  try {
    const ctx = getOrCreateUiAudioCtx()
    if (!ctx) {
      return
    }
    const profile = COCO_THEME_STYLE_PROFILES[themeId]
    const ratioByKind: Readonly<Record<CocoUiSfxKind, readonly [number, number]>> = {
      select: [1, 1.25],
      click: [1.1, 1.35],
      send: [1, 1.5],
      tab: [0.9, 1.12]
    }
    const [r1, r2] = ratioByKind[kind]
    const t0 = ctx.currentTime

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(2600, t0)
    filter.connect(ctx.destination)

    const osc1 = ctx.createOscillator()
    const osc2 = ctx.createOscillator()
    const env = ctx.createGain()

    osc1.type = profile.sfxWave
    osc2.type = 'sine'
    osc1.frequency.setValueAtTime(profile.sfxBaseHz * r1, t0)
    osc2.frequency.setValueAtTime(profile.sfxBaseHz * r2, t0 + 0.045)

    env.gain.setValueAtTime(0.0001, t0)
    env.gain.exponentialRampToValueAtTime(0.028, t0 + 0.015)
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15)

    osc1.connect(env)
    osc2.connect(env)
    env.connect(filter)

    osc1.start(t0)
    osc2.start(t0 + 0.045)
    osc1.stop(t0 + 0.15)
    osc2.stop(t0 + 0.16)
  } catch {
    // Ignore WebAudio restrictions in headless/test environments.
  }
}

export class CocoBootAudioController {
  private audioCtx: AudioContext | null = null
  private customAudio: HTMLAudioElement | null = null
  private disposed = false

  playCustomAudio(dataUrl: string): boolean {
    try {
      this.stopAll()
      this.disposed = false
      const audio = new Audio(dataUrl)
      audio.volume = 0.8
      this.customAudio = audio
      void audio.play().catch(() => undefined)
      return true
    } catch {
      return false
    }
  }

  playSynthCue(preset: CocoSynthPreset, cueIndex: number): void {
    if (this.disposed) {
      return
    }
    try {
      if (typeof window === 'undefined' || window.AudioContext === undefined) {
        return
      }
      if (!this.audioCtx) {
        this.audioCtx = new window.AudioContext()
      }
      const ctx = this.audioCtx
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined)
      }
      const recipe = SYNTH_RECIPES[preset]
      const rootFreq = recipe.notes[cueIndex % recipe.notes.length]
      const harmonicFreq = rootFreq * recipe.harmonicRatio
      const now = ctx.currentTime

      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(recipe.filterHz, now)
      filter.frequency.exponentialRampToValueAtTime(
        recipe.filterHz * 0.45,
        now + recipe.durationSec
      )
      filter.connect(ctx.destination)

      const osc1 = ctx.createOscillator()
      const osc2 = ctx.createOscillator()
      const gain1 = ctx.createGain()
      const gain2 = ctx.createGain()

      osc1.type = recipe.type
      osc1.frequency.setValueAtTime(rootFreq, now)
      gain1.gain.setValueAtTime(0.0001, now)
      gain1.gain.exponentialRampToValueAtTime(recipe.gain, now + 0.03)
      gain1.gain.exponentialRampToValueAtTime(0.0001, now + recipe.durationSec)

      osc2.type = 'sine'
      osc2.frequency.setValueAtTime(harmonicFreq, now + 0.075)
      gain2.gain.setValueAtTime(0.0001, now + 0.075)
      gain2.gain.exponentialRampToValueAtTime(recipe.gain * 0.62, now + 0.11)
      gain2.gain.exponentialRampToValueAtTime(0.0001, now + recipe.durationSec + 0.14)

      osc1.connect(gain1)
      gain1.connect(filter)
      osc2.connect(gain2)
      gain2.connect(filter)

      osc1.start(now)
      osc1.stop(now + recipe.durationSec + 0.03)
      osc2.start(now + 0.075)
      osc2.stop(now + recipe.durationSec + 0.18)
    } catch {
      // Ignore WebAudio restrictions.
    }
  }

  speakCueAndWait(boot: CocoThemeBootConfig, cue: CocoBootCue): Promise<void> {
    if (this.disposed) {
      return Promise.resolve()
    }
    try {
      if (typeof window === 'undefined' || window.speechSynthesis === undefined) {
        return new Promise((resolve) => {
          window.setTimeout(resolve, 1400)
        })
      }
      const synth = window.speechSynthesis
      synth.cancel()
      const voices = synth.getVoices()
      const jaVoice = voices.find((v) => v.lang.toLowerCase().startsWith('ja'))
      const zhVoice = voices.find((v) => v.lang.toLowerCase().startsWith('zh'))
      const utterance = new SpeechSynthesisUtterance(jaVoice ? cue.ja : cue.zh)
      if (jaVoice) {
        utterance.voice = jaVoice
        utterance.lang = jaVoice.lang
      } else if (zhVoice) {
        utterance.voice = zhVoice
        utterance.lang = zhVoice.lang
      } else {
        utterance.lang = 'zh-CN'
      }
      utterance.pitch = boot.voice.pitch
      utterance.rate = boot.voice.rate
      utterance.volume = 0.85

      return new Promise((resolve) => {
        let settled = false
        const finish = (): void => {
          if (!settled) {
            settled = true
            resolve()
          }
        }
        const safetyTimer = window.setTimeout(finish, 6000)
        utterance.onend = () => {
          window.clearTimeout(safetyTimer)
          finish()
        }
        utterance.onerror = () => {
          window.clearTimeout(safetyTimer)
          finish()
        }
        synth.speak(utterance)
      })
    } catch {
      return Promise.resolve()
    }
  }

  stopAll(): void {
    this.disposed = true
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis !== undefined) {
        window.speechSynthesis.cancel()
      }
    } catch {
      // Ignore speech cleanup errors.
    }
    if (this.customAudio) {
      this.customAudio.pause()
      this.customAudio.currentTime = 0
      this.customAudio = null
    }
  }
}
