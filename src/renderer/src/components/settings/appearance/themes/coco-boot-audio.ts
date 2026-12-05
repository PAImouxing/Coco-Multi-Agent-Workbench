import type { CocoBootCue, CocoSynthPreset, CocoThemeBootConfig } from './coco-theme-types'

type SynthRecipe = Readonly<{
  notes: readonly number[]
  type: OscillatorType
  stepMs: number
  gain: number
}>

const SYNTH_RECIPES: Readonly<Record<CocoSynthPreset, SynthRecipe>> = {
  'nerv-cold': { notes: [523.25, 659.25, 783.99, 1046.5], type: 'sine', stepMs: 110, gain: 0.06 },
  'vocaloid-arp': {
    notes: [587.33, 739.99, 880, 1174.66, 1318.51],
    type: 'triangle',
    stepMs: 85,
    gain: 0.07
  },
  'nerv-alert': { notes: [440, 554.37, 659.25, 880], type: 'sawtooth', stepMs: 95, gain: 0.04 },
  'eva-berserk': { notes: [220, 329.63, 440, 659.25], type: 'sawtooth', stepMs: 120, gain: 0.045 },
  'arcane-harp': {
    notes: [392, 493.88, 587.33, 783.99, 987.77],
    type: 'sine',
    stepMs: 135,
    gain: 0.06
  },
  'franxx-pulse': {
    notes: [493.88, 622.25, 739.99, 987.77],
    type: 'triangle',
    stepMs: 100,
    gain: 0.06
  },
  'frost-chime': {
    notes: [659.25, 783.99, 1046.5, 1318.51],
    type: 'sine',
    stepMs: 125,
    gain: 0.055
  },
  'cyber-sweep': { notes: [293.66, 440, 587.33, 880], type: 'square', stepMs: 90, gain: 0.035 },
  'domain-bell': { notes: [261.63, 392, 523.25, 783.99], type: 'sine', stepMs: 155, gain: 0.065 }
}

export class CocoBootAudioController {
  private audioCtx: AudioContext | null = null
  private customAudio: HTMLAudioElement | null = null

  playCustomAudio(dataUrl: string): boolean {
    try {
      this.stopAll()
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
      const baseFreq = recipe.notes[cueIndex % recipe.notes.length]
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      const gainNode = ctx.createGain()
      osc.type = recipe.type
      osc.frequency.setValueAtTime(baseFreq, now)
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.04, now + recipe.stepMs / 1000)
      gainNode.gain.setValueAtTime(0.0001, now)
      gainNode.gain.linearRampToValueAtTime(recipe.gain, now + 0.02)
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + recipe.stepMs / 1000 + 0.16)
      osc.connect(gainNode)
      gainNode.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + recipe.stepMs / 1000 + 0.18)
    } catch {
      // Ignore audio hardware/policy errors silently.
    }
  }

  speakCue(boot: CocoThemeBootConfig, cue: CocoBootCue): void {
    try {
      if (typeof window === 'undefined' || window.speechSynthesis === undefined) {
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
      utterance.volume = 0.72
      synth.cancel()
      synth.speak(utterance)
    } catch {
      // Speech synthesis is optional; fail silently.
    }
  }

  stopAll(): void {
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
