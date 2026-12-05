import type { CocoBootCue, CocoSynthPreset, CocoThemeBootConfig } from './coco-theme-types'

type SynthRecipe = Readonly<{
  notes: readonly number[]
  type: OscillatorType
  durationSec: number
  gain: number
}>

const SYNTH_RECIPES: Readonly<Record<CocoSynthPreset, SynthRecipe>> = {
  'nerv-cold': {
    notes: [523.25, 659.25, 783.99, 1046.5],
    type: 'sine',
    durationSec: 0.42,
    gain: 0.055
  },
  'vocaloid-arp': {
    notes: [587.33, 739.99, 880, 1174.66, 1318.51],
    type: 'triangle',
    durationSec: 0.36,
    gain: 0.06
  },
  'nerv-alert': {
    notes: [440, 554.37, 659.25, 880],
    type: 'triangle',
    durationSec: 0.38,
    gain: 0.05
  },
  'eva-berserk': {
    notes: [220, 329.63, 440, 659.25],
    type: 'sawtooth',
    durationSec: 0.4,
    gain: 0.035
  },
  'arcane-harp': {
    notes: [392, 493.88, 587.33, 783.99, 987.77],
    type: 'sine',
    durationSec: 0.55,
    gain: 0.055
  },
  'franxx-pulse': {
    notes: [493.88, 622.25, 739.99, 987.77],
    type: 'triangle',
    durationSec: 0.4,
    gain: 0.055
  },
  'frost-chime': {
    notes: [659.25, 783.99, 1046.5, 1318.51],
    type: 'sine',
    durationSec: 0.5,
    gain: 0.05
  },
  'cyber-sweep': {
    notes: [293.66, 440, 587.33, 880],
    type: 'triangle',
    durationSec: 0.38,
    gain: 0.045
  },
  'domain-bell': {
    notes: [261.63, 392, 523.25, 783.99],
    type: 'sine',
    durationSec: 0.6,
    gain: 0.06
  },
  'rhine-chime': {
    notes: [440, 587.33, 659.25, 880],
    type: 'sine',
    durationSec: 0.48,
    gain: 0.055
  },
  'prism-crystal': {
    notes: [523.25, 783.99, 987.77, 1318.51],
    type: 'sine',
    durationSec: 0.52,
    gain: 0.05
  },
  'electro-koto': {
    notes: [329.63, 493.88, 659.25, 987.77],
    type: 'triangle',
    durationSec: 0.46,
    gain: 0.055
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
      const harmonyFreq = recipe.notes[(cueIndex + 1) % recipe.notes.length]
      const now = ctx.currentTime

      for (const [offset, freq, gainScale] of [
        [0, rootFreq, 1],
        [0.09, harmonyFreq, 0.65]
      ] as const) {
        const osc = ctx.createOscillator()
        const gainNode = ctx.createGain()
        osc.type = recipe.type
        osc.frequency.setValueAtTime(freq, now + offset)
        gainNode.gain.setValueAtTime(0.0001, now + offset)
        gainNode.gain.linearRampToValueAtTime(recipe.gain * gainScale, now + offset + 0.025)
        gainNode.gain.exponentialRampToValueAtTime(0.0001, now + offset + recipe.durationSec)
        osc.connect(gainNode)
        gainNode.connect(ctx.destination)
        osc.start(now + offset)
        osc.stop(now + offset + recipe.durationSec + 0.04)
      }
    } catch {
      // Ignore audio hardware/policy errors silently.
    }
  }

  speakCueAndWait(boot: CocoThemeBootConfig, cue: CocoBootCue): Promise<void> {
    return new Promise((resolve) => {
      if (this.disposed) {
        resolve()
        return
      }
      try {
        if (typeof window === 'undefined' || window.speechSynthesis === undefined) {
          window.setTimeout(resolve, 1800)
          return
        }
        const synth = window.speechSynthesis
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
        utterance.volume = 0.78

        let settled = false
        const finish = (): void => {
          if (!settled) {
            settled = true
            window.clearTimeout(fallbackTimer)
            resolve()
          }
        }
        const fallbackTimer = window.setTimeout(finish, 6000)
        utterance.onend = finish
        utterance.onerror = finish
        synth.speak(utterance)
      } catch {
        window.setTimeout(resolve, 1600)
      }
    })
  }

  stopAll(): void {
    this.disposed = true
    if (this.customAudio) {
      this.customAudio.pause()
      this.customAudio.currentTime = 0
      this.customAudio = null
    }
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis !== undefined) {
        window.speechSynthesis.cancel()
      }
    } catch {
      // Ignore cleanup errors.
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => undefined)
      this.audioCtx = null
    }
  }
}
