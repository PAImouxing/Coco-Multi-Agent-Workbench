import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = path.resolve(__dirname, '../../..')
const LOCALES_DIR = path.join(REPO_ROOT, 'src/renderer/src/i18n/locales')

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function flattenLocale(obj: unknown, prefix = '', out: Record<string, string> = {}) {
  if (!isRecord(obj)) {
    return out
  }
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (isRecord(v)) {
      flattenLocale(v, key, out)
    } else {
      out[key] = String(v)
    }
  }
  return out
}

describe('Coco branding surfaces & locales', () => {
  it('uses COCO across all 11 locale files for landing headline and fixes zh.json orca.yaml typos', () => {
    const files = fs.readdirSync(LOCALES_DIR).filter((f) => f.endsWith('.json'))
    expect(files.length).toBeGreaterThanOrEqual(11)

    const flattenedByFile = new Map<string, Record<string, string>>()
    for (const file of files) {
      const parsed: unknown = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, file), 'utf8'))
      const flat = flattenLocale(parsed)
      flattenedByFile.set(file, flat)
      expect(flat['auto.components.Landing.6ca6ff404e'], `${file} landing headline`).toBe('COCO')
    }

    const zh = flattenedByFile.get('zh.json')!
    expect(zh['auto.components.settings.RepositoryHooksSection.d88b6ff88f']).toBe('仅 orca.yaml')
    expect(zh['auto.components.settings.RepositoryHooksSection.yamlDetected']).toBe(
      '已检测 <yaml>orca.yaml</yaml>'
    )

    // Every locale key that has no "orca" in en.json must not leak "orca" in other locales
    const en = flattenedByFile.get('en.json')!
    const leaked: string[] = []
    for (const [file, map] of flattenedByFile.entries()) {
      if (file === 'en.json') {
        continue
      }
      for (const [key, value] of Object.entries(map)) {
        const enValue = en[key] ?? ''
        if (!/orca/i.test(enValue) && /\borca\b/i.test(value)) {
          leaked.push(`${file}:${key}`)
        }
      }
    }
    expect(leaked).toEqual([])
  })

  it('removes hardcoded Orca titles and tooltips from high-visibility desktop surfaces', () => {
    const checks: { relPath: string; forbidden: RegExp }[] = [
      {
        relPath: 'src/renderer/src/components/onboarding/landing/landing-layout.tsx',
        forbidden: /'ORCA'|'Orca logo'/
      },
      {
        relPath: 'src/main/tray/system-tray.ts',
        forbidden: /return 'Orca'|`Orca DEV|'Orca DEV'|'Open Orca'|'Orca - activity waiting'/
      },
      {
        relPath: 'src/main/window/createMainWindow.ts',
        forbidden: /opts\?\.title \?\? 'Orca'/
      },
      {
        relPath: 'src/main/window/main-window/main-window-close-lifecycle.ts',
        forbidden: /title: 'Orca'|'Orca is still running/
      },
      {
        relPath: 'src/main/runtime/push/mobile-push-delivery-policy.ts',
        forbidden: /title: 'Orca'/
      },
      {
        relPath: 'src/main/runtime/push/push-badge-sync.ts',
        forbidden: /title: 'Orca'/
      },
      {
        relPath: 'src/main/runtime/push/push-dispatcher.ts',
        forbidden: /title: 'Orca'/
      }
    ]

    for (const check of checks) {
      const content = fs.readFileSync(path.join(REPO_ROOT, check.relPath), 'utf8')
      expect(content, `${check.relPath} still contains hardcoded Orca`).not.toMatch(check.forbidden)
    }
  })
})
