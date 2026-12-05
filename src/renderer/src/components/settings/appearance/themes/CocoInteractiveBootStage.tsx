import { useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { playCocoInteractiveTone } from './coco-boot-audio'
import type { CocoThemePreset } from './coco-theme-types'

type InteractiveBootStageProps = {
  preset: CocoThemePreset
  soundEnabled: boolean
  onUnlocked: () => void
}

const RHINE_MODULES = ['AGT', 'MCP', 'GIT', 'CTX'] as const
const MAGI_CORES = ['MELCHIOR-1', 'BALTHASAR-2', 'CASPER-3'] as const
const CYBER_CODES = ['55', 'BD', 'E9'] as const
const MIKU_KEYS = [
  { label: 'DO · C5', hz: 523.25 },
  { label: 'MI · E5', hz: 659.25 },
  { label: 'SO · G5', hz: 783.99 },
  { label: 'DO · C6', hz: 1046.5 }
] as const
const RAIDEN_TOMOE = [
  { label: '一 · 雷鸣', hz: 440 },
  { label: '二 · 稻光', hz: 587.33 },
  { label: '三 · 永恒', hz: 659.25 }
] as const

export function CocoInteractiveBootStage({
  preset,
  soundEnabled,
  onUnlocked
}: InteractiveBootStageProps): React.JSX.Element {
  const [syncValue, setSyncValue] = useState(32)
  const [checkedKeys, setCheckedKeys] = useState<readonly string[]>([])

  const palette = preset.palette
  const kind = preset.styleProfile.interactiveBootKind

  const triggerTone = (hz: number, wave: OscillatorType = 'triangle'): void => {
    if (soundEnabled) {
      playCocoInteractiveTone(hz, wave)
    }
  }

  const toggleItem = (key: string, totalNeeded: number, toneHz: number): void => {
    if (checkedKeys.includes(key)) {
      triggerTone(toneHz)
      return
    }
    const next = [...checkedKeys, key]
    setCheckedKeys(next)
    triggerTone(toneHz)
    if (next.length >= totalNeeded) {
      onUnlocked()
    }
  }

  if (kind === 'sync-slider') {
    const unlocked = syncValue >= 90
    return (
      <div
        className="w-full space-y-3 rounded-lg border p-4"
        style={{ borderColor: palette.border, backgroundColor: palette.surface }}
      >
        <div className="flex items-center justify-between text-xs font-medium">
          <span style={{ color: palette.textMuted }}>拖动滑块校准神经同步率（≥ 90% 解锁）</span>
          <span className="font-mono text-sm font-bold" style={{ color: palette.accent }}>
            {syncValue}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={syncValue}
          onChange={(e) => {
            const val = Number(e.target.value)
            setSyncValue(val)
            triggerTone(420 + val * 4.5, 'sine')
            if (val >= 90) {
              onUnlocked()
            }
          }}
          className="w-full cursor-pointer accent-primary"
        />
        <div className="flex items-center justify-between text-[11px]">
          <span style={{ color: unlocked ? palette.accent : palette.textMuted }}>
            {unlocked ? '✓ 同步校准完成，随时进入零号机工作台' : '等待驾驶员手控校准…'}
          </span>
        </div>
      </div>
    )
  }

  if (kind === 'rhine-clearance') {
    return (
      <div
        className="w-full space-y-2.5 rounded-lg border p-4"
        style={{ borderColor: palette.border, backgroundColor: palette.surface }}
      >
        <div className="text-xs font-medium" style={{ color: palette.textMuted }}>
          点击核验全部 4 项莱茵科研模块（{checkedKeys.length}/4）
        </div>
        <div className="grid grid-cols-4 gap-2">
          {RHINE_MODULES.map((mod, idx) => {
            const done = checkedKeys.includes(mod)
            return (
              <button
                key={mod}
                type="button"
                onClick={() => toggleItem(mod, RHINE_MODULES.length, 480 + idx * 90)}
                className="flex flex-col items-center gap-1 rounded border px-2 py-2.5 font-mono text-xs font-semibold transition-all"
                style={{
                  borderColor: done ? palette.accent : palette.border,
                  backgroundColor: done ? palette.accentSurface : palette.canvas,
                  color: done ? palette.accent : palette.text
                }}
              >
                <span>{mod}</span>
                <span className="text-[10px] opacity-80">{done ? 'OK' : '待检'}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  if (kind === 'asuka-beast') {
    return (
      <div
        className="w-full space-y-2.5 rounded-xl border p-4"
        style={{ borderColor: palette.accent, backgroundColor: palette.surface }}
      >
        <div className="font-mono text-xs font-semibold" style={{ color: palette.messageAction }}>
          UNIT-02 // 点击解除 3 项作战约束解锁第二适格者（{checkedKeys.length}/3）
        </div>
        <div className="grid grid-cols-3 gap-2">
          {MAGI_CORES.map((core, idx) => {
            const approved = checkedKeys.includes(core)
            return (
              <button
                key={core}
                type="button"
                onClick={() => toggleItem(core, MAGI_CORES.length, 320 + idx * 120)}
                className="flex flex-col items-center gap-1 rounded-lg border px-2 py-3 font-mono text-xs font-bold transition-all"
                style={{
                  borderColor: approved ? palette.accent : palette.border,
                  backgroundColor: approved ? palette.accentSurface : palette.canvas,
                  color: approved ? palette.accent : palette.text
                }}
              >
                <span>{core}</span>
                <span className="text-[10px]">{approved ? 'UNLOCKED' : 'RELEASE'}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  if (kind === 'cyber-breach') {
    return (
      <div
        className="w-full space-y-2.5 border p-4"
        style={{ borderColor: palette.accent, backgroundColor: palette.surface }}
      >
        <div className="font-mono text-xs" style={{ color: palette.accent }}>
          BREACH PROTOCOL // 点击全部 3 组目标代码穿透冰墙（{checkedKeys.length}/3）
        </div>
        <div className="grid grid-cols-3 gap-2">
          {CYBER_CODES.map((code, idx) => {
            const cracked = checkedKeys.includes(code)
            return (
              <button
                key={code}
                type="button"
                onClick={() => toggleItem(code, CYBER_CODES.length, 360 + idx * 140)}
                className="flex items-center justify-center gap-1.5 border px-3 py-3 font-mono text-sm font-bold transition-all"
                style={{
                  borderColor: cracked ? palette.messageAction : palette.accent,
                  backgroundColor: cracked ? palette.accentSurface : palette.canvas,
                  color: cracked ? palette.messageAction : palette.accent
                }}
              >
                {cracked ? <CheckCircle2 className="size-3.5" /> : null}
                <span>0x{code}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  if (kind === 'miku-synth') {
    return (
      <div
        className="w-full space-y-2.5 rounded-xl border p-4"
        style={{ borderColor: palette.accent, backgroundColor: palette.surface }}
      >
        <div className="text-xs font-medium" style={{ color: palette.accent }}>
          点击弹奏 4 颗初音电子琴键点亮全息舞台（{checkedKeys.length}/4）
        </div>
        <div className="grid grid-cols-4 gap-2">
          {MIKU_KEYS.map((key) => {
            const lit = checkedKeys.includes(key.label)
            return (
              <button
                key={key.label}
                type="button"
                onClick={() => toggleItem(key.label, MIKU_KEYS.length, key.hz)}
                className="rounded-xl border px-2 py-3 font-mono text-xs font-semibold transition-all"
                style={{
                  borderColor: lit ? palette.messageAction : palette.accent,
                  backgroundColor: lit ? palette.accentSurface : palette.canvas,
                  color: lit ? palette.messageAction : palette.accent
                }}
              >
                {key.label}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div
      className="w-full space-y-2.5 rounded-lg border p-4"
      style={{ borderColor: palette.messageAction, backgroundColor: palette.surface }}
    >
      <div className="text-xs font-medium" style={{ color: palette.messageAction }}>
        依次点亮 3 枚雷之巴纹印记 · 汇聚一心净土雷光（{checkedKeys.length}/3）
      </div>
      <div className="grid grid-cols-3 gap-2">
        {RAIDEN_TOMOE.map((item) => {
          const lit = checkedKeys.includes(item.label)
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => toggleItem(item.label, RAIDEN_TOMOE.length, item.hz)}
              className="rounded-lg border px-2 py-3 text-xs font-semibold transition-all"
              style={{
                borderColor: lit ? palette.messageAction : palette.border,
                backgroundColor: lit ? palette.accentSurface : palette.canvas,
                color: lit ? palette.messageAction : palette.text
              }}
            >
              {lit ? '⚡ ' : ''}
              {item.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
