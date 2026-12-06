import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  applyAwesomeDesignMd,
  isValidDesignMdSlug,
  previewAwesomeDesignMd
} from './design-md-catalog'

const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('awesome-design-md catalog', () => {
  it('validates design slugs and blocks path traversal', () => {
    expect(isValidDesignMdSlug('linear.app')).toBe(true)
    expect(isValidDesignMdSlug('cursor')).toBe(true)
    expect(isValidDesignMdSlug('dell-1996')).toBe(true)
    expect(isValidDesignMdSlug('../secret')).toBe(false)
    expect(isValidDesignMdSlug('a/b')).toBe(false)
    expect(isValidDesignMdSlug('')).toBe(false)
  })

  it('previews and writes DESIGN.md into target project directory', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'coco-design-md-'))
    tempDirs.push(dir)
    const sample = '# Linear DESIGN.md\nMinimal dark craft.\n'

    const preview = await previewAwesomeDesignMd('linear.app', async () => ({
      ok: true,
      status: 200,
      text: sample
    }))
    expect(preview.ok).toBe(true)

    const applied = await applyAwesomeDesignMd({
      slug: 'linear.app',
      projectDir: dir,
      fetchText: async () => ({ ok: true, status: 200, text: sample })
    })
    expect(applied.ok).toBe(true)
    if (applied.ok) {
      expect(existsSync(applied.targetPath)).toBe(true)
      expect(readFileSync(applied.targetPath, 'utf-8')).toBe(sample)
    }
  })

  it('rejects non-existent project directories cleanly', async () => {
    const res = await applyAwesomeDesignMd({
      slug: 'cursor',
      projectDir: join(tmpdir(), 'coco-missing-dir-xyz-999'),
      fetchText: async () => ({ ok: true, status: 200, text: '# Cursor' })
    })
    expect(res.ok).toBe(false)
  })
})
