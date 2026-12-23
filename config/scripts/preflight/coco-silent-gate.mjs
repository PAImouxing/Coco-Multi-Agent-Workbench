#!/usr/bin/env node
// Serial silent preflight gate for Coco: emits a compact 1-line summary per check and error-only snippets on failure.
import { spawn, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  writeFileSync
} from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { resolveOxcCliInvocation } from '../tool-invocation/oxc-cli-invocation.mjs'
import {
  COCO_CURATED_GUARDS,
  computeFallbackRepoFingerprint,
  discoverRiskMappedTests,
  isInternalDevRepo,
  loadComputeRepoFingerprint,
  parseGateArgs,
  planTypecheckProjects,
  requiresComplianceForRisk,
  resolveReceiptMode,
  shouldRunCuratedGuard
} from './coco-gate-risk-map.mjs'

export {
  COCO_CURATED_GUARDS,
  isInternalDevRepo,
  parseGateArgs,
  planTypecheckProjects,
  resolveReceiptMode,
  shouldRunCuratedGuard
}

const GUARD_CONCURRENCY = 3
const FORMATTABLE_EXT = /\.(?:[cm]?[jt]sx?|json|css|mdx?|ya?ml)$/i
const LINTABLE_EXT = /\.[cm]?[jt]sx?$/i
const TEST_FILE_PATTERN = /\.test\.[cm]?[jt]sx?$/i
const ANSI_PATTERN = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, 'g')

function normalizeRel(filePath, root) {
  const resolved = path.isAbsolute(filePath) ? path.relative(root, filePath) : filePath
  return resolved.replaceAll('\\', '/').replace(/^\.\//, '')
}

export function collectGitChanges(root) {
  // Use -z with -c core.quotePath=false so non-ASCII Windows paths are never escaped or split.
  const result = spawnSync(
    'git',
    ['-c', 'core.quotePath=false', 'status', '--porcelain=v1', '-z', '-uall'],
    { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }
  )
  if (result.error || result.status !== 0) {
    const detail = (result.error?.message || result.stderr || '').trim() || 'unknown error'
    throw new Error(`git status failed (exit ${result.status ?? 'unknown'}): ${detail}`)
  }
  const entries = (result.stdout || '').split('\0')
  const existingSet = new Set()
  const deletedSet = new Set()
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i]
    if (!entry || entry.length < 4) {
      continue
    }
    const status = entry.slice(0, 2)
    // Rename/copy porcelain -z records emit the original path as the next NUL token.
    if (status[0] === 'R' || status[0] === 'C') {
      const origPath = entries[i + 1] || ''
      i += 1
      const origRel = status[0] === 'R' && origPath ? normalizeRel(origPath, root) : ''
      if (origRel) {
        deletedSet.add(origRel)
      }
    }
    const rel = normalizeRel(entry.slice(3), root)
    if (!rel) {
      continue
    }
    if (status.includes('D') || !existsSync(path.join(root, rel))) {
      deletedSet.add(rel)
    } else {
      existingSet.add(rel)
    }
  }
  return {
    existing: [...existingSet],
    deleted: [...deletedSet],
    all: [...new Set([...existingSet, ...deletedSet])]
  }
}

export function collectGitChangedFiles(root) {
  return collectGitChanges(root).existing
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
    for (const ext of ['ts', 'tsx', 'mjs']) {
      addIfPresent(`${match[1]}.test.${ext}`)
    }
  }
  for (const riskTest of discoverRiskMappedTests(changedFiles, root)) {
    addIfPresent(riskTest)
  }
  return targets
}

export function extractFailureSnippet(rawOutput, maxLines) {
  const kept = String(rawOutput || '')
    .replace(ANSI_PATTERN, '')
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim())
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
  return {
    ok,
    elapsedSec,
    output: result.error ? `${result.error.message}\n${combined}` : combined
  }
}

function runSubprocessAsync(command, args, cwd, extraEnv) {
  return new Promise((resolve) => {
    const startedAt = performance.now()
    const env = extraEnv ? { ...process.env, ...extraEnv } : process.env
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    })
    const out = []
    const err = []
    let settled = false
    const finish = (ok, errPrefix = '') => {
      if (settled) {
        return
      }
      settled = true
      const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1)
      const combined = [Buffer.concat(out).toString('utf8'), Buffer.concat(err).toString('utf8')]
        .filter(Boolean)
        .join('\n')
      resolve({ ok, elapsedSec, output: errPrefix ? `${errPrefix}\n${combined}` : combined })
    }
    child.stdout?.on('data', (chunk) => out.push(chunk))
    child.stderr?.on('data', (chunk) => err.push(chunk))
    child.on('error', (error) => finish(false, error.message))
    child.on('close', (code) => finish(code === 0))
  })
}

export function formatGateReport(mode, fileCount, totalElapsedSec, stepResults, maxErrLines) {
  const failedSteps = stepResults.filter((step) => step.status === 'FAIL')
  const overall = failedSteps.length === 0 ? 'PASS' : 'FAIL'
  const lines = [
    `[COCO-GATE] mode=${mode} | files=${fileCount} | elapsed=${totalElapsedSec}s | status=${overall}`
  ]
  for (const step of stepResults) {
    lines.push(`  ${step.status.padEnd(4)}  ${step.name.padEnd(14)} (${step.detail})`)
  }
  for (const failed of failedSteps) {
    lines.push('', `--- FAIL: ${failed.name} (<= ${maxErrLines} lines) ---`)
    lines.push(extractFailureSnippet(failed.output, maxErrLines) || '(no output captured)')
  }
  return lines.join('\n')
}

export function resolveMemoryScriptPath(root) {
  const local = path.join(root, '.project-memory', 'compact-memory.mjs')
  if (existsSync(local)) {
    return local
  }
  const result = spawnSync('git', ['rev-parse', '--git-common-dir'], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  })
  const commonDir = !result.error && result.status === 0 ? (result.stdout || '').trim() : ''
  if (!commonDir) {
    return null
  }
  const mainRoot = path.dirname(path.resolve(root, commonDir))
  const mainScript = path.join(mainRoot, '.project-memory', 'compact-memory.mjs')
  return existsSync(mainScript) ? mainScript : null
}

export function writeGateReceipt(root, payload) {
  const dir = path.join(root, '.agents', 'hooks')
  const fp =
    payload.repoFingerprint !== undefined
      ? payload.repoFingerprint
      : computeFallbackRepoFingerprint(root)
  const passed = Boolean(fp) && Boolean(payload.passed)
  const receipt = {
    schemaVersion: 1,
    workDir: path.resolve(root),
    mode: payload.mode,
    repoFingerprint: fp || null,
    exitCode: passed ? 0 : payload.exitCode || 1,
    passed,
    totalElapsedSec: payload.totalElapsedSec ?? null,
    steps: (payload.steps || []).map(({ name, status, suites, projects, elapsedSec = '0.0' }) => ({
      name,
      status,
      elapsedSec,
      ...(suites ? { suites } : {}),
      ...(projects ? { projects } : {})
    })),
    createdAt: new Date().toISOString()
  }
  mkdirSync(dir, { recursive: true })
  if (passed && payload.seal) {
    receipt.reuse = payload.seal(receipt)
  }
  const tmpPath = path.join(dir, `.gate-receipt.${process.pid}.${Date.now()}.tmp`)
  writeFileSync(tmpPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8')
  renameSync(tmpPath, path.join(dir, '.gate-receipt.json'))
  return receipt
}

function toStep(name, run, detail) {
  return {
    name,
    status: run.ok ? 'PASS' : 'FAIL',
    elapsedSec: run.elapsedSec,
    detail,
    output: run.output
  }
}

async function runCuratedGuards(root, allChangedFiles, options) {
  const guardResults = Array.from({ length: COCO_CURATED_GUARDS.length })
  const toRun = []
  COCO_CURATED_GUARDS.forEach((guard, index) => {
    const decision = shouldRunCuratedGuard(guard, allChangedFiles, options.allGuards)
    if (!decision.run) {
      guardResults[index] = {
        name: guard.name,
        status: 'SKIP',
        elapsedSec: '0.0',
        detail: decision.reason
      }
    } else {
      toRun.push({ index, guard })
    }
  })
  let cursor = 0
  const worker = async () => {
    while (cursor < toRun.length) {
      const { index, guard } = toRun[cursor]
      cursor += 1
      const scriptPath = path.join(root, ...guard.script.split('/'))
      const run = await runSubprocessAsync(process.execPath, [scriptPath], root)
      guardResults[index] = toStep(guard.name, run, `${run.elapsedSec}s`)
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(GUARD_CONCURRENCY, toRun.length) }, () => worker())
  )
  return guardResults
}

async function runGate(argv) {
  const root = path.resolve(import.meta.dirname, '..', '..', '..')
  const brief = argv.includes('--brief')
  argv = argv.filter((a) => a !== '--brief')
  const focus = argv.includes('--focus')
  const reuse = argv.includes('--reuse')
  if (
    (focus || reuse) &&
    ((focus && reuse) || argv.some((a) => !/^--(focus$|reuse$|tests=)/.test(a)))
  ) {
    throw new Error('Use --focus or --reuse only with --tests')
  }
  const options = parseGateArgs(argv.filter((a) => a !== '--focus' && a !== '--reuse'))
  const startedAt = performance.now()
  let existingFiles
  let allChangedFiles
  if (options.files.length > 0) {
    allChangedFiles = [
      ...new Set(options.files.map((item) => normalizeRel(item, root)).filter(Boolean))
    ]
    existingFiles = allChangedFiles.filter((file) => existsSync(path.join(root, file)))
  } else {
    const gitChanges = collectGitChanges(root)
    existingFiles = gitChanges.existing
    allChangedFiles = gitChanges.all
  }

  // Capture repo fingerprint before any step runs to detect concurrent edits during the gate.
  const computeRepoFp = await loadComputeRepoFingerprint(root)
  const startFp = computeRepoFp(root)

  if (!options.harness && !options.compliance && requiresComplianceForRisk(allChangedFiles)) {
    options.compliance = true
  }

  const results = []
  const skip = (name, detail) => results.push({ name, status: 'SKIP', elapsedSec: '0.0', detail })
  const record = (name, run, detail) => results.push(toStep(name, run, detail))
  const runOxc = (bin, args) => {
    const cli = resolveOxcCliInvocation(bin, bin, root)
    return runSubprocess(cli.command, [...cli.prefixArgs, ...args], root)
  }
  const runVitest = (targets) => {
    if (targets.length === 0) {
      skip('vitest', 'no matching unit tests')
      return
    }
    const vitestArgs = ['run', '--maxWorkers=1', '-c', 'config/vitest.config.ts', ...targets]
    const dir = mkdtempSync(path.join(tmpdir(), 'coco-vitest-'))
    const report = path.join(dir, 'results.json')
    try {
      const run = runOxc('vitest', [
        ...vitestArgs,
        '--reporter=default',
        '--reporter=json',
        `--outputFile.json=${report}`
      ])
      let suites = []
      if (run.ok || existsSync(report)) {
        try {
          const data = JSON.parse(readFileSync(report, 'utf8'))
          suites = data.testResults.map((r) => ({
            file: normalizeRel(r.name, root),
            passed: r.assertionResults.filter((a) => a.status === 'passed').length,
            skipped: r.assertionResults.filter((a) => !['passed', 'failed'].includes(a.status))
              .length,
            failed: r.assertionResults.filter((a) => a.status === 'failed').length,
            failures: r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName)
          }))
          if (!suites.length) {
            throw new Error('未执行测试')
          }
        } catch (err) {
          run.ok = false
          run.output += `\nVitest 验收报告异常 ${err.message}`
        }
      }
      record('vitest', run, `${targets.length} targets`)
      results.at(-1).suites = suites
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  const runHookTests = () => {
    const hooksDir = path.join(root, '.agents', 'hooks')
    const hookTests = existsSync(hooksDir)
      ? readdirSync(hooksDir)
          .filter((name) => name.endsWith('.test.mjs'))
          .sort()
          .map((name) => path.join(hooksDir, name))
      : []
    if (hookTests.length === 0) {
      skip('hook-tests', 'no hook test files')
      return
    }
    const run = runSubprocess(process.execPath, ['--test', ...hookTests], root)
    record('hook-tests', run, `${run.elapsedSec}s, ${hookTests.length} files`)
  }

  const reuseModulePath = path.join(root, 'config', 'scripts', 'preflight', 'coco-gate-reuse.mjs')
  const cache =
    (focus || reuse) && isInternalDevRepo(root) && existsSync(reuseModulePath)
      ? await import('./coco-gate-reuse.mjs')
      : null
  const plan = cache?.planGate(root, allChangedFiles, options, startFp, discoverSiblingTests)
  const hit = Boolean(reuse && plan?.hit)
  if (focus && plan) {
    runVitest(await plan.diagnostic())
    plan.finish(results, startedAt, formatGateReport, computeRepoFp)
    return
  }
  if (hit) {
    results.push(...plan.steps)
  } else if (options.harness) {
    runHookTests()
    runVitest(['config/scripts/preflight/coco-silent-gate.test.mjs'])
  } else {
    const local = existingFiles.filter((f) => !f.startsWith('cloud/'))
    const formattable = local.filter((f) => FORMATTABLE_EXT.test(f))
    const lintable = local.filter((f) => LINTABLE_EXT.test(f))
    const rendererLintable = lintable.filter((f) => f.startsWith('src/renderer/'))

    // 1. oxfmt --check
    if (formattable.length === 0) {
      skip('oxfmt', 'no formattable files')
    } else {
      const run = runOxc('oxfmt', ['--check', '--no-error-on-unmatched-pattern', ...formattable])
      record('oxfmt', run, `${run.elapsedSec}s, ${formattable.length} files`)
    }

    // 2. oxlint (+ JS plugins aligned with lint-staged)
    if (lintable.length === 0) {
      skip('oxlint', 'no js/ts files')
      skip('oxlint-js', 'no js/ts files')
    } else {
      const run = runOxc('oxlint', ['--no-error-on-unmatched-pattern', ...lintable])
      record('oxlint', run, `${run.elapsedSec}s, ${lintable.length} files`)
      if (run.ok) {
        const jsArgs = [
          '--config',
          'config/oxlint-js-plugins.json',
          '--no-error-on-unmatched-pattern'
        ]
        const jsRun = runOxc('oxlint', [...jsArgs, ...lintable])
        record('oxlint-js', jsRun, `${jsRun.elapsedSec}s, ${lintable.length} files`)
      } else {
        skip('oxlint-js', 'skipped after oxlint failure')
      }
    }

    // 3. design-system lint (renderer changes only)
    if (rendererLintable.length === 0) {
      skip('design-system', 'no renderer js/ts changed')
    } else {
      const dsArgs = ['-c', 'config/oxlint-design-system.json', '--no-error-on-unmatched-pattern']
      const run = runOxc('oxlint', [...dsArgs, ...rendererLintable])
      record('design-system', run, `${run.elapsedSec}s, ${rendererLintable.length} files`)
    }

    // Fast failure is never a receipt for acceptance. Full checks still collect all diagnostics.
    if (!options.full && results.some((s) => s.status === 'FAIL')) {
      for (const name of ['typecheck', 'vitest', 'hook-tests', 'coco-guards']) {
        skip(name, 'blocked by static errors; rerun after fixing')
      }
    } else {
      const tcProjects = planTypecheckProjects(options.typecheck, allChangedFiles)
      if (tcProjects.length === 0) {
        skip('typecheck', `mode=${options.typecheck}, no ts scope`)
      } else {
        const tcStarted = performance.now()
        const tcRuns = []
        const labels = []
        const hasAll = tcProjects.includes('ALL')
        const specificProjects = hasAll ? [] : tcProjects.filter((p) => p !== 'E2E')
        if (hasAll || specificProjects.length > 0) {
          const tcScript = path.join(
            root,
            'config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs'
          )
          const tcArgs = hasAll
            ? [tcScript]
            : [tcScript, ...specificProjects.map((p) => `--project=${p}`)]
          tcRuns.push(runSubprocess(process.execPath, tcArgs, root))
          labels.push(
            hasAll ? 'all projects' : specificProjects.map((p) => path.basename(p)).join('+')
          )
        }
        if (tcProjects.includes('E2E')) {
          const e2eScript = path.join(
            root,
            'config/scripts/typecheck/e2e-admission/run-e2e-typecheck.mjs'
          )
          tcRuns.push(runSubprocess(process.execPath, [e2eScript], root))
          labels.push('e2e')
        }
        const elapsedSec = ((performance.now() - tcStarted) / 1000).toFixed(1)
        const combined = {
          ok: tcRuns.every((r) => r.ok),
          elapsedSec,
          output: tcRuns
            .map((r) => r.output)
            .filter(Boolean)
            .join('\n')
        }
        record('typecheck', combined, `${elapsedSec}s, ${labels.join('+')}`)
        results.at(-1).projects = tcProjects
      }

      // 5. targeted vitest (--maxWorkers=1 to avoid host overload)
      runVitest(discoverSiblingTests(allChangedFiles, root, options.tests))

      // 6. hook tests (node --test on .agents/hooks/*.test.mjs)
      if (options.full || allChangedFiles.some((file) => file.startsWith('.agents/hooks/'))) {
        runHookTests()
      } else {
        skip('hook-tests', 'no .agents/hooks changes')
      }

      // 7. curated Coco engineering guards (scoped by changed paths, bounded concurrency)
      if (!options.guards) {
        skip('coco-guards', 'pass --guards or --full')
      } else {
        results.push(...(await runCuratedGuards(root, allChangedFiles, options)))
      }
    }
  }
  // 8. compliance check (enabled with --compliance, --online, --full, --harness, or risk map)
  if (!options.compliance) {
    skip('compliance', 'pass --compliance or --full')
  } else {
    const compScript = path.join(root, 'config/scripts/compliance/coco-compliance-check.mjs')
    const useOnline = options.online && !options.harness
    const compArgs = useOnline ? [compScript, '--online'] : [compScript]
    const run = runSubprocess(process.execPath, compArgs, root)
    record('compliance', run, `${run.elapsedSec}s, ${useOnline ? 'online' : 'offline'}`)
  }

  // 9. strict memory budget & link hygiene (worktree-aware via git-common-dir)
  if (!options.memory) {
    skip('memory', '--no-memory')
  } else {
    const memScript = resolveMemoryScriptPath(root)
    if (!memScript) {
      if (isInternalDevRepo(root)) {
        const msg = 'compact-memory.mjs not found'
        results.push({
          name: 'memory',
          status: 'FAIL',
          elapsedSec: '0.0',
          detail: msg,
          output: msg
        })
      } else {
        skip('memory', 'public repo (no internal memory)')
      }
    } else {
      const run = runSubprocess(
        process.execPath,
        [memScript, '--check', '--strict', '--root', root],
        root
      )
      record('memory', run, `${run.elapsedSec}s, strict`)
    }
  }

  const endFp = computeRepoFp(root)
  if (!startFp || !endFp || startFp !== endFp) {
    const detail = !startFp || !endFp ? 'fingerprint unavailable' : 'repo changed during gate run'
    results.push({
      name: 'fingerprint',
      status: 'FAIL',
      elapsedSec: '0.0',
      detail,
      output: `${detail} (start=${startFp || 'null'}, end=${endFp || 'null'})`
    })
  }

  const stable = plan?.stable()
  if (hit && !stable) {
    throw new Error('Gate evidence changed, retry without --reuse')
  }
  const totalElapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1)
  const gitAllFiles = options.files.length > 0 ? collectGitChanges(root).all : allChangedFiles
  const receiptMode = resolveReceiptMode(options, allChangedFiles, gitAllFiles)
  const report = formatGateReport(
    receiptMode,
    allChangedFiles.length,
    totalElapsedSec,
    results,
    options.maxErrLines
  )
  const hasFailure = results.some((step) => step.status === 'FAIL')
  console.log(brief && !hasFailure ? report.split('\n')[0] : report)
  if (hit && !hasFailure) {
    process.stdout.write(`[REUSED] ${plan.at}\n`)
    return
  }
  const exitCode = hasFailure ? 1 : 0
  if (isInternalDevRepo(root)) {
    if (!existsSync(path.join(root, '.agents', 'hooks'))) {
      throw new Error(
        'Internal dev repo is missing required .agents/hooks directory for gate receipt'
      )
    }
    const receipt = writeGateReceipt(root, {
      seal: stable ? plan.seal : undefined,
      mode: receiptMode,
      repoFingerprint: endFp || null,
      passed: !hasFailure,
      exitCode,
      totalElapsedSec,
      steps: results
    })
    process.exitCode = receipt.passed ? 0 : exitCode || 1
  } else {
    process.exitCode = exitCode
  }
}

const isMainModule =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href

if (isMainModule) {
  // Impact analysis imports this module back for sibling discovery.
  runGate(process.argv.slice(2)).catch((error) => {
    process.stderr.write(
      `[COCO-GATE] ERROR: ${error instanceof Error ? error.message : String(error)}\n`
    )
    process.exitCode = 1
  })
}
