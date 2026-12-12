import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  COCO_CURATED_GUARDS,
  discoverSiblingTests,
  extractFailureSnippet,
  formatGateReport,
  parseGateArgs,
  planTypecheckProjects
} from './coco-silent-gate.mjs'

const tempDirs = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('coco-silent-gate', () => {
  it('parses flags and rejects invalid options cleanly', () => {
    const parsed = parseGateArgs([
      '--full',
      '--files=src/a.ts,src/b.tsx',
      '--tests=src/a.test.ts',
      '--typecheck=web',
      '--max-err-lines=15'
    ])
    expect(parsed.full).toBe(true)
    expect(parsed.compliance).toBe(true)
    expect(parsed.guards).toBe(true)
    expect(parsed.files).toEqual(['src/a.ts', 'src/b.tsx'])
    expect(parsed.tests).toEqual(['src/a.test.ts'])
    expect(parsed.typecheck).toBe('web')
    expect(parsed.maxErrLines).toBe(15)

    expect(parseGateArgs(['--full', '--no-guards']).guards).toBe(false)
    expect(parseGateArgs(['--guards']).guards).toBe(true)
    expect(COCO_CURATED_GUARDS.map((item) => item.name)).toEqual([
      'changed-quality',
      'main-sync-fs',
      'main-sync-spawn',
      'process-host',
      'recurring-timer',
      'workspace-read'
    ])

    expect(() => parseGateArgs(['--typecheck=bogus'])).toThrow(/Invalid --typecheck/)
    expect(() => parseGateArgs(['--unknown-flag'])).toThrow(/Unknown option/)
  })

  it('plans minimal single-end typecheck projects in auto mode', () => {
    expect(planTypecheckProjects('auto', ['README.md', 'config/scripts/foo.mjs'])).toEqual([])
    expect(planTypecheckProjects('auto', ['src/main/foo.ts'])).toEqual([
      'config/tsconfig.node.json'
    ])
    expect(planTypecheckProjects('auto', ['src/renderer/src/App.tsx'])).toEqual([
      'config/tsconfig.tc.web.json'
    ])
    expect(planTypecheckProjects('auto', ['src/shared/contract.ts'])).toEqual(['ALL'])
    expect(planTypecheckProjects('none', ['src/shared/contract.ts'])).toEqual([])
  })

  it('discovers direct and sibling tests without duplicates', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'coco-gate-'))
    tempDirs.push(root)
    mkdirSync(path.join(root, 'src', 'main'), { recursive: true })
    writeFileSync(path.join(root, 'src', 'main', 'alpha.ts'), 'export const a = 1\n')
    writeFileSync(path.join(root, 'src', 'main', 'alpha.test.ts'), 'export {}\n')

    const targets = discoverSiblingTests(['src/main/alpha.ts', 'src/main/alpha.test.ts'], root, [
      'src/main/alpha.test.ts'
    ])
    expect(targets).toEqual(['src/main/alpha.test.ts'])
  })

  it('strips ANSI codes, drops blank lines, and caps failure snippets', () => {
    const esc = String.fromCharCode(27)
    const noisy = [
      `${esc}[31mERR line 1${esc}[0m`,
      '',
      '  ',
      'ERR line 2',
      'ERR line 3',
      'ERR line 4'
    ].join('\n')
    const snippet = extractFailureSnippet(noisy, 2)
    expect(snippet).toContain('ERR line 1\nERR line 2')
    expect(snippet).toContain('2 more lines omitted')
    expect(snippet).not.toContain(`${esc}[`)
  })

  it('keeps passing report silent and appends snippets only for failed steps', () => {
    const passReport = formatGateReport(
      'changed',
      2,
      '1.2',
      [
        { name: 'oxfmt', status: 'PASS', detail: '0.2s, 2 files', output: 'verbose ok log' },
        { name: 'memory', status: 'PASS', detail: '0.1s, strict', output: 'verbose memory log' }
      ],
      25
    )
    expect(passReport).toContain('status=PASS')
    expect(passReport).not.toContain('verbose ok log')
    expect(passReport).not.toContain('--- FAIL:')

    const failReport = formatGateReport(
      'changed',
      1,
      '0.8',
      [{ name: 'oxlint', status: 'FAIL', detail: '0.5s, 1 files', output: 'src/a.ts:1 error' }],
      25
    )
    expect(failReport).toContain('status=FAIL')
    expect(failReport).toContain('--- FAIL: oxlint')
    expect(failReport).toContain('src/a.ts:1 error')
  })
})
