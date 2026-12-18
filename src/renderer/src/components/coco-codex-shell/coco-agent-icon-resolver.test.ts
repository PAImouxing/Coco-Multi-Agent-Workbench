import { describe, expect, it } from 'vitest'
import { botKey } from './agent-bot-mark/bots/artwork'
import { BotActor } from './agent-bot-mark/bots/bot-actor'
import { BotPace } from './agent-bot-mark/bots/bot-pace'
import { botSpecs } from './agent-bot-mark/bots/bot-spec'
import { botPhaseState } from './agent-bot-mark/bots/bot-state'
import {
  OPTICAL_SCALE_MAX,
  OPTICAL_SCALE_MIN,
  OPTICAL_TARGET_RATIO,
  measureAlphaOpticalMetrics,
  measureRadialOpticalFit,
  normalizeStaticIconUrl
} from './agent-bot-mark/bots/optical-metrics'
import { COCO_AI_AVATAR_CATALOG } from './CocoBotAvatar'
import {
  MONO_AGENT_ICON_KEYS,
  resolveAgentIconKey,
  resolveAgentIconKeyByText
} from './coco-agent-icon-resolver'

describe('resolveAgentIconKey', () => {
  it('内置代理直接返回其声明的 iconKind', () => {
    expect(
      resolveAgentIconKey({
        id: 'claude',
        iconKind: 'claude',
        name: 'Claude Code',
        commandOrUrl: 'claude'
      })
    ).toBe('claude')

    expect(
      resolveAgentIconKey({
        id: 'gemini-web',
        iconKind: 'gemini',
        name: 'Gemini 网页端',
        commandOrUrl: 'https://gemini.google.com/app'
      })
    ).toBe('gemini')
  })

  it('自定义代理优先按网页域名与 CLI 命令自动识别主流模型图标', () => {
    expect(
      resolveAgentIconKey({
        id: 'custom-1',
        iconKind: 'custom',
        name: '我的主力模型',
        commandOrUrl: 'https://chat.deepseek.com/'
      })
    ).toBe('deepseek')

    expect(
      resolveAgentIconKey({
        id: 'custom-2',
        iconKind: 'custom',
        name: 'Doubao Web',
        commandOrUrl: 'https://www.doubao.com/chat/'
      })
    ).toBe('doubao')

    expect(
      resolveAgentIconKey({
        id: 'custom-3',
        iconKind: 'custom',
        name: '本地终端',
        commandOrUrl: 'C:\\Tools\\kimi.exe --chat'
      })
    ).toBe('kimi')

    expect(
      resolveAgentIconKey({
        id: 'custom-4',
        iconKind: 'custom',
        name: 'OpenCode CLI',
        commandOrUrl: 'opencode'
      })
    ).toBe('opencode')

    expect(
      resolveAgentIconKey({
        id: 'custom-5',
        iconKind: 'custom',
        name: '本地 Ollama',
        commandOrUrl: 'ollama run deepseek-r1'
      })
    ).toBe('ollama')
  })

  it('自定义代理按中英文名称别名识别图标', () => {
    expect(
      resolveAgentIconKey({
        id: 'custom-6',
        iconKind: 'custom',
        name: '智谱清言网页端',
        commandOrUrl: 'https://example.local/chat'
      })
    ).toBe('zhipu')

    expect(
      resolveAgentIconKey({
        id: 'custom-7',
        iconKind: 'custom',
        name: '腾讯元宝',
        commandOrUrl: 'https://example.local/yuan'
      })
    ).toBe('yuanbao')

    expect(
      resolveAgentIconKey({
        id: 'custom-8',
        iconKind: 'custom',
        name: '通义千问 CLI',
        commandOrUrl: 'my-cli'
      })
    ).toBe('qwen-code')
  })

  it('短英文词采用词边界匹配，避免误伤普通单词，未命中时回退原 ID', () => {
    expect(
      resolveAgentIconKey({
        id: 'custom-safe-1',
        iconKind: 'custom',
        name: 'Example Helper',
        commandOrUrl: 'https://example.com/august/poem/lantern'
      })
    ).toBe('custom-safe-1')
  })

  it('单色图标集合标记暗色模式需反色的图标', () => {
    expect(MONO_AGENT_ICON_KEYS.has('ollama')).toBe(true)
    expect(MONO_AGENT_ICON_KEYS.has('windsurf')).toBe(true)
    expect(MONO_AGENT_ICON_KEYS.has('manus')).toBe(true)
    expect(MONO_AGENT_ICON_KEYS.has('deepseek')).toBe(false)
  })

  it('resolveAgentIconKeyByText 支持多 Bot 板块仅传裸 agentId/名称时的自动识别', () => {
    expect(resolveAgentIconKeyByText('deepseek-r1')).toBe('deepseek')
    expect(resolveAgentIconKeyByText('custom-999', '豆包助手')).toBe('doubao')
    expect(resolveAgentIconKeyByText('custom-999', 'Perplexity 研究员')).toBe('perplexity')
    expect(resolveAgentIconKeyByText('custom-999', '普通自建代理')).toBe('custom-999')
  })
})

describe('BotPace 60 FPS 节拍', () => {
  it('三档节拍均对齐 60 FPS 防止低帧率卡顿', () => {
    expect(BotPace.lively).toBeCloseTo(1 / 60, 6)
    expect(BotPace.following).toBeCloseTo(1 / 60, 6)
    expect(BotPace.calm).toBeCloseTo(1 / 60, 6)
  })

  it('主页驻留 idle 图标按 60 FPS 推进而非 6 FPS', () => {
    const actor = new BotActor(botPhaseState('idle'), 0, { staysBot: true })
    actor.step(1, [0, 0], 'procedural')
    const step = actor.step(1.1, [0, 0], 'procedural')
    expect(step.stepped).toBe(true)
    const interval = step.due - 1.1
    expect(interval).toBeGreaterThan(0)
    expect(interval).toBeLessThanOrEqual(1 / 60 + BotPace.slack)
  })

  it('AI 图标选择器目录仅包含去重后的真动态 Bot 图标（无静态图、无重复）', () => {
    const specs = botSpecs(true)
    const keys = COCO_AI_AVATAR_CATALOG.map((item) => botKey(item.id))
    expect(new Set(keys).size).toBe(COCO_AI_AVATAR_CATALOG.length)
    for (const key of keys) {
      expect(specs[key], `missing animated bot spec for ${key}`).toBeDefined()
    }
  })

  it('botSpecs(true).gemini 具备合法的原生动态 BotSpec 定义', () => {
    const geminiSpec = botSpecs(true).gemini
    expect(geminiSpec).toBeDefined()
    expect(geminiSpec.shape).toEqual({ kind: 'outline', keep: 1, smooth: 6 })
    expect(geminiSpec.radius).toBe(0.38)
    expect(geminiSpec.spin).toBe(5)
    expect(geminiSpec.face).toEqual([0, 0])
    expect(geminiSpec.eye).toEqual({ height: 0.56, width: 0.24, round: 1, spread: 0.3 })
    expect(geminiSpec.eyeColor).toBe('#ffffff')
  })

  it('measureRadialOpticalFit 按真实轮廓自动缩放、钳位与居中对齐', () => {
    const fullCircle = Array<number>(360).fill(0.48)
    const fullFit = measureRadialOpticalFit(fullCircle, [0.5, 0.5])
    expect(fullFit.maxSpan).toBeCloseTo(0.96, 2)
    expect(fullFit.scale).toBeLessThan(1)
    expect(fullFit.scale).toBeGreaterThanOrEqual(OPTICAL_SCALE_MIN)
    expect(fullFit.offsetX).toBeCloseTo(0, 4)
    expect(fullFit.offsetY).toBeCloseTo(0, 4)

    const tinyCircle = Array<number>(360).fill(0.22)
    const tinyFit = measureRadialOpticalFit(tinyCircle, [0.5, 0.5])
    expect(tinyFit.scale).toBe(OPTICAL_SCALE_MAX)
    expect(tinyFit.scale).toBeLessThanOrEqual(1.12)

    const starLike = Array.from({ length: 360 }, (_, deg) => {
      const wave = Math.abs(Math.cos((deg * 2 * Math.PI) / 180))
      return 0.2 + 0.18 * wave
    })
    const starFit = measureRadialOpticalFit(starLike, [0.5, 0.5])
    expect(starFit.scale).toBeGreaterThanOrEqual(OPTICAL_SCALE_MIN)
    expect(starFit.scale).toBeLessThanOrEqual(OPTICAL_SCALE_MAX)

    const offCenter = measureRadialOpticalFit(Array<number>(360).fill(0.3), [0.56, 0.44])
    expect(offCenter.offsetX).toBeCloseTo(-0.06, 2)
    expect(offCenter.offsetY).toBeCloseTo(0.06, 2)

    const extremeOffCenter = measureRadialOpticalFit(Array<number>(360).fill(0.25), [0.75, 0.2])
    expect(extremeOffCenter.offsetX).toBe(-0.12)
    expect(extremeOffCenter.offsetY).toBe(0.12)
  })

  it('measureAlphaOpticalMetrics 识别透明边并对实心方块实施光学面积补偿', async () => {
    const size = 64
    const emptyBuf = new Uint8ClampedArray(size * size * 4)
    const emptyMetrics = measureAlphaOpticalMetrics(emptyBuf, size, size)
    expect(emptyMetrics.empty).toBe(true)
    expect(emptyMetrics.inkPixels).toBe(0)

    const fillRect = (buf: Uint8ClampedArray, x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          buf[(y * size + x) * 4 + 3] = 255
        }
      }
    }

    // Small icon with wide transparent padding (16x16 centered in 64x64)
    const paddedBuf = new Uint8ClampedArray(size * size * 4)
    fillRect(paddedBuf, 24, 24, 39, 39)
    const paddedMetrics = measureAlphaOpticalMetrics(paddedBuf, size, size)
    expect(paddedMetrics.empty).toBe(false)
    expect(paddedMetrics.minX).toBe(24)
    expect(paddedMetrics.minY).toBe(24)
    expect(paddedMetrics.maxX).toBe(39)
    expect(paddedMetrics.maxY).toBe(39)
    expect(paddedMetrics.bboxWidth).toBe(16)
    expect(paddedMetrics.bboxHeight).toBe(16)
    expect(paddedMetrics.maxSpanRatio).toBeCloseTo(0.25, 3)

    // Full-frame solid square vs same-frame circle
    const squareBuf = new Uint8ClampedArray(size * size * 4)
    fillRect(squareBuf, 0, 0, size - 1, size - 1)
    const squareMetrics = measureAlphaOpticalMetrics(squareBuf, size, size)

    const circleBuf = new Uint8ClampedArray(size * size * 4)
    const center = (size - 1) / 2
    const radius = size / 2
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - center
        const dy = y - center
        if (dx * dx + dy * dy <= radius * radius) {
          circleBuf[(y * size + x) * 4 + 3] = 255
        }
      }
    }
    const circleMetrics = measureAlphaOpticalMetrics(circleBuf, size, size)

    expect(squareMetrics.opticalScale).toBeLessThan(circleMetrics.opticalScale)
    expect(circleMetrics.opticalScale).toBeCloseTo(OPTICAL_TARGET_RATIO, 2)

    // Non-browser environment safely falls back to original URL without throwing
    const rawUrl = 'data:image/png;base64,iVBORw0KGgo='
    await expect(normalizeStaticIconUrl(rawUrl)).resolves.toBe(rawUrl)
  })
})
