#!/usr/bin/env node
// Headless multi-state screenshot stitcher for Coco: merges 2-6 states into 1 compact grid image for single read_file inspection.
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

const DEFAULT_PROTO_PATH = 'D:\\软件\\豆包\\下载\\Coco\\coco-t3-prototype.html'
const DEFAULT_WIDTH = 1440
const DEFAULT_QUALITY = 84

export const VISUAL_PRESETS = {
  core: ['home', 'collab', 'bot-team', 'settings'],
  'bot-team': ['bot-team', 'bot-team-api-only', 'bot-team-nongit', 'bot-team-empty'],
  subpages: ['chat-clean', 'automations', 'customize', 'settings-agents']
}

export function parseVisualGridArgs(argv) {
  let target = DEFAULT_PROTO_PATH
  let preset = 'core'
  const states = []
  const images = []
  let out = ''
  let cols = 2
  let width = DEFAULT_WIDTH
  let quality = DEFAULT_QUALITY
  let waitMs = 200

  for (const arg of argv) {
    if (arg === '--') {
      continue
    }
    if (arg.startsWith('--url=')) {
      target = arg.slice('--url='.length).trim()
    } else if (arg.startsWith('--preset=')) {
      const name = arg.slice('--preset='.length).trim()
      if (!Object.hasOwn(VISUAL_PRESETS, name)) {
        throw new Error(
          `Unknown --preset "${name}". Use: ${Object.keys(VISUAL_PRESETS).join(', ')}.`
        )
      }
      preset = name
    } else if (arg.startsWith('--states=')) {
      for (const item of arg.slice('--states='.length).split(',')) {
        const trimmed = item.trim()
        if (trimmed) {
          states.push(trimmed)
        }
      }
    } else if (arg.startsWith('--images=')) {
      for (const item of arg.slice('--images='.length).split(',')) {
        const trimmed = item.trim()
        if (trimmed) {
          images.push(trimmed)
        }
      }
    } else if (arg.startsWith('--out=')) {
      out = arg.slice('--out='.length).trim()
    } else if (arg.startsWith('--cols=')) {
      const parsed = Number.parseInt(arg.slice('--cols='.length), 10)
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 4) {
        throw new Error(`Invalid --cols "${arg}". Expected integer 1..4.`)
      }
      cols = parsed
    } else if (arg.startsWith('--width=')) {
      const parsed = Number.parseInt(arg.slice('--width='.length), 10)
      if (!Number.isFinite(parsed) || parsed < 640 || parsed > 2560) {
        throw new Error(`Invalid --width "${arg}". Expected integer 640..2560.`)
      }
      width = parsed
    } else if (arg.startsWith('--quality=')) {
      const parsed = Number.parseInt(arg.slice('--quality='.length), 10)
      if (!Number.isFinite(parsed) || parsed < 40 || parsed > 95) {
        throw new Error(`Invalid --quality "${arg}". Expected integer 40..95.`)
      }
      quality = parsed
    } else if (arg.startsWith('--wait-ms=')) {
      const parsed = Number.parseInt(arg.slice('--wait-ms='.length), 10)
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 5000) {
        throw new Error(`Invalid --wait-ms "${arg}". Expected integer 0..5000.`)
      }
      waitMs = parsed
    } else if (arg.startsWith('--')) {
      throw new Error(
        `Unknown option "${arg}". Supported: --url=, --preset=, --states=, --images=, --out=, --cols=, --width=, --quality=, --wait-ms=.`
      )
    }
  }

  const resolvedStates = states.length > 0 ? states : VISUAL_PRESETS[preset]
  return { target, preset, states: resolvedStates, images, out, cols, width, quality, waitMs }
}

export function resolveTargetUrl(target) {
  if (/^https?:\/\//i.test(target) || /^file:\/\//i.test(target)) {
    return target
  }
  return pathToFileURL(path.resolve(target)).href
}

export function buildStateUrl(baseUrl, stateName) {
  const cleanBase = baseUrl.split('#')[0]
  if (!stateName || stateName === 'home') {
    return cleanBase
  }
  const hash = stateName.startsWith('#') ? stateName : `#${stateName}`
  return `${cleanBase}${hash}`
}

export function buildGridDocumentHtml(tiles, cols) {
  const cards = []
  for (let i = 0; i < tiles.length; i += 1) {
    const tile = tiles[i]
    const safeLabel = String(tile.label || `#${i + 1}`)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
    cards.push(
      `<div class="tile"><img src="${tile.dataUrl}" alt="${safeLabel}" /><div class="badge">${i + 1}. ${safeLabel}</div></div>`
    )
  }

  return [
    '<!doctype html><html><head><meta charset="utf-8" /><style>',
    '*{box-sizing:border-box;margin:0;padding:0}',
    'body{background:#18181b;padding:8px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}',
    `.grid{display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:8px}`,
    '.tile{position:relative;background:#fff;border-radius:6px;overflow:hidden;border:1px solid #27272a}',
    '.tile img{width:100%;height:auto;display:block}',
    '.badge{position:absolute;top:6px;left:6px;background:rgba(9,9,11,0.82);color:#fafafa;font-size:12px;font-weight:600;padding:2px 8px;border-radius:4px;letter-spacing:0.2px}',
    '</style></head><body>',
    `<div class="grid">${cards.join('')}</div>`,
    '</body></html>'
  ].join('')
}

function resolveRepoRoot() {
  return path.resolve(import.meta.dirname, '..', '..', '..')
}

async function launchHeadlessBrowser(root) {
  const requireFromRoot = createRequire(path.join(root, 'package.json'))
  const { chromium } = requireFromRoot('playwright')
  // Prefer built-in Edge on clean Windows machines so no extra Playwright browser download is required.
  const launchCandidates = [
    { headless: true, channel: 'msedge' },
    { headless: true, channel: 'chrome' },
    { headless: true }
  ]

  let lastError = null
  for (const options of launchCandidates) {
    try {
      return await chromium.launch(options)
    } catch (error) {
      lastError = error
    }
  }
  throw lastError || new Error('Failed to launch headless Chromium/Edge.')
}

function loadLocalImagesAsTiles(imagePaths) {
  const tiles = []
  for (const imgPath of imagePaths) {
    const abs = path.resolve(imgPath)
    if (!existsSync(abs)) {
      throw new Error(`Image not found: ${abs}`)
    }
    const ext = path.extname(abs).toLowerCase()
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg'
    const base64 = readFileSync(abs).toString('base64')
    tiles.push({ label: path.basename(abs, ext), dataUrl: `data:${mime};base64,${base64}` })
  }
  return tiles
}

async function captureStateTiles(browser, baseUrl, states, waitMs) {
  const tiles = []
  const errors = []

  for (const stateName of states) {
    // Use an isolated page per state so hash-only applyHash() runs cleanly without stale modals or state bleed.
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1
    })
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`[${stateName}] console.error: ${msg.text()}`)
      }
    })
    page.on('pageerror', (err) => {
      errors.push(`[${stateName}] pageerror: ${err.message}`)
    })

    try {
      await page.goto(buildStateUrl(baseUrl, stateName), { waitUntil: 'load' })
      if (waitMs > 0) {
        await page.waitForTimeout(waitMs)
      }
      const shot = await page.screenshot({ type: 'jpeg', quality: 86 })
      tiles.push({
        label: stateName,
        dataUrl: `data:image/jpeg;base64,${shot.toString('base64')}`
      })
    } finally {
      await page.close()
    }
  }

  return { tiles, errors }
}

async function runVisualGrid(argv) {
  const root = resolveRepoRoot()
  const options = parseVisualGridArgs(argv)
  const startedAt = performance.now()
  const defaultOut = path.join(root, '.tmp', `visual-grid-${options.preset}.jpg`)
  const outPath = options.out ? path.resolve(options.out) : defaultOut
  mkdirSync(path.dirname(outPath), { recursive: true })

  const browser = await launchHeadlessBrowser(root)
  try {
    let tiles = []
    let errors = []

    if (options.images.length > 0) {
      tiles = loadLocalImagesAsTiles(options.images)
    } else {
      const targetUrl = resolveTargetUrl(options.target)
      const captured = await captureStateTiles(browser, targetUrl, options.states, options.waitMs)
      tiles = captured.tiles
      errors = captured.errors
    }

    const gridPage = await browser.newPage({
      viewport: { width: options.width, height: 900 },
      deviceScaleFactor: 1
    })
    try {
      await gridPage.setContent(buildGridDocumentHtml(tiles, options.cols), { waitUntil: 'load' })
      await gridPage.waitForTimeout(80)
      const gridBuf = await gridPage.screenshot({
        type: 'jpeg',
        quality: options.quality,
        fullPage: true
      })
      writeFileSync(outPath, gridBuf)

      const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1)
      const status = errors.length === 0 ? 'PASS' : 'FAIL'
      const relOut = path.relative(root, outPath).replaceAll('\\', '/')
      process.stdout.write(
        `[VISUAL-GRID] ${status} | ${tiles.length} tiles -> ${relOut} (${(gridBuf.length / 1024).toFixed(1)}KB) | errors=${errors.length} | ${elapsedSec}s\n`
      )
      if (errors.length > 0) {
        process.stdout.write(`${errors.slice(0, 20).join('\n')}\n`)
        process.exitCode = 1
      }
    } finally {
      await gridPage.close()
    }
  } finally {
    await browser.close()
  }
}

const isMainModule =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href

if (isMainModule) {
  runVisualGrid(process.argv.slice(2)).catch((error) => {
    process.stderr.write(
      `[VISUAL-GRID] ERROR: ${error instanceof Error ? error.message : String(error)}\n`
    )
    process.exitCode = 2
  })
}
