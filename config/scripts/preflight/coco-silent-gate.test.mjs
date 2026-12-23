import { execFileSync, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import {
  COCO_CURATED_GUARDS,
  collectGitChanges,
  discoverSiblingTests,
  extractFailureSnippet,
  formatGateReport,
  isInternalDevRepo,
  parseGateArgs,
  planTypecheckProjects,
  resolveMemoryScriptPath,
  resolveReceiptMode,
  shouldRunCuratedGuard,
  writeGateReceipt
} from './coco-silent-gate.mjs'
import { requiresComplianceForRisk } from './coco-gate-risk-map.mjs'
import { defaultLimitForPath } from '../static-analysis/ratchets/source-budget/check-max-lines-ratchet.mjs'

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..')
const INTERNAL_HOOKS_PATH = path.join(REPO_ROOT, '.agents', 'hooks', 'coco-hooks-helpers.mjs')
const INTERNAL_MEMORY_SCRIPT = path.join(REPO_ROOT, '.project-memory', 'compact-memory.mjs')
const isDevRepo = isInternalDevRepo(REPO_ROOT)
const hookHelpers = isDevRepo ? await import(pathToFileURL(INTERNAL_HOOKS_PATH).href) : null

const tempDirs = []

function initTempGitRepo(prefix = 'coco-gate-git-') {
  const dir = realpathSync.native(mkdtempSync(path.join(tmpdir(), prefix)))
  tempDirs.push(dir)
  const git = (args) =>
    execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  git(['init'])
  git(['config', 'user.name', 'Coco Test'])
  git(['config', 'user.email', 'coco-test@example.com'])
  return { dir, git }
}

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

  it('fails closed when collectGitChanges runs outside a git repository', () => {
    const nonGitDir = mkdtempSync(path.join(tmpdir(), 'coco-gate-nogit-'))
    tempDirs.push(nonGitDir)
    expect(() => collectGitChanges(nonGitDir)).toThrow(/git status failed/)
  })

  it('tracks modified, deleted, renamed, and Chinese untracked paths via collectGitChanges', () => {
    const { dir, git } = initTempGitRepo()
    mkdirSync(path.join(dir, 'src'), { recursive: true })
    writeFileSync(path.join(dir, 'src', 'keep.ts'), 'export const keep = 1\n')
    writeFileSync(path.join(dir, 'src', 'remove.ts'), 'export const remove = 1\n')
    writeFileSync(path.join(dir, 'src', 'old.ts'), 'export const old = 1\n')
    git(['add', '.'])
    git(['commit', '-m', 'init'])

    writeFileSync(path.join(dir, 'src', 'keep.ts'), 'export const keep = 2\n')
    rmSync(path.join(dir, 'src', 'remove.ts'))
    git(['mv', 'src/old.ts', 'src/renamed.ts'])
    writeFileSync(path.join(dir, 'src', '中文模块.ts'), 'export const zh = true\n')

    const changes = collectGitChanges(dir)
    expect(changes.existing).toEqual(
      expect.arrayContaining(['src/keep.ts', 'src/renamed.ts', 'src/中文模块.ts'])
    )
    expect(changes.existing).not.toContain('src/remove.ts')
    expect(changes.existing).not.toContain('src/old.ts')
    expect(changes.deleted).toEqual(expect.arrayContaining(['src/remove.ts', 'src/old.ts']))
    expect(changes.deleted).not.toContain('src/keep.ts')
    expect(changes.deleted).not.toContain('src/renamed.ts')
    expect(changes.all).toEqual(
      expect.arrayContaining([
        'src/keep.ts',
        'src/remove.ts',
        'src/old.ts',
        'src/renamed.ts',
        'src/中文模块.ts'
      ])
    )
  })

  it('routes src/cli to cli tsconfig, tests to E2E, and config to node typecheck', () => {
    expect(planTypecheckProjects('auto', ['src/cli/index.ts'])).toEqual([
      'config/tsconfig.cli.json'
    ])
    expect(planTypecheckProjects('auto', ['config/vitest.config.ts'])).toEqual([
      'config/tsconfig.node.json'
    ])
    expect(planTypecheckProjects('auto', ['tests/e2e/foo.test.ts'])).toEqual(['E2E'])
    expect(planTypecheckProjects('auto', ['tests/smoke.ts'])).toEqual(['E2E'])
    expect(
      planTypecheckProjects('auto', ['config/vitest.config.ts', 'src/renderer/src/App.tsx'])
    ).toEqual(['ALL'])
    expect(planTypecheckProjects('auto', ['src/shared/a.ts', 'tests/e2e/foo.test.ts'])).toEqual([
      'ALL',
      'E2E'
    ])
    expect(planTypecheckProjects('all', ['tests/e2e/foo.test.ts'])).toEqual(['ALL', 'E2E'])
  })

  it('resolves compact-memory.mjs locally and falls back to main repo in a git worktree', () => {
    const base = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'coco-gate-wt-')))
    tempDirs.push(base)
    const mainDir = path.join(base, 'main')
    const wtDir = path.join(base, 'wt')
    mkdirSync(mainDir, { recursive: true })
    const git = (args) =>
      execFileSync('git', args, {
        cwd: mainDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe']
      })
    git(['init'])
    git(['config', 'user.name', 'Coco Test'])
    git(['config', 'user.email', 'coco-test@example.com'])
    writeFileSync(path.join(mainDir, 'README.md'), '# test\n')
    git(['add', 'README.md'])
    git(['commit', '-m', 'init'])

    const mainScript = path.join(mainDir, '.project-memory', 'compact-memory.mjs')
    mkdirSync(path.dirname(mainScript), { recursive: true })
    writeFileSync(mainScript, '// stub\n')
    expect(resolveMemoryScriptPath(mainDir)).toBe(mainScript)

    git(['worktree', 'add', '-b', 'wt-test', wtDir])
    try {
      expect(resolveMemoryScriptPath(wtDir)).toBe(mainScript)
    } finally {
      git(['worktree', 'remove', '--force', wtDir])
    }
  })

  if (isDevRepo) {
    it('writes structured gate receipts interoperable with coco-hooks-helpers', () => {
      const { computeRepoFingerprint, isValidGateReceipt, readGateReceipt } = hookHelpers
      const { dir, git } = initTempGitRepo('coco-gate-receipt-')
      mkdirSync(path.join(dir, 'src'), { recursive: true })
      writeFileSync(path.join(dir, '.gitignore'), '.agents/hooks/.gate-receipt.json\n')
      writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 1\n')
      git(['add', '.'])
      git(['commit', '-m', 'init'])

      const receiptPath = path.join(dir, '.agents', 'hooks', '.gate-receipt.json')
      const fp = computeRepoFingerprint(dir)
      expect(fp).toBeTruthy()

      writeGateReceipt(dir, {
        mode: 'changed',
        passed: true,
        exitCode: 0,
        steps: [{ name: 'oxfmt', status: 'PASS', elapsedSec: '0.1' }]
      })
      const changedReceipt = readGateReceipt(receiptPath)
      expect(
        isValidGateReceipt(changedReceipt, {
          requiredMode: 'changed',
          expectedFp: fp,
          workDir: dir
        })
      ).toBe(true)
      expect(
        isValidGateReceipt(changedReceipt, { requiredMode: 'full', expectedFp: fp, workDir: dir })
      ).toBe(false)

      writeGateReceipt(dir, { mode: 'full', passed: true, exitCode: 0, steps: [] })
      const fullReceipt = readGateReceipt(receiptPath)
      expect(
        isValidGateReceipt(fullReceipt, { requiredMode: 'changed', expectedFp: fp, workDir: dir })
      ).toBe(true)
      expect(
        isValidGateReceipt(fullReceipt, { requiredMode: 'full', expectedFp: fp, workDir: dir })
      ).toBe(true)

      writeGateReceipt(dir, { mode: 'explicit', passed: true, exitCode: 0, steps: [] })
      expect(
        isValidGateReceipt(readGateReceipt(receiptPath), {
          requiredMode: 'changed',
          expectedFp: fp,
          workDir: dir
        })
      ).toBe(false)

      writeGateReceipt(dir, { mode: 'changed', passed: false, exitCode: 1, steps: [] })
      expect(
        isValidGateReceipt(readGateReceipt(receiptPath), {
          requiredMode: 'changed',
          expectedFp: fp,
          workDir: dir
        })
      ).toBe(false)

      writeGateReceipt(dir, { mode: 'changed', passed: true, exitCode: 0, steps: [] })
      const preChangeReceipt = readGateReceipt(receiptPath)
      writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 2\n')
      const nextFp = computeRepoFingerprint(dir)
      expect(nextFp).not.toBe(fp)
      expect(
        isValidGateReceipt(preChangeReceipt, {
          requiredMode: 'changed',
          expectedFp: nextFp,
          workDir: dir
        })
      ).toBe(false)
    })
  }

  it('enables allGuards and guards when --all-guards is passed', () => {
    expect(parseGateArgs([]).allGuards).toBe(false)
    const parsed = parseGateArgs(['--all-guards'])
    expect(parsed.allGuards).toBe(true)
    expect(parsed.guards).toBe(true)
  })

  it('scopes curated guards by changed paths and honors allGuards override', () => {
    const evaluate = (changedFiles, allGuards = false) =>
      Object.fromEntries(
        COCO_CURATED_GUARDS.map((guard) => [
          guard.name,
          shouldRunCuratedGuard(guard, changedFiles, allGuards)
        ])
      )

    const hooksOnly = evaluate(['.agents/hooks/coco-hooks.mjs'])
    expect(hooksOnly['changed-quality']).toEqual({ run: true })
    for (const name of [
      'main-sync-fs',
      'main-sync-spawn',
      'process-host',
      'recurring-timer',
      'workspace-read'
    ]) {
      expect(hooksOnly[name]).toEqual({ run: false, reason: 'no files in scope' })
    }

    const scriptsOnly = evaluate(['config/scripts/preflight/coco-silent-gate.mjs'])
    expect(scriptsOnly['changed-quality']).toEqual({ run: true })
    expect(scriptsOnly['process-host']).toEqual({ run: true })
    for (const name of ['main-sync-fs', 'main-sync-spawn', 'recurring-timer', 'workspace-read']) {
      expect(scriptsOnly[name]).toEqual({ run: false, reason: 'no files in scope' })
    }

    const rendererOnly = evaluate(['src/renderer/src/App.tsx'])
    expect(rendererOnly['changed-quality']).toEqual({ run: true })
    expect(rendererOnly['process-host']).toEqual({ run: true })
    expect(rendererOnly['recurring-timer']).toEqual({ run: true })
    expect(rendererOnly['workspace-read']).toEqual({ run: true })
    expect(rendererOnly['main-sync-fs']).toEqual({ run: false, reason: 'no files in scope' })
    expect(rendererOnly['main-sync-spawn']).toEqual({ run: false, reason: 'no files in scope' })

    const forcedAll = evaluate(['.agents/hooks/coco-hooks.mjs'], true)
    for (const guard of COCO_CURATED_GUARDS) {
      expect(forcedAll[guard.name]).toEqual({ run: true })
    }
  })

  it('aligns max-lines ratchet default limits with .oxlintrc.json (1200 for tests)', () => {
    expect(defaultLimitForPath('src/main/foo.test.ts')).toBe(1200)
    expect(defaultLimitForPath('src/renderer/App.test.tsx')).toBe(1200)
    expect(defaultLimitForPath('config/scripts/preflight/gate.spec.mjs')).toBe(1200)
    expect(defaultLimitForPath('src/main/foo.ts')).toBe(300)
    expect(defaultLimitForPath('src/renderer/App.tsx')).toBe(400)
    expect(defaultLimitForPath('config/scripts/preflight/coco-silent-gate.mjs')).toBe(600)
  })

  it('parses --harness flag and enables compliance automatically', () => {
    const defaults = parseGateArgs([])
    expect(defaults.harness).toBe(false)
    const parsed = parseGateArgs(['--harness'])
    expect(parsed.harness).toBe(true)
    expect(parsed.compliance).toBe(true)
    expect(parsed.full).toBe(false)
  })

  it('maps high-risk modules without sibling tests to minimum regression tests', () => {
    const dir = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'coco-gate-risk-')))
    tempDirs.push(dir)
    const testFiles = [
      'src/main/updater/lifecycle/main-window-updater.test.ts',
      'src/main/updater/releases/updater-release-policy.test.ts',
      'src/shared/branding/coco-branding-surfaces.test.ts',
      'config/scripts/preflight/coco-silent-gate.test.mjs',
      'src/renderer/src/components/coco-codex-shell/CocoFirstRun.test.tsx',
      'src/renderer/src/components/coco-codex-shell/coco-settings-shell.test.ts',
      'src/main/gemini/web/web-engine.test.ts',
      'src/main/gemini/web/web-health-probe.test.ts'
    ]
    for (const rel of testFiles) {
      const abs = path.join(dir, rel)
      mkdirSync(path.dirname(abs), { recursive: true })
      writeFileSync(abs, '// test placeholder\n', 'utf8')
    }

    const mapped = discoverSiblingTests(
      [
        'src/main/updater/new-entry.ts',
        'src/main/updater/another-entry.ts',
        'config/electron-builder.config.cjs',
        'src/renderer/src/components/coco-codex-shell/NewWidget.tsx',
        'src/main/gemini/new-helper.ts'
      ],
      dir,
      ['src/main/updater/lifecycle/main-window-updater.test.ts']
    )
    expect(mapped).toEqual(testFiles)

    expect(discoverSiblingTests(['src/main/other/plain-helper.ts'], dir, [])).toEqual([])
  })

  it('detects when changed paths require compliance checks via risk map', () => {
    expect(requiresComplianceForRisk(['config/electron-builder.config.cjs'])).toBe(true)
    expect(requiresComplianceForRisk(['config\\scripts\\desktop-distribution\\build.mjs'])).toBe(
      true
    )
    expect(requiresComplianceForRisk(['src/main/updater/new-entry.ts'])).toBe(false)
    expect(requiresComplianceForRisk(['src/renderer/src/App.tsx'])).toBe(false)
  })

  it('downgrades receipt mode when --full is partial or skips required checks', () => {
    expect(resolveReceiptMode(parseGateArgs(['--harness']), [], [])).toBe('harness')
    expect(
      resolveReceiptMode(
        parseGateArgs(['--full', '--files=src/a.ts']),
        ['src/a.ts'],
        ['src/a.ts', 'src/b.ts']
      )
    ).toBe('explicit')
    expect(
      resolveReceiptMode(parseGateArgs(['--full', '--no-guards']), ['src/a.ts'], ['src/a.ts'])
    ).toBe('explicit')
    expect(
      resolveReceiptMode(parseGateArgs(['--full', '--no-memory']), ['src/a.ts'], ['src/a.ts'])
    ).toBe('explicit')
    expect(
      resolveReceiptMode(parseGateArgs(['--full', '--typecheck=none']), ['src/a.ts'], ['src/a.ts'])
    ).toBe('explicit')
    expect(
      resolveReceiptMode(parseGateArgs(['--full', '--typecheck=node']), ['src/a.ts'], ['src/a.ts'])
    ).toBe('explicit')
    expect(
      resolveReceiptMode(parseGateArgs(['--full', '--typecheck=web']), ['src/a.ts'], ['src/a.ts'])
    ).toBe('explicit')
    expect(
      resolveReceiptMode(parseGateArgs(['--full', '--typecheck=all']), ['src/a.ts'], ['src/a.ts'])
    ).toBe('full')
    expect(resolveReceiptMode(parseGateArgs(['--full']), ['src/a.ts'], ['src/a.ts'])).toBe('full')
    expect(resolveReceiptMode(parseGateArgs(['--no-memory']), ['src/a.ts'], ['src/a.ts'])).toBe(
      'explicit'
    )
    expect(
      resolveReceiptMode(parseGateArgs(['--typecheck=none']), ['src/a.ts'], ['src/a.ts'])
    ).toBe('explicit')
    expect(
      resolveReceiptMode(parseGateArgs(['--typecheck=node']), ['src/a.ts'], ['src/a.ts'])
    ).toBe('explicit')
    expect(resolveReceiptMode(parseGateArgs(['--typecheck=web']), ['src/a.ts'], ['src/a.ts'])).toBe(
      'explicit'
    )
    expect(resolveReceiptMode(parseGateArgs(['--typecheck=all']), ['src/a.ts'], ['src/a.ts'])).toBe(
      'changed'
    )
    expect(resolveReceiptMode(parseGateArgs([]), ['src/a.ts'], ['src/a.ts'])).toBe('changed')
  })

  it('still maps deleted high-risk entries to regression tests via allChangedFiles', () => {
    const dir = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'coco-gate-del-risk-')))
    tempDirs.push(dir)
    const testRel = 'src/main/gemini/web/web-engine.test.ts'
    const testAbs = path.join(dir, testRel)
    mkdirSync(path.dirname(testAbs), { recursive: true })
    writeFileSync(testAbs, '// placeholder\n', 'utf8')

    // Entry file is absent on disk (deleted) but still listed in allChangedFiles.
    const targets = discoverSiblingTests(['src/main/gemini/deleted-entry.ts'], dir, [])
    expect(targets).toEqual([testRel])
  })

  if (isDevRepo) {
    it('fails closed in compact-memory.mjs --root when AGENTS.md is missing', () => {
      const dir = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'coco-mem-root-')))
      tempDirs.push(dir)
      const res = spawnSync(
        process.execPath,
        [INTERNAL_MEMORY_SCRIPT, '--check', '--strict', '--root', dir],
        {
          encoding: 'utf8'
        }
      )
      expect(res.status).not.toBe(0)
      expect(`${res.stdout}\n${res.stderr}`).toContain('AGENTS.md')
    })
  }

  function createTempGateRepo(
    prefix,
    { includeAgentsMd = false, includeHelperStub = false, includeMemoryStub = false } = {}
  ) {
    const { dir, git } = initTempGitRepo(prefix)
    const filesToCopy = [
      'config/scripts/preflight/coco-silent-gate.mjs',
      'config/scripts/preflight/coco-gate-risk-map.mjs',
      'config/scripts/tool-invocation/oxc-cli-invocation.mjs'
    ]
    for (const rel of filesToCopy) {
      const dst = path.join(dir, ...rel.split('/'))
      mkdirSync(path.dirname(dst), { recursive: true })
      copyFileSync(path.join(REPO_ROOT, ...rel.split('/')), dst)
    }
    writeFileSync(
      path.join(dir, 'package.json'),
      '{"name":"coco-temp-gate","private":true,"type":"module"}\n',
      'utf8'
    )
    writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n', 'utf8')
    writeFileSync(path.join(dir, 'README.md'), '# Temp Repo\n', 'utf8')
    if (includeAgentsMd) {
      writeFileSync(path.join(dir, 'AGENTS.md'), '# Internal Dev Repo\n', 'utf8')
    }
    if (includeHelperStub) {
      const helperPath = path.join(dir, '.agents', 'hooks', 'coco-hooks-helpers.mjs')
      mkdirSync(path.dirname(helperPath), { recursive: true })
      writeFileSync(
        helperPath,
        "export function computeRepoFingerprint() {\n  return 'stub-fingerprint'\n}\n",
        'utf8'
      )
    }
    if (includeMemoryStub) {
      const memPath = path.join(dir, '.project-memory', 'compact-memory.mjs')
      mkdirSync(path.dirname(memPath), { recursive: true })
      writeFileSync(memPath, 'process.exit(0)\n', 'utf8')
    }
    symlinkSync(path.join(REPO_ROOT, 'node_modules'), path.join(dir, 'node_modules'), 'junction')
    git(['add', '.'])
    git(['commit', '-m', 'init'])
    return dir
  }

  it('skips memory and avoids creating .agents/ in a purified public git repo', () => {
    const dir = createTempGateRepo('coco-gate-public-', { includeAgentsMd: false })
    const gateScript = path.join(dir, 'config', 'scripts', 'preflight', 'coco-silent-gate.mjs')
    const res = spawnSync(process.execPath, [gateScript, '--files=README.md'], {
      cwd: dir,
      encoding: 'utf8'
    })
    expect(res.status).toBe(0)
    expect(res.stdout).toContain('SKIP  memory')
    expect(existsSync(path.join(dir, '.agents'))).toBe(false)
  })

  it('gracefully falls back when --reuse or --focus is passed in a purified public repo without coco-gate-reuse.mjs', () => {
    const dir = createTempGateRepo('coco-gate-public-reuse-', { includeAgentsMd: false })
    const gateScript = path.join(dir, 'config', 'scripts', 'preflight', 'coco-silent-gate.mjs')
    for (const flag of ['--reuse', '--focus']) {
      const res = spawnSync(process.execPath, [gateScript, flag], {
        cwd: dir,
        encoding: 'utf8'
      })
      expect(res.status).toBe(0)
      expect(res.stdout).toContain('SKIP  memory')
      expect(existsSync(path.join(dir, '.agents'))).toBe(false)
    }
  })

  it('fails closed on missing compact-memory.mjs in an internal dev repo with AGENTS.md', () => {
    const dir = createTempGateRepo('coco-gate-dev-nomem-', {
      includeAgentsMd: true,
      includeHelperStub: true
    })
    const gateScript = path.join(dir, 'config', 'scripts', 'preflight', 'coco-silent-gate.mjs')
    const res = spawnSync(process.execPath, [gateScript, '--files=README.md'], {
      cwd: dir,
      encoding: 'utf8'
    })
    expect(res.status).not.toBe(0)
    expect(res.stdout).toContain('FAIL  memory')
  })

  it('fails closed on missing coco-hooks-helpers.mjs in an internal dev repo', () => {
    const dir = createTempGateRepo('coco-gate-dev-nohelper-', {
      includeAgentsMd: true,
      includeHelperStub: false,
      includeMemoryStub: true
    })
    const gateScript = path.join(dir, 'config', 'scripts', 'preflight', 'coco-silent-gate.mjs')
    const res = spawnSync(process.execPath, [gateScript, '--files=README.md'], {
      cwd: dir,
      encoding: 'utf8'
    })
    expect(res.status).not.toBe(0)
    expect(res.stderr).toContain('coco-hooks-helpers.mjs')
  })
})
