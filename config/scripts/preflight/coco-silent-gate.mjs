#!/usr/bin/env node
// Serial silent preflight gate for Coco: emits a compact 1-line summary per check and error-only snippets on failure.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { resolveOxcCliInvocation } from '../tool-invocation/oxc-cli-invocation.mjs'

const DEFAULT_MAX_ERR_LINES = 25
const FORMATTABLE_EXT = /\.(?:[cm]?[jt]sx?|json|css|md)$/i
const LINTABLE_EXT = /\.[cm]?[jt]sx?$/i
const TS_EXT = /\.[cm]?tsx?$/i
const TEST_FILE_PATTERN = /\.test\.[cm]?[jt]sx?$/i
const ANSI_PATTERN = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, 'g')

// Curated Coco engineering guards kept from the repo's static checks; intentionally excludes
// upstream Orca branding/CI/mobile/legacy-baseline noise (localization, test-file-runners, etc.).
export const COCO_CURATED_GUARDS = [
  {
    name: 'changed-quality',
    script: 'config/scripts/preflight/changed-checks/check-changed-code-quality.mjs',
    requiresChangedFiles: true
  },
  {
    name: 'main-sync-fs',
    script:
      'config/scripts/static-analysis/ratchets/runtime-lifecycle/check-main-sync-fs-ratchet.mjs'
  },
  {
    name: 'main-sync-spawn',
    script: 'config/scripts/static-analysis/process-boundaries/check-main-sync-spawn-ratchet.mjs'
  },
  {
    name: 'process-host',
    script: 'config/scripts/static-analysis/process-boundaries/check-process-host-imports.mjs'
  },
  {
    name: 'recurring-timer',
    script:
      'config/scripts/static-analysis/ratchets/runtime-lifecycle/check-recurring-timer-ratchet.mjs'
  },
  {
    name: 'workspace-read',
    script:
      'config/scripts/static-analysis/ratchets/renderer-state/check-workspace-record-read-ratchet.mjs'
  }
]

export function parseGateArgs(argv) {
  const files = []
  const tests = []
  let typecheck = 'auto'
  let full = false
  let compliance = false
  let online = false
  let guards = false
  let guardsExplicit = false
  let memory = true
  let maxErrLines = DEFAULT_MAX_ERR_LINES

  for (const arg of argv) {
    if (arg === '--') {
      continue
    }
    if (arg === '--full') {
      full = true
      compliance = true
      if (!guardsExplicit) {
        guards = true
      }
    } else if (arg === '--compliance') {
      compliance = true
    } else if (arg === '--online') {
      compliance = true
      online = true
    } else if (arg === '--guards') {
      guards = true
      guardsExplicit = true
    } else if (arg === '--no-guards') {
      guards = false
      guardsExplicit = true
    } else if (arg === '--no-memory') {
      memory = false
    } else if (arg.startsWith('--files=')) {
      for (const item of arg.slice('--files='.length).split(',')) {
        const trimmed = item.trim()
        if (trimmed) {
          files.push(trimmed)
        }
      }
    } else if (arg.startsWith('--tests=')) {
      for (const item of arg.slice('--tests='.length).split(',')) {
        const trimmed = item.trim()
        if (trimmed) {
          tests.push(trimmed)
        }
      }
    } else if (arg.startsWith('--typecheck=')) {
      const mode = arg.slice('--typecheck='.length).trim().toLowerCase()
      if (!['auto', 'node', 'web', 'all', 'none'].includes(mode)) {
        throw new Error(`Invalid --typecheck mode "${mode}". Use auto|node|web|all|none.`)
      }
      typecheck = mode
    } else if (arg.startsWith('--max-err-lines=')) {
      const parsed = Number.parseInt(arg.slice('--max-err-lines='.length), 10)
      if (!Number.isFinite(parsed) || parsed < 5 || parsed > 200) {
        throw new Error(`Invalid --max-err-lines value "${arg}". Expected integer 5..200.`)
      }
      maxErrLines = parsed
    } else if (arg.startsWith('--')) {
      throw new Error(
        `Unknown option "${arg}". Supported: --full, --compliance, --online, --guards, --no-guards, --no-memory, --files=..., --tests=..., --typecheck=auto|node|web|all|none, --max-err-lines=N.`
      )
    } else if (arg.trim()) {
      files.push(arg.trim())
    }
  }

  return { files, tests, typecheck, full, compliance, online, guards, memory, maxErrLines }
}

function normalizeRel(filePath, root) {
  const resolved = path.isAbsolute(filePath) ? path.relative(root, filePath) : filePath
  return resolved.replaceAll('\\', '/').replace(/^\.\//, '')
}

export function collectGitChangedFiles(root) {
  // Use -z with -c core.quotePath=false so non-ASCII Windows paths are never escaped or split.
  const result = spawnSync('git', ['-c', 'core.quotePath=false', 'status', '--porcelain', '-z'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe']
  })
  if (result.status !== 0) {
    return []
  }

  const entries = (result.stdout || '').split('\0')
  const changed = []
  const seen = new Set()

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i]
    if (!entry || entry.length < 4) {
      continue
    }
    const status = entry.slice(0, 2)
    const target = entry.slice(3)
    // Rename/copy porcelain -z records emit the original path as the next NUL token.
    if (status[0] === 'R' || status[0] === 'C') {
      i += 1
    }
    if (status.includes('D')) {
      continue
    }
    const rel = normalizeRel(target, root)
    if (!rel || seen.has(rel)) {
      continue
    }
    if (!existsSync(path.join(root, rel))) {
      continue
    }
    seen.add(rel)
    changed.push(rel)
  }

  return changed
}

export function planTypecheckProjects(mode, changedFiles) {
  if (mode === 'none') {
    return []
  }
  if (mode === 'all') {
    return ['ALL']
  }
  if (mode === 'node') {
    return ['config/tsconfig.node.json']
  }
  if (mode === 'web') {
    return ['config/tsconfig.tc.web.json']
  }

  let needsNode = false
  let needsWeb = false

  for (const file of changedFiles) {
    if (!TS_EXT.test(file)) {
      continue
    }
    if (file.startsWith('src/renderer/')) {
      needsWeb = true
    } else if (file.startsWith('src/main/') || file.startsWith('src/preload/')) {
      needsNode = true
    } else if (file.startsWith('src/shared/')) {
      needsNode = true
      needsWeb = true
    }
  }

  if (needsNode && needsWeb) {
    return ['ALL']
  }
  if (needsNode) {
    return ['config/tsconfig.node.json']
  }
  if (needsWeb) {
    return ['config/tsconfig.tc.web.json']
  }
  return []
}

export function discoverSiblingTests(changedFiles, root, explicitTests) {
  const targets = []
  const seen = new Set()

  const addIfPresent = (candidate) => {
    const rel = normalizeRel(candidate, root)
    // `.agents/hooks/*.test.mjs` uses `node --test`, not Vitest's include roots.
    if (!rel || seen.has(rel) || rel.startsWith('.agents/')) {
      return
    }
    if (existsSync(path.join(root, rel))) {
      seen.add(rel)
      targets.push(rel)
    }
  }

  for (const explicit of explicitTests) {
    addIfPresent(explicit)
  }

  for (const file of changedFiles) {
    if (TEST_FILE_PATTERN.test(file)) {
      addIfPresent(file)
      continue
    }
    const match = file.match(/^(.*)\.(ts|tsx|mjs|js)$/)
    if (!match) {
      continue
    }
    const base = match[1]
    addIfPresent(`${base}.test.ts`)
    addIfPresent(`${base}.test.tsx`)
    addIfPresent(`${base}.test.mjs`)
  }

  return targets
}

export function extractFailureSnippet(rawOutput, maxLines) {
  const cleaned = String(rawOutput || '').replace(ANSI_PATTERN, '')
  const rawLines = cleaned.split(/\r?\n/)
  const kept = []

  for (const line of rawLines) {
    const trimmedEnd = line.trimEnd()
    if (!trimmedEnd.trim()) {
      continue
    }
    kept.push(trimmedEnd)
  }

  if (kept.length <= maxLines) {
    return kept.join('\n')
  }

  const omitted = kept.length - maxLines
  return `${kept.slice(0, maxLines).join('\n')}\n... (${omitted} more lines omitted; rerun single check for full log)`
}

function runSubprocess(command, args, cwd) {
  const startedAt = performance.now()
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe']
  })
  const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1)
  const combined = [result.stdout || '', result.stderr || ''].filter(Boolean).join('\n')
  const ok = result.status === 0 && !result.error
  const errorText = result.error ? `${result.error.message}\n${combined}` : combined
  return { ok, elapsedSec, output: errorText }
}

export function formatGateReport(mode, fileCount, totalElapsedSec, stepResults, maxErrLines) {
  const failedSteps = []
  for (const step of stepResults) {
    if (step.status === 'FAIL') {
      failedSteps.push(step)
    }
  }
  const overall = failedSteps.length === 0 ? 'PASS' : 'FAIL'
  const lines = [
    `[COCO-GATE] mode=${mode} | files=${fileCount} | elapsed=${totalElapsedSec}s | status=${overall}`
  ]

  for (const step of stepResults) {
    const badge = step.status.padEnd(4)
    const name = step.name.padEnd(14)
    lines.push(`  ${badge}  ${name} (${step.detail})`)
  }

  for (const failed of failedSteps) {
    lines.push('')
    lines.push(`--- FAIL: ${failed.name} (<= ${maxErrLines} lines) ---`)
    lines.push(extractFailureSnippet(failed.output, maxErrLines) || '(no output captured)')
  }

  return lines.join('\n')
}

function resolveRepoRoot() {
  return path.resolve(import.meta.dirname, '..', '..', '..')
}

function resolveVitestCli(root) {
  return resolveOxcCliInvocation('vitest', 'vitest', root)
}

function runGate(argv) {
  const root = resolveRepoRoot()
  const options = parseGateArgs(argv)
  const startedAt = performance.now()

  const rawFiles =
    options.files.length > 0
      ? options.files.map((item) => normalizeRel(item, root))
      : collectGitChangedFiles(root)
  const changedFiles = []
  for (const file of rawFiles) {
    if (existsSync(path.join(root, file))) {
      changedFiles.push(file)
    }
  }

  const formattable = []
  const lintable = []
  const rendererLintable = []
  for (const file of changedFiles) {
    if (FORMATTABLE_EXT.test(file)) {
      formattable.push(file)
    }
    if (LINTABLE_EXT.test(file)) {
      lintable.push(file)
      if (file.startsWith('src/renderer/')) {
        rendererLintable.push(file)
      }
    }
  }

  const results = []

  // 1. oxfmt --check
  if (formattable.length === 0) {
    results.push({ name: 'oxfmt', status: 'SKIP', detail: 'no formattable files' })
  } else {
    const oxfmt = resolveOxcCliInvocation('oxfmt', 'oxfmt', root)
    const run = runSubprocess(oxfmt.command, [...oxfmt.prefixArgs, '--check', ...formattable], root)
    results.push({
      name: 'oxfmt',
      status: run.ok ? 'PASS' : 'FAIL',
      detail: `${run.elapsedSec}s, ${formattable.length} files`,
      output: run.output
    })
  }

  // 2. oxlint
  if (lintable.length === 0) {
    results.push({ name: 'oxlint', status: 'SKIP', detail: 'no js/ts files' })
  } else {
    const oxlint = resolveOxcCliInvocation('oxlint', 'oxlint', root)
    const run = runSubprocess(oxlint.command, [...oxlint.prefixArgs, ...lintable], root)
    results.push({
      name: 'oxlint',
      status: run.ok ? 'PASS' : 'FAIL',
      detail: `${run.elapsedSec}s, ${lintable.length} files`,
      output: run.output
    })
  }

  // 3. design-system lint (renderer changes only)
  if (rendererLintable.length === 0) {
    results.push({ name: 'design-system', status: 'SKIP', detail: 'no renderer js/ts changed' })
  } else {
    const oxlint = resolveOxcCliInvocation('oxlint', 'oxlint', root)
    const run = runSubprocess(
      oxlint.command,
      [...oxlint.prefixArgs, '-c', 'config/oxlint-design-system.json', ...rendererLintable],
      root
    )
    results.push({
      name: 'design-system',
      status: run.ok ? 'PASS' : 'FAIL',
      detail: `${run.elapsedSec}s, ${rendererLintable.length} files`,
      output: run.output
    })
  }

  // 4. typecheck (single-target in iteration, full when both ends touched or --typecheck=all)
  const tcProjects = planTypecheckProjects(options.typecheck, changedFiles)
  if (tcProjects.length === 0) {
    results.push({
      name: 'typecheck',
      status: 'SKIP',
      detail: `mode=${options.typecheck}, no ts scope`
    })
  } else {
    const tcScript = path.join(
      root,
      'config',
      'scripts',
      'typecheck',
      'project-execution',
      'run-typecheck-projects-in-parallel.mjs'
    )
    const tcArgs = tcProjects[0] === 'ALL' ? [tcScript] : [tcScript, `--project=${tcProjects[0]}`]
    const run = runSubprocess(process.execPath, tcArgs, root)
    results.push({
      name: 'typecheck',
      status: run.ok ? 'PASS' : 'FAIL',
      detail: `${run.elapsedSec}s, ${tcProjects[0] === 'ALL' ? 'all projects' : path.basename(tcProjects[0])}`,
      output: run.output
    })
  }

  // 5. targeted vitest (--maxWorkers=1 to avoid host overload)
  const testTargets = discoverSiblingTests(changedFiles, root, options.tests)
  if (testTargets.length === 0) {
    results.push({ name: 'vitest', status: 'SKIP', detail: 'no matching unit tests' })
  } else {
    const vitest = resolveVitestCli(root)
    const run = runSubprocess(
      vitest.command,
      [
        ...vitest.prefixArgs,
        'run',
        '--maxWorkers=1',
        '-c',
        'config/vitest.config.ts',
        ...testTargets
      ],
      root
    )
    results.push({
      name: 'vitest',
      status: run.ok ? 'PASS' : 'FAIL',
      detail: `${run.elapsedSec}s, ${testTargets.length} targets`,
      output: run.output
    })
  }

  // 6. curated Coco engineering guards (enabled with --guards or --full; skips Orca noise checks)
  if (!options.guards) {
    results.push({ name: 'coco-guards', status: 'SKIP', detail: 'pass --guards or --full' })
  } else {
    for (const guard of COCO_CURATED_GUARDS) {
      if (guard.requiresChangedFiles && changedFiles.length === 0) {
        results.push({ name: guard.name, status: 'SKIP', detail: 'no changed files' })
        continue
      }
      const scriptPath = path.join(root, ...guard.script.split('/'))
      const run = runSubprocess(process.execPath, [scriptPath], root)
      results.push({
        name: guard.name,
        status: run.ok ? 'PASS' : 'FAIL',
        detail: `${run.elapsedSec}s`,
        output: run.output
      })
    }
  }

  // 7. compliance check (enabled with --compliance, --online, or --full)
  if (!options.compliance) {
    results.push({ name: 'compliance', status: 'SKIP', detail: 'pass --compliance or --full' })
  } else {
    const compScript = path.join(
      root,
      'config',
      'scripts',
      'compliance',
      'coco-compliance-check.mjs'
    )
    const compArgs = options.online ? [compScript, '--online'] : [compScript]
    const run = runSubprocess(process.execPath, compArgs, root)
    results.push({
      name: 'compliance',
      status: run.ok ? 'PASS' : 'FAIL',
      detail: `${run.elapsedSec}s, ${options.online ? 'online' : 'offline'}`,
      output: run.output
    })
  }

  // 8. strict memory budget & link hygiene
  if (!options.memory) {
    results.push({ name: 'memory', status: 'SKIP', detail: '--no-memory' })
  } else {
    const memScript = path.join(root, '.project-memory', 'compact-memory.mjs')
    const run = runSubprocess(process.execPath, [memScript, '--check', '--strict'], root)
    results.push({
      name: 'memory',
      status: run.ok ? 'PASS' : 'FAIL',
      detail: `${run.elapsedSec}s, strict`,
      output: run.output
    })
  }

  const totalElapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1)
  const modeLabel = options.full ? 'full' : options.files.length > 0 ? 'explicit' : 'changed'
  const report = formatGateReport(
    modeLabel,
    changedFiles.length,
    totalElapsedSec,
    results,
    options.maxErrLines
  )
  process.stdout.write(`${report}\n`)

  const hasFailure = results.some((step) => step.status === 'FAIL')
  process.exitCode = hasFailure ? 1 : 0
}

const isMainModule =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href

if (isMainModule) {
  try {
    runGate(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(
      `[COCO-GATE] ERROR: ${error instanceof Error ? error.message : String(error)}\n`
    )
    process.exitCode = 2
  }
}
