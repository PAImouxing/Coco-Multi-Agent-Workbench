export const OPTICAL_TARGET_RATIO = 0.78
export const OPTICAL_SCALE_MIN = 0.78
export const OPTICAL_SCALE_MAX = 1.12

const OPTICAL_OFFSET_LIMIT = 0.12
const OPTICAL_ENVELOPE_CAP = 0.94
const STATIC_ICON_CANVAS_SIZE = 64
const STATIC_ICON_CACHE_MAX = 256

export interface RadialOpticalFit {
  scale: number
  offsetX: number
  offsetY: number
  maxSpan: number
  effectiveDiameter: number
}

export interface AlphaOpticalMetrics {
  minX: number
  minY: number
  maxX: number
  maxY: number
  bboxWidth: number
  bboxHeight: number
  inkPixels: number
  maxSpanRatio: number
  effectiveDiameterRatio: number
  opticalScale: number
  empty: boolean
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function measureRadialOpticalFit(
  reaches: readonly number[],
  center: readonly [number, number]
): RadialOpticalFit {
  const n = reaches.length
  if (n === 0) {
    return { scale: 1, offsetX: 0, offsetY: 0, maxSpan: 0, effectiveDiameter: 0 }
  }

  const [cx, cy] = center
  const stepRad = (Math.PI * 2) / n
  const sinStep = Math.sin(stepRad)

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let areaSum = 0

  for (let i = 0; i < n; i++) {
    const rawR = reaches[i]
    const r = Number.isFinite(rawR) && rawR > 0 ? rawR : 0
    const nextRawR = reaches[(i + 1) % n]
    const rNext = Number.isFinite(nextRawR) && nextRawR > 0 ? nextRawR : 0

    const angle = i * stepRad
    const x = cx + Math.cos(angle) * r
    const y = cy + Math.sin(angle) * r

    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y

    areaSum += r * rNext * sinStep
  }

  const maxSpan = Math.max(maxX - minX, maxY - minY)
  const area = Math.max(0, 0.5 * areaSum)
  const effectiveDiameter = 2 * Math.sqrt(area / Math.PI)
  const opticalSize = 0.65 * maxSpan + 0.35 * effectiveDiameter

  const rawScale = OPTICAL_TARGET_RATIO / Math.max(0.2, opticalSize)
  const envelopeCap = OPTICAL_ENVELOPE_CAP / Math.max(0.2, maxSpan)
  const scale = clamp(Math.min(rawScale, envelopeCap), OPTICAL_SCALE_MIN, OPTICAL_SCALE_MAX)

  const offsetX = clamp(0.5 - (minX + maxX) / 2, -OPTICAL_OFFSET_LIMIT, OPTICAL_OFFSET_LIMIT)
  const offsetY = clamp(0.5 - (minY + maxY) / 2, -OPTICAL_OFFSET_LIMIT, OPTICAL_OFFSET_LIMIT)

  return {
    scale,
    offsetX,
    offsetY,
    maxSpan,
    effectiveDiameter
  }
}

export function measureAlphaOpticalMetrics(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  alphaThreshold = 16
): AlphaOpticalMetrics {
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) {
    return {
      minX: 0,
      minY: 0,
      maxX: 0,
      maxY: 0,
      bboxWidth: 0,
      bboxHeight: 0,
      inkPixels: 0,
      maxSpanRatio: 0,
      effectiveDiameterRatio: 0,
      opticalScale: 1,
      empty: true
    }
  }

  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  let inkPixels = 0

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width
    for (let x = 0; x < width; x++) {
      const alpha = rgba[(rowOffset + x) * 4 + 3]
      if (alpha >= alphaThreshold) {
        inkPixels += 1
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  if (inkPixels === 0 || maxX < minX || maxY < minY) {
    return {
      minX: 0,
      minY: 0,
      maxX: 0,
      maxY: 0,
      bboxWidth: 0,
      bboxHeight: 0,
      inkPixels: 0,
      maxSpanRatio: 0,
      effectiveDiameterRatio: 0,
      opticalScale: 1,
      empty: true
    }
  }

  const bboxWidth = maxX - minX + 1
  const bboxHeight = maxY - minY + 1
  const bboxMax = Math.max(bboxWidth, bboxHeight)
  const maxSpanRatio = bboxMax / Math.max(width, height)

  // Normalized inside the tightly cropped square (transparent padding removed).
  const inkFillRatio = inkPixels / (bboxMax * bboxMax)
  const effectiveDiameterRatio = 2 * Math.sqrt(inkFillRatio / Math.PI)
  const normalizedOpticalSize = 0.65 + 0.35 * effectiveDiameterRatio

  const minDrawRatio = OPTICAL_TARGET_RATIO * OPTICAL_SCALE_MIN
  const maxDrawRatio = Math.min(OPTICAL_ENVELOPE_CAP, OPTICAL_TARGET_RATIO * OPTICAL_SCALE_MAX)
  const opticalScale = clamp(
    OPTICAL_TARGET_RATIO / Math.max(0.2, normalizedOpticalSize),
    minDrawRatio,
    maxDrawRatio
  )

  return {
    minX,
    minY,
    maxX,
    maxY,
    bboxWidth,
    bboxHeight,
    inkPixels,
    maxSpanRatio,
    effectiveDiameterRatio,
    opticalScale,
    empty: false
  }
}

const normalizedIconCache = new Map<string, string>()
const pendingNormalizations = new Map<string, Promise<string>>()

function setCachedNormalizedIconUrl(src: string, normalized: string): void {
  if (normalizedIconCache.has(src)) {
    normalizedIconCache.delete(src)
  } else if (normalizedIconCache.size >= STATIC_ICON_CACHE_MAX) {
    const oldestKey = normalizedIconCache.keys().next().value
    if (oldestKey !== undefined) {
      normalizedIconCache.delete(oldestKey)
    }
  }
  normalizedIconCache.set(src, normalized)
}

export function getCachedNormalizedIconUrl(src: string): string | undefined {
  const cached = normalizedIconCache.get(src)
  if (cached === undefined) return undefined
  normalizedIconCache.delete(src)
  normalizedIconCache.set(src, cached)
  return cached
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    try {
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => resolve(img)
      img.onerror = () => resolve(null)
      img.src = src
    } catch {
      resolve(null)
    }
  })
}

export function normalizeStaticIconUrl(src: string): Promise<string> {
  if (!src) return Promise.resolve(src)

  const cached = getCachedNormalizedIconUrl(src)
  if (cached !== undefined) return Promise.resolve(cached)

  const existing = pendingNormalizations.get(src)
  if (existing) return existing

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(src)
  }

  const task = (async () => {
    try {
      const img = await loadImage(src)
      if (!img) return src

      const naturalW = img.naturalWidth || img.width
      const naturalH = img.naturalHeight || img.height
      if (naturalW <= 0 || naturalH <= 0) return src

      const srcCanvas = document.createElement('canvas')
      srcCanvas.width = STATIC_ICON_CANVAS_SIZE
      srcCanvas.height = STATIC_ICON_CANVAS_SIZE
      const srcCtx = srcCanvas.getContext('2d')
      if (!srcCtx) return src

      srcCtx.imageSmoothingEnabled = true
      srcCtx.imageSmoothingQuality = 'high'

      const fitScale = STATIC_ICON_CANVAS_SIZE / Math.max(naturalW, naturalH)
      const fitW = naturalW * fitScale
      const fitH = naturalH * fitScale
      const fitX = (STATIC_ICON_CANVAS_SIZE - fitW) / 2
      const fitY = (STATIC_ICON_CANVAS_SIZE - fitH) / 2
      srcCtx.drawImage(img, fitX, fitY, fitW, fitH)

      const imageData = srcCtx.getImageData(0, 0, STATIC_ICON_CANVAS_SIZE, STATIC_ICON_CANVAS_SIZE)
      const metrics = measureAlphaOpticalMetrics(
        imageData.data,
        STATIC_ICON_CANVAS_SIZE,
        STATIC_ICON_CANVAS_SIZE
      )
      if (metrics.empty) {
        setCachedNormalizedIconUrl(src, src)
        return src
      }

      const outCanvas = document.createElement('canvas')
      outCanvas.width = STATIC_ICON_CANVAS_SIZE
      outCanvas.height = STATIC_ICON_CANVAS_SIZE
      const outCtx = outCanvas.getContext('2d')
      if (!outCtx) return src

      outCtx.imageSmoothingEnabled = true
      outCtx.imageSmoothingQuality = 'high'

      const targetSpan = STATIC_ICON_CANVAS_SIZE * metrics.opticalScale
      const drawScale = targetSpan / Math.max(metrics.bboxWidth, metrics.bboxHeight)
      const drawW = metrics.bboxWidth * drawScale
      const drawH = metrics.bboxHeight * drawScale
      const dx = (STATIC_ICON_CANVAS_SIZE - drawW) / 2
      const dy = (STATIC_ICON_CANVAS_SIZE - drawH) / 2

      outCtx.drawImage(
        srcCanvas,
        metrics.minX,
        metrics.minY,
        metrics.bboxWidth,
        metrics.bboxHeight,
        dx,
        dy,
        drawW,
        drawH
      )

      const dataUrl = outCanvas.toDataURL('image/png')
      if (!dataUrl || !dataUrl.startsWith('data:image/')) {
        return src
      }

      setCachedNormalizedIconUrl(src, dataUrl)
      return dataUrl
    } catch {
      return src
    } finally {
      pendingNormalizations.delete(src)
    }
  })()

  pendingNormalizations.set(src, task)
  return task
}
