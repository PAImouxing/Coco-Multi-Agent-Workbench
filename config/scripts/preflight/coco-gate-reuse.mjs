import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'

const hash = (value) => createHash('sha256').update(value).digest('hex')
const digest = (value) => hash(JSON.stringify(value))

export function stamp(root, files, targets, options, fp) {
  try {
    const read = (f) => fs.readFileSync(path.join(root, f))
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
    const statePath = path.join(root, '.agents/hooks/.relay-state.json')
    const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : {}
    const slice = state.currentSlice
    if (
      !fp ||
      state.activeDesktopTasks?.length ||
      state.blocker ||
      [...options.tests, ...(slice?.tests || [])].some((t) => !targets.includes(t))
    ) {
      return null
    }
    const tools = [
      'pnpm-lock.yaml',
      'package.json',
      'node_modules/.modules.yaml',
      ...[
        'typescript',
        'vitest',
        'oxfmt',
        'oxlint',
        ...fs
          .readdirSync(path.join(root, 'node_modules/@typescript'))
          .map((n) => `@typescript/${n}`)
      ].map((n) => `node_modules/${n}/package.json`)
    ]
    const manifest = Object.fromEntries(
      [...new Set([...files, ...targets])]
        .sort()
        .map((f) => [f, fs.existsSync(path.join(root, f)) ? hash(read(f)) : null])
    )
    const identity = digest([
      root,
      head,
      process.version,
      process.execPath,
      process.platform,
      process.arch,
      tools.map((f) => hash(read(f))),
      Object.entries(process.env)
        .filter(([name]) => name !== 'CODEX_TOOL_CALL_ID')
        .sort(([a], [b]) => a.localeCompare(b))
    ])
    const key = digest([
      identity,
      fp,
      manifest,
      targets,
      options,
      state.reviewSession,
      slice,
      state.stages?.find((s) => s.status === 'in_progress')?.pending
    ])
    return { identity, manifest, key }
  } catch {
    return null
  }
}

export function readPrior(root) {
  try {
    const r = JSON.parse(
      fs.readFileSync(path.join(root, '.agents/hooks/.gate-receipt.json'), 'utf8')
    )
    const { seal, ...data } = r.reuse
    if (
      r.mode === 'changed' &&
      r.workDir === root &&
      r.passed === true &&
      r.exitCode === 0 &&
      r.repoFingerprint &&
      seal === digest({ ...r, reuse: data })
    ) {
      return r
    }
  } catch {
    /* optional evidence */
  }
  return null
}

export function sealReceipt(receipt, data) {
  return { ...data, seal: digest({ ...receipt, reuse: data }) }
}

export function canReuse(prior, current, targets, fp, now = Date.now()) {
  const age = now - Date.parse(prior?.createdAt)
  if (
    !current ||
    current.key !== prior?.reuse?.key ||
    prior.repoFingerprint !== fp ||
    !(age >= 0 && age < 600000) ||
    !prior.steps?.length ||
    prior.steps.some((s) => !['PASS', 'SKIP'].includes(s.status))
  ) {
    return false
  }
  const vitest = prior.steps.find((s) => s.name === 'vitest')
  return (
    targets.length > 0 &&
    vitest?.status === 'PASS' &&
    targets.every((t) =>
      vitest.suites?.some((s) => s.file === t && s.passed > 0 && !s.failed && s.skipped === 0)
    ) &&
    vitest.suites.every((s) => s.passed > 0 && s.failed === 0 && s.skipped === 0)
  )
}

export async function focused(root, prior, current, targets, explicit, discover) {
  try {
    const old = prior?.reuse
    if (!current || current.identity !== old?.identity) {
      return targets
    }
    const delta = [
      ...new Set([...Object.keys(old.manifest), ...Object.keys(current.manifest)])
    ].filter((f) => current.manifest[f] !== old.manifest[f])
    if (
      !delta.length ||
      delta.some((f) => !current.manifest[f] || !/^src\/.*\.[cm]?[jt]sx?$/.test(f))
    ) {
      return targets
    }
    const { analyze } = await import('./coco-impact.mjs')
    const info = analyze(root, delta)
    if (info.partial || info.searchIssue || info.missing?.length) {
      return targets
    }
    const tests = discover(delta, root, [...explicit, ...info.required, ...info.recommended])
    if (tests.length) {
      return tests
    }
  } catch {
    /* unknown impact */
  }
  return targets
}

export function planGate(root, files, options, fp, discover) {
  const targets = discover(files, root, options.tests)
  const snapshot = () => stamp(root, files, targets, options, fp)
  const initial = snapshot()
  const prior = readPrior(root)
  const hit = canReuse(prior, initial, targets, fp)
  return {
    hit,
    at: prior?.createdAt,
    steps: hit
      ? prior.steps
          .filter((s) => !['memory', 'compliance'].includes(s.name))
          .map((s) => ({ ...s, elapsedSec: '0.0', detail: 'prior receipt' }))
      : [],
    stable: () =>
      initial &&
      initial.key === snapshot()?.key &&
      (!hit || readPrior(root)?.createdAt === prior.createdAt),
    seal: (r) => sealReceipt(r, initial),
    finish(results, startedAt, formatGateReport, computeRepoFp) {
      const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1)
      const report = formatGateReport(
        'explicit',
        files.length,
        elapsed,
        results,
        options.maxErrLines
      )
      process.stdout.write(`[FOCUS ONLY] ${report}\n`)
      process.exitCode =
        results.some((s) => s.status !== 'PASS') || !fp || computeRepoFp(root) !== fp ? 1 : 0
    },
    async diagnostic() {
      const tests = await focused(root, prior, initial, targets, options.tests, discover)
      if (!tests.length) {
        throw new Error('No diagnostic tests found')
      }
      return tests
    }
  }
}
