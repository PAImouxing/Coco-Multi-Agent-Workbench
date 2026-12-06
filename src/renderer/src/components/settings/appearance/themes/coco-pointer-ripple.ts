export type RipplePalette = Readonly<{
  primary: string
  secondary: string
}>

type RippleRing = {
  x: number
  y: number
  startMs: number
  durationMs: number
  startRadius: number
  endRadius: number
  lineWidth: number
  maxAlpha: number
  color: string
  withGlow: boolean
}

const MAX_RIPPLES = 44

export type PointerRippleEngine = Readonly<{
  resize: () => void
  emitClick: (x: number, y: number, palette: RipplePalette) => void
  emitMove: (x: number, y: number, palette: RipplePalette) => void
  destroy: () => void
}>

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3
}

export function createPointerRippleEngine(canvas: HTMLCanvasElement): PointerRippleEngine {
  const ctx = canvas.getContext('2d')
  const rings: RippleRing[] = []
  let rafId = 0
  let width = 0
  let height = 0
  let dpr = 1

  const resize = (): void => {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    width = window.innerWidth
    height = window.innerHeight
    canvas.width = Math.max(1, Math.round(width * dpr))
    canvas.height = Math.max(1, Math.round(height * dpr))
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
  }

  const pushRing = (ring: RippleRing): void => {
    if (rings.length >= MAX_RIPPLES) {
      rings.splice(0, rings.length - MAX_RIPPLES + 1)
    }
    rings.push(ring)
    if (rafId === 0) {
      rafId = window.requestAnimationFrame(renderFrame)
    }
  }

  const renderFrame = (now: number): void => {
    rafId = 0
    if (!ctx) {
      rings.length = 0
      return
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)

    let writeIdx = 0
    for (let i = 0; i < rings.length; i += 1) {
      const ring = rings[i]
      const elapsed = now - ring.startMs
      if (elapsed < 0) {
        rings[writeIdx] = ring
        writeIdx += 1
        continue
      }
      const progress = elapsed / ring.durationMs
      if (progress >= 1) {
        continue
      }

      const eased = easeOutCubic(progress)
      const radius = ring.startRadius + (ring.endRadius - ring.startRadius) * eased
      const alpha = ring.maxAlpha * (1 - progress) * (1 - progress * 0.25)

      if (ring.withGlow && progress < 0.55) {
        const glowAlpha = alpha * 0.45 * (1 - progress / 0.55)
        const glowRadius = Math.max(8, radius * 0.65)
        const gradient = ctx.createRadialGradient(ring.x, ring.y, 0, ring.x, ring.y, glowRadius)
        gradient.addColorStop(0, ring.color)
        gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')
        ctx.save()
        ctx.globalAlpha = glowAlpha
        ctx.fillStyle = gradient
        ctx.beginPath()
        ctx.arc(ring.x, ring.y, glowRadius, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }

      ctx.save()
      ctx.globalAlpha = alpha
      ctx.strokeStyle = ring.color
      ctx.lineWidth = Math.max(0.75, ring.lineWidth * (1 - progress * 0.45))
      ctx.beginPath()
      ctx.arc(ring.x, ring.y, radius, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()

      rings[writeIdx] = ring
      writeIdx += 1
    }

    rings.length = writeIdx
    if (rings.length > 0) {
      rafId = window.requestAnimationFrame(renderFrame)
    }
  }

  resize()

  return {
    resize,
    emitClick(x, y, palette) {
      const now = performance.now()
      pushRing({
        x,
        y,
        startMs: now,
        durationMs: 680,
        startRadius: 6,
        endRadius: 66,
        lineWidth: 2.4,
        maxAlpha: 0.82,
        color: palette.primary,
        withGlow: true
      })
      pushRing({
        x,
        y,
        startMs: now + 90,
        durationMs: 560,
        startRadius: 4,
        endRadius: 44,
        lineWidth: 1.65,
        maxAlpha: 0.64,
        color: palette.secondary,
        withGlow: false
      })
    },
    emitMove(x, y, palette) {
      const now = performance.now()
      pushRing({
        x,
        y,
        startMs: now,
        durationMs: 520,
        startRadius: 3,
        endRadius: 25,
        lineWidth: 1.4,
        maxAlpha: 0.48,
        color: palette.primary,
        withGlow: false
      })
    },
    destroy() {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId)
        rafId = 0
      }
      rings.length = 0
    }
  }
}
