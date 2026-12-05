const EMPTY_POINTS = new Float32Array(0)
const MAX_CONTOUR_POINTS = 4500
let motionPreference: MediaQueryList | undefined

function reducedMotion(): boolean {
  if (!motionPreference && typeof window !== 'undefined' && window.matchMedia) {
    motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
  }
  return motionPreference?.matches ?? false
}

function normalizedProgress(progress: number): number {
  return Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
}

export function extractImageContourPoints(
  image: HTMLImageElement,
  sampleWidth = 256
): Float32Array {
  try {
    if (
      typeof document === 'undefined' ||
      !image?.naturalWidth ||
      !image.naturalHeight ||
      !Number.isFinite(sampleWidth) ||
      sampleWidth < 3
    ) {
      return EMPTY_POINTS
    }
    const scale = Math.min(
      1,
      Math.min(512, sampleWidth) / image.naturalWidth,
      512 / image.naturalHeight
    )
    const width = Math.floor(image.naturalWidth * scale)
    const height = Math.floor(image.naturalHeight * scale)
    if (width < 3 || height < 3) {
      return EMPTY_POINTS
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) {
      return EMPTY_POINTS
    }
    ctx.drawImage(image, 0, 0, width, height)
    const pixels = ctx.getImageData(0, 0, width, height).data
    const luminance = new Float32Array(width * height)
    const strengths = new Float32Array(width * height)
    for (let i = 0; i < luminance.length; i++) {
      const offset = i * 4
      luminance[i] =
        (pixels[offset] * 0.2126 + pixels[offset + 1] * 0.7152 + pixels[offset + 2] * 0.0722) *
        (pixels[offset + 3] / 255)
    }
    let count = 0
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x
        const gx =
          luminance[i - width + 1] +
          2 * luminance[i + 1] +
          luminance[i + width + 1] -
          luminance[i - width - 1] -
          2 * luminance[i - 1] -
          luminance[i + width - 1]
        const gy =
          luminance[i + width - 1] +
          2 * luminance[i + width] +
          luminance[i + width + 1] -
          luminance[i - width - 1] -
          2 * luminance[i - width] -
          luminance[i - width + 1]
        const strength = Math.hypot(gx, gy) / 1443
        if (strength >= 0.12) {
          strengths[i] = Math.min(1, strength)
          count++
        }
      }
    }
    const length = Math.min(count, MAX_CONTOUR_POINTS)
    const points = new Float32Array(length * 3)
    let edge = 0
    let selected = 0
    for (let i = 0; i < strengths.length && selected < length; i++) {
      if (strengths[i] === 0) {
        continue
      }
      if (edge >= Math.floor((selected * count) / length)) {
        points[selected * 3] = (i % width) / (width - 1)
        points[selected * 3 + 1] = Math.floor(i / width) / (height - 1)
        points[selected * 3 + 2] = strengths[i]
        selected++
      }
      edge++
    }
    return points
  } catch {
    return EMPTY_POINTS
  }
}

export function renderNeonContourFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  points: Float32Array,
  progress: number,
  primaryColor: string,
  secondaryColor: string
): void {
  if (!(width > 0 && height > 0)) {
    return
  }
  const reveal = reducedMotion() ? 1 : normalizedProgress(progress)
  ctx.save()
  ctx.clearRect(0, 0, width, height)
  if (reveal === 0) {
    ctx.restore()
    return
  }
  for (let band = 0; band < 2; band++) {
    const color = band === 0 ? primaryColor : secondaryColor
    ctx.fillStyle = color
    ctx.shadowColor = color
    ctx.shadowBlur = 5
    ctx.globalAlpha = 0.85
    ctx.beginPath()
    for (let i = 0; i + 2 < points.length && i < MAX_CONTOUR_POINTS * 3; i += 3) {
      const x = points[i]
      const y = points[i + 1]
      const strength = points[i + 2]
      if (y > reveal || (x < 0.5 ? 0 : 1) !== band) {
        continue
      }
      const size = 0.6 + strength * 1.4
      ctx.rect(x * width, y * height, size, size)
    }
    ctx.fill()
  }
  ctx.shadowBlur = 3
  ctx.lineWidth = 0.7
  ctx.globalAlpha = 0.35 * reveal
  for (let ring = 0; ring < 2; ring++) {
    ctx.strokeStyle = ring === 0 ? primaryColor : secondaryColor
    ctx.shadowColor = ctx.strokeStyle
    ctx.beginPath()
    ctx.ellipse(
      width * 0.5,
      height * 0.52,
      width * 0.42,
      height * 0.16,
      (ring === 0 ? -0.22 : 0.22) + Math.sin(reveal * Math.PI * 2) * 0.035,
      0,
      Math.PI * 2
    )
    ctx.stroke()
  }
  ctx.shadowBlur = 0
  ctx.globalAlpha = 0.09 * reveal
  ctx.strokeStyle = secondaryColor
  ctx.beginPath()
  for (let line = 0; line < 20; line++) {
    const y = (line / 20) * height
    ctx.moveTo(0, y)
    ctx.bezierCurveTo(width * 0.3, y - 5, width * 0.7, y + 5, width, y)
  }
  ctx.stroke()
  ctx.restore()
}

// The caller maps elapsed / 800 ms to progress.
export function renderEnergyCurtainTransition(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  accentColor: string
): void {
  if (!(width > 0 && height > 0)) {
    return
  }
  const phase = normalizedProgress(progress)
  ctx.save()
  ctx.clearRect(0, 0, width, height)
  if (phase === 0 || phase === 1 || reducedMotion()) {
    ctx.restore()
    return
  }
  const envelope = Math.sin(phase * Math.PI)
  ctx.fillStyle = accentColor
  ctx.shadowColor = accentColor
  ctx.shadowBlur = 6
  for (let column = 0; column < 32; column++) {
    const offset = Math.sin(column * 2.399) * 0.08
    const front = Math.max(0, Math.min(1, phase * 1.4 + offset))
    ctx.globalAlpha = envelope * (0.12 + (column % 3) * 0.04)
    ctx.fillRect((column / 32) * width, 0, width / 32 + 1, front * height)
    ctx.globalAlpha = envelope * 0.7
    ctx.fillRect((column / 32) * width, 0, 0.8, front * height)
  }
  ctx.shadowBlur = 0
  ctx.globalAlpha = envelope * 0.65
  ctx.beginPath()
  for (let particle = 0; particle < 64; particle++) {
    const seed = (particle * 0.61803398875) % 1
    const x = seed * width + Math.sin(particle + phase * 5) * 8 * phase
    const y = ((particle * 0.38196601125 + phase * 0.8) % 1) * height
    ctx.rect(x, y, 1.2, 1.2 + phase * 2)
  }
  ctx.fill()
  ctx.restore()
}

export function createAuroraRainController(
  canvas: HTMLCanvasElement,
  color: string
): { start: () => void; pause: () => void; destroy: () => void } {
  const ctx = canvas.getContext('2d')
  const ownerDocument = canvas.ownerDocument
  const view = ownerDocument.defaultView
  const preference = view?.matchMedia?.('(prefers-reduced-motion: reduce)')
  const drops = new Float32Array(48 * 3)
  for (let i = 0; i < drops.length; i += 3) {
    drops[i] = ((i + 1) * 0.61803398875) % 1
    drops[i + 1] = ((i + 1) * 0.38196601125) % 1
    drops[i + 2] = 0.03 + (i % 7) * 0.008
  }
  let requested = false
  let destroyed = false
  let frame: number | null = null
  let lastTime = 0
  function cancel(): void {
    if (frame !== null) {
      view?.cancelAnimationFrame(frame)
      frame = null
    }
    lastTime = 0
  }
  function draw(delta: number): void {
    if (!ctx) {
      return
    }
    const width = canvas.width
    const height = canvas.height
    ctx.save()
    ctx.clearRect(0, 0, width, height)
    ctx.fillStyle = color
    ctx.shadowColor = color
    ctx.shadowBlur = 3
    ctx.globalAlpha = 0.18
    ctx.beginPath()
    for (let i = 0; i < drops.length; i += 3) {
      drops[i + 1] = (drops[i + 1] + delta * drops[i + 2]) % 1
      ctx.rect(drops[i] * width, drops[i + 1] * height, 0.8, 8 + drops[i + 2] * 180)
    }
    ctx.fill()
    ctx.restore()
  }
  function tick(time: number): void {
    frame = null
    if (!requested || destroyed || ownerDocument.hidden || preference?.matches) {
      return
    }
    draw(lastTime === 0 ? 0 : Math.min(0.05, (time - lastTime) / 1000))
    lastTime = time
    frame = view?.requestAnimationFrame(tick) ?? null
  }
  function sync(): void {
    cancel()
    if (!requested || destroyed || !ctx || !view || ownerDocument.hidden) {
      return
    }
    if (preference?.matches) {
      draw(0)
    } else {
      frame = view.requestAnimationFrame(tick)
    }
  }
  function start(): void {
    if (!destroyed && !requested) {
      requested = true
      sync()
    }
  }
  function pause(): void {
    requested = false
    cancel()
  }
  function destroy(): void {
    pause()
    destroyed = true
    ownerDocument.removeEventListener('visibilitychange', sync)
    preference?.removeEventListener('change', sync)
    ctx?.clearRect(0, 0, canvas.width, canvas.height)
  }
  ownerDocument.addEventListener('visibilitychange', sync)
  preference?.addEventListener('change', sync)
  return { start, pause, destroy }
}
