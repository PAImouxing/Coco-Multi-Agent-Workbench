import { useEffect, useState } from 'react'
import { Play, Volume2, VolumeX, X } from 'lucide-react'
import type { CocoThemeCustomAssets, CocoThemePreset } from './coco-theme-types'

type MikuBootViewProps = {
  preset: CocoThemePreset
  assets: CocoThemeCustomAssets
  voiceOn: boolean
  onToggleVoice: () => void
  onEnter: () => void
  forcedAct?: 1 | 2 | 3
}

const EQ_BARS = [
  { id: 'e1', h: 18, d: 0 },
  { id: 'e2', h: 34, d: 0.1 },
  { id: 'e3', h: 24, d: 0.2 },
  { id: 'e4', h: 48, d: 0.3 },
  { id: 'e5', h: 30, d: 0.4 },
  { id: 'e6', h: 56, d: 0.5 },
  { id: 'e7', h: 40, d: 0.6 },
  { id: 'e8', h: 62, d: 0.7 },
  { id: 'e9', h: 32, d: 0.8 },
  { id: 'e10', h: 50, d: 0.9 },
  { id: 'e11', h: 26, d: 1 },
  { id: 'e12', h: 42, d: 1.1 },
  { id: 'e13', h: 22, d: 1.2 },
  { id: 'e14', h: 36, d: 1.3 },
  { id: 'e15', h: 28, d: 1.4 },
  { id: 'e16', h: 44, d: 1.5 }
] as const

export function CocoMikuBootView({
  preset,
  assets,
  voiceOn,
  onToggleVoice,
  onEnter,
  forcedAct
}: MikuBootViewProps): React.JSX.Element {
  const [act, setAct] = useState<1 | 2 | 3>(forcedAct ?? 1)
  const [freq, setFreq] = useState<number>(forcedAct === 3 ? 39 : forcedAct === 2 ? 21.4 : 0)

  useEffect(() => {
    if (forcedAct !== undefined) {
      return
    }
    const t2 = window.setTimeout(() => setAct(2), 1500)
    const t3 = window.setTimeout(() => {
      setFreq(39)
      setAct(3)
    }, 3600)
    let rafId = 0
    const startTs = performance.now()
    const tick = (now: number): void => {
      const elapsed = now - startTs
      if (elapsed >= 1500 && elapsed <= 3600) {
        const p = Math.min(1, (elapsed - 1500) / 2050)
        const eased = 1 - (1 - p) ** 3
        setFreq(Number((eased * 39).toFixed(1)))
      }
      if (elapsed < 3650) {
        rafId = window.requestAnimationFrame(tick)
      }
    }
    rafId = window.requestAnimationFrame(tick)
    return () => {
      window.clearTimeout(t2)
      window.clearTimeout(t3)
      window.cancelAnimationFrame(rafId)
    }
  }, [forcedAct])

  const progressPct = Math.min(100, Math.round((freq / 39) * 100))
  const avatarSrc = assets.avatarDataUrl ?? preset.styleProfile.avatarUrl

  return (
    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-[#051015] text-[#f0fdfa]">
      {/* Full-bleed horizontal acoustic waveform backdrop */}
      <svg
        viewBox="0 0 1440 360"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 top-1/2 z-0 h-64 w-full -translate-y-1/2 text-[#39c5bb] opacity-20"
        fill="none"
        stroke="currentColor"
        aria-hidden="true"
      >
        <path d="M0 180q90-120 180 0t180 0 180 0 180 0 180 0 180 0 180 0 180 0" strokeWidth="2" />
        <path
          d="M0 180q72 86 144 0t144 0 144 0 144 0 144 0 144 0 144 0 144 0 144 0 144 0"
          strokeWidth="1"
          opacity="0.55"
        />
      </svg>

      {/* Top minimal stage header */}
      <div className="relative z-10 flex items-center justify-between border-b border-[#39c5bb]/15 px-10 py-5">
        <div className="flex items-center gap-3">
          <span className="inline-block size-2.5 rounded-full bg-[#39c5bb]" />
          <span className="font-mono text-xs font-bold tracking-[0.24em]">MIKU 01 // ACOUSTIC</span>
          <span className="rounded-full border border-[#39c5bb]/30 px-2.5 py-0.5 font-mono text-[10px] text-[#39c5bb]">
            COCO STAGE
          </span>
        </div>
        <div className="font-mono text-[11px] tracking-[0.2em] text-[#89b8b5]">
          TRACK 01 · 39.0 HZ
        </div>
      </div>

      {/* Main asymmetric stage area (zero circular EVA ring template) */}
      <div className="relative z-10 flex flex-1 items-center justify-center px-12">
        {act === 1 ? (
          <div className="flex flex-col items-start gap-4">
            <div className="font-mono text-xs tracking-[0.34em] text-[#f43f8e]">
              VOCALOID SYNTHESIS // STAGE INIT
            </div>
            <div className="text-7xl font-black tracking-[-0.04em] text-[#f0fdfa]">
              39.0 <span className="text-[#39c5bb]">Hz</span>
            </div>
            <div className="text-base tracking-[0.24em] text-[#89b8b5]">
              初音未来 · COCO 声波多智能体舞台唤醒中
            </div>
          </div>
        ) : act === 2 ? (
          <div className="w-full max-w-2xl space-y-6">
            <div className="flex items-end justify-between">
              <div>
                <div className="font-mono text-[11px] tracking-[0.28em] text-[#39c5bb]">
                  RESONANCE CALIBRATION
                </div>
                <div className="mt-1 text-3xl font-bold tracking-wider">声波共振校准</div>
              </div>
              <div className="font-mono text-4xl font-bold tabular-nums text-[#39c5bb]">
                {freq.toFixed(1)}
                <span className="ml-1 text-base text-[#89b8b5]">Hz</span>
              </div>
            </div>
            {/* Horizontal DAW timeline bar */}
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#0e2630]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#39c5bb] to-[#f43f8e] transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between font-mono text-[11px] text-[#89b8b5]">
              <span>00:00.0</span>
              <span>CHANNEL 01 · MULTI-AGENT SYNC {progressPct}%</span>
              <span>00:03.9</span>
            </div>
          </div>
        ) : (
          /* Act 3: Asymmetric Vinyl Record + Editorial Music Deck */
          <div className="flex w-full max-w-3xl items-center gap-12 rounded-3xl border border-[#39c5bb]/25 bg-[#081921]/85 p-10 shadow-2xl backdrop-blur-xl">
            <div className="coco-miku-vinyl relative flex size-52 shrink-0 items-center justify-center rounded-full border border-[#39c5bb]/35 bg-[#040c10] shadow-2xl">
              <div className="pointer-events-none absolute inset-3 rounded-full border border-[#39c5bb]/15" />
              <div className="pointer-events-none absolute inset-7 rounded-full border border-[#39c5bb]/15" />
              <div className="pointer-events-none absolute inset-11 rounded-full border border-[#f43f8e]/20" />
              {avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt={preset.label}
                  className="size-24 rounded-full border-2 border-[#39c5bb] object-cover"
                />
              ) : null}
              <span className="pointer-events-none absolute size-3 rounded-full border border-[#39c5bb] bg-[#051015]" />
            </div>

            <div className="flex flex-1 flex-col items-start gap-4">
              <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.26em] text-[#39c5bb]">
                <span className="inline-block size-2 rounded-full bg-[#f43f8e]" />
                <span>STAGE READY · 39.0 HZ LOCKED</span>
              </div>
              <div className="text-4xl font-black tracking-tight text-[#f0fdfa]">
                初音未来 <span className="font-light text-[#39c5bb]">/ 01</span>
              </div>
              <div className="text-xs leading-relaxed text-[#89b8b5]">
                HATSUNE MIKU · COCO MULTI-AGENT ACOUSTIC WORKBENCH
                <br />
                全部代理与工作区音轨已同步就绪，点击下方播放键进入舞台。
              </div>
              <button
                type="button"
                onClick={onEnter}
                className="mt-2 inline-flex cursor-pointer items-center gap-3 rounded-full bg-gradient-to-r from-[#39c5bb] to-[#5eead4] px-7 py-3 text-xs font-bold tracking-[0.16em] text-[#041717] transition-transform hover:scale-[1.02] active:scale-[0.98]"
              >
                <Play className="size-4 fill-current" />
                <span>PLAY · 进入 Coco 声波工作台</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom rhythmic equalizer footer */}
      <div className="relative z-10 flex items-end justify-between border-t border-[#39c5bb]/15 px-10 py-4">
        <div className="flex items-end gap-1.5">
          {EQ_BARS.map((bar) => (
            <span
              key={bar.id}
              className="coco-miku-eq-bar inline-block w-1 rounded-full bg-[#39c5bb]/70"
              style={{ height: `${Math.round(bar.h * 0.45)}px`, animationDelay: `${bar.d}s` }}
            />
          ))}
        </div>
        <div className="flex items-center gap-4 font-mono text-[11px] text-[#89b8b5]">
          <button
            type="button"
            onClick={onToggleVoice}
            className="inline-flex items-center gap-1 hover:text-[#39c5bb]"
          >
            {voiceOn ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
            {voiceOn ? '声轨开' : '已静音'}
          </button>
          <button
            type="button"
            onClick={onEnter}
            className="inline-flex items-center gap-1 hover:text-[#39c5bb]"
          >
            <X className="size-3.5" />
            Esc 跳过
          </button>
        </div>
      </div>
    </div>
  )
}
