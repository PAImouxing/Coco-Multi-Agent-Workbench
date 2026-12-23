// High-risk module to minimum regression test & curated guard mapping for Coco's silent preflight gate.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const SA = 'config/scripts/static-analysis'
const MAIN_SYNC_FS_SCRIPT = `${SA}/ratchets/runtime-lifecycle/check-main-sync-fs-ratchet.mjs`
const MAIN_SYNC_SPAWN_SCRIPT = `${SA}/process-boundaries/check-main-sync-spawn-ratchet.mjs`
const RECURRING_TIMER_SCRIPT = `${SA}/ratchets/runtime-lifecycle/check-recurring-timer-ratchet.mjs`
const WORKSPACE_READ_SCRIPT = `${SA}/ratchets/renderer-state/check-workspace-record-read-ratchet.mjs`

const makeGuard = (name, script, scopePrefixes) => ({ name, script, scopePrefixes })

// Curated Coco engineering guards kept from the repo's static checks; intentionally excludes
// upstream Orca branding/CI/mobile/legacy-baseline noise (localization, test-file-runners, etc.).
export const COCO_CURATED_GUARDS = [
  {
    name: 'changed-quality',
    script: 'config/scripts/preflight/changed-checks/check-changed-code-quality.mjs',
    requiresChangedFiles: true
  },
  makeGuard('main-sync-fs', MAIN_SYNC_FS_SCRIPT, [
    'src/main/',
    'src/shared/',
    'config/main-sync-fs-baseline.txt',
    MAIN_SYNC_FS_SCRIPT
  ]),
  makeGuard('main-sync-spawn', MAIN_SYNC_SPAWN_SCRIPT, [
    'src/main/',
    'src/shared/',
    'src/preload/',
    'config/main-sync-spawn-baseline.txt',
    MAIN_SYNC_SPAWN_SCRIPT
  ]),
  makeGuard('process-host', `${SA}/process-boundaries/check-process-host-imports.mjs`, [
    'src/',
    'config/',
    'tests/',
    'mobile/',
    'package.json'
  ]),
  makeGuard('recurring-timer', RECURRING_TIMER_SCRIPT, [
    'src/main/',
    'src/renderer/src/',
    'src/shared/',
    'src/cli/',
    'config/recurring-timer-baseline.txt',
    RECURRING_TIMER_SCRIPT
  ]),
  makeGuard('workspace-read', WORKSPACE_READ_SCRIPT, [
    'src/renderer/src/',
    'config/workspace-record-read-baseline.txt',
    WORKSPACE_READ_SCRIPT
  ])
]

export function shouldRunCuratedGuard(guard, changedFiles, allGuards = false) {
  if (guard.requiresChangedFiles && changedFiles.length === 0) {
    return { run: false, reason: 'no changed files' }
  }
  if (allGuards || !guard.scopePrefixes?.length) {
    return { run: true }
  }
  if (changedFiles.some((f) => guard.scopePrefixes.some((p) => f === p || f.startsWith(p)))) {
    return { run: true }
  }
  return { run: false, reason: 'no files in scope' }
}

export const RISK_TEST_MAPPINGS = [
  {
    id: 'updater',
    prefixes: ['src/main/updater/'],
    tests: [
      'src/main/updater/lifecycle/main-window-updater.test.ts',
      'src/main/updater/releases/updater-release-policy.test.ts'
    ]
  },
  {
    id: 'electron-builder',
    prefixes: [
      'config/electron-builder.config.cjs',
      'config/electron-builder',
      'config/scripts/desktop-distribution/'
    ],
    tests: [
      'src/shared/branding/coco-branding-surfaces.test.ts',
      'config/scripts/preflight/coco-silent-gate.test.mjs'
    ],
    requireCompliance: true
  },
  {
    id: 'coco-codex-shell',
    prefixes: ['src/renderer/src/components/coco-codex-shell/'],
    tests: [
      'src/renderer/src/components/coco-codex-shell/CocoFirstRun.test.tsx',
      'src/renderer/src/components/coco-codex-shell/coco-settings-shell.test.ts'
    ]
  },
  {
    id: 'agent-bridge',
    prefixes: [
      'src/main/gemini/',
      'src/preload/api/agent-accounts/gemini-desktop-bridge',
      'src/main/credentials/'
    ],
    tests: [
      'src/main/gemini/web/web-engine.test.ts',
      'src/main/gemini/web/web-health-probe.test.ts'
    ]
  }
]

function normalizePath(filePath) {
  return String(filePath || '')
    .replaceAll('\\', '/')
    .replace(/^\.\//, '')
}

function matchesRule(normalizedFiles, rule) {
  return normalizedFiles.some((file) =>
    rule.prefixes.some((prefix) => file === prefix || file.startsWith(prefix))
  )
}

export function discoverRiskMappedTests(changedFiles, root) {
  const normalized = (changedFiles || []).map(normalizePath).filter(Boolean)
  const targets = []
  const seen = new Set()
  for (const rule of RISK_TEST_MAPPINGS) {
    if (!matchesRule(normalized, rule)) {
      continue
    }
    for (const testRel of rule.tests) {
      if (seen.has(testRel)) {
        continue
      }
      if (existsSync(path.join(root, testRel))) {
        seen.add(testRel)
        targets.push(testRel)
      }
    }
  }
  return targets
}

export function requiresComplianceForRisk(changedFiles) {
  const normalized = (changedFiles || []).map(normalizePath).filter(Boolean)
  return RISK_TEST_MAPPINGS.some((rule) => rule.requireCompliance && matchesRule(normalized, rule))
}

const DEFAULT_MAX_ERR_LINES = 25
const TS_EXT = /\.[cm]?tsx?$/i
const NODE_TS_PREFIXES = ['src/main/', 'src/preload/', 'config/']
const TC_MODE_MAP = {
  none: [],
  all: ['ALL'],
  node: ['config/tsconfig.node.json'],
  web: ['config/tsconfig.tc.web.json']
}

export function parseGateArgs(argv) {
  const opts = {
    files: [],
    tests: [],
    typecheck: 'auto',
    full: false,
    harness: false,
    compliance: false,
    online: false,
    guards: false,
    allGuards: false,
    memory: true,
    maxErrLines: DEFAULT_MAX_ERR_LINES
  }
  let guardsExplicit = false
  const pushCsv = (dst, raw) =>
    dst.push(
      ...raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    )

  for (const arg of argv) {
    if (arg === '--') {
      continue
    }
    if (arg === '--full') {
      opts.full = true
      opts.compliance = true
      if (!guardsExplicit) {
        opts.guards = true
      }
    } else if (arg === '--harness') {
      opts.harness = true
      opts.compliance = true
    } else if (arg === '--compliance') {
      opts.compliance = true
    } else if (arg === '--online') {
      opts.compliance = true
      opts.online = true
    } else if (arg === '--guards') {
      opts.guards = true
      guardsExplicit = true
    } else if (arg === '--all-guards') {
      opts.allGuards = true
      opts.guards = true
      guardsExplicit = true
    } else if (arg === '--no-guards') {
      opts.guards = false
      guardsExplicit = true
    } else if (arg === '--no-memory') {
      opts.memory = false
    } else if (arg.startsWith('--files=')) {
      pushCsv(opts.files, arg.slice('--files='.length))
    } else if (arg.startsWith('--tests=')) {
      pushCsv(opts.tests, arg.slice('--tests='.length))
    } else if (arg.startsWith('--typecheck=')) {
      const mode = arg.slice('--typecheck='.length).trim().toLowerCase()
      if (!['auto', 'node', 'web', 'all', 'none'].includes(mode)) {
        throw new Error(`Invalid --typecheck mode "${mode}". Use auto|node|web|all|none.`)
      }
      opts.typecheck = mode
    } else if (arg.startsWith('--max-err-lines=')) {
      const parsed = Number.parseInt(arg.slice('--max-err-lines='.length), 10)
      if (!Number.isFinite(parsed) || parsed < 5 || parsed > 200) {
        throw new Error(`Invalid --max-err-lines value "${arg}". Expected integer 5..200.`)
      }
      opts.maxErrLines = parsed
    } else if (arg.startsWith('--')) {
      throw new Error(
        `Unknown option "${arg}". Supported: --full, --harness, --compliance, --online, --guards, --all-guards, --no-guards, --no-memory, --files=..., --tests=..., --typecheck=auto|node|web|all|none, --max-err-lines=N.`
      )
    } else if (arg.trim()) {
      opts.files.push(arg.trim())
    }
  }
  return opts
}

export function planTypecheckProjects(mode, changedFiles) {
  const needsE2e = changedFiles.some((file) => TS_EXT.test(file) && file.startsWith('tests/'))
  if (mode === 'all') {
    return needsE2e ? ['ALL', 'E2E'] : ['ALL']
  }
  if (TC_MODE_MAP[mode]) {
    return TC_MODE_MAP[mode]
  }
  let needsNode = false
  let needsWeb = false
  let needsCli = false
  for (const file of changedFiles) {
    if (!TS_EXT.test(file)) {
      continue
    }
    if (file.startsWith('src/renderer/')) {
      needsWeb = true
    } else if (file.startsWith('src/cli/')) {
      needsCli = true
    } else if (NODE_TS_PREFIXES.some((p) => file.startsWith(p))) {
      needsNode = true
    } else if (file.startsWith('src/shared/')) {
      needsNode = true
      needsWeb = true
    }
  }
  const projects = []
  if (needsNode && needsWeb) {
    projects.push('ALL')
  } else {
    if (needsNode) {
      projects.push('config/tsconfig.node.json')
    }
    if (needsWeb) {
      projects.push('config/tsconfig.tc.web.json')
    }
    if (needsCli) {
      projects.push('config/tsconfig.cli.json')
    }
  }
  if (needsE2e) {
    projects.push('E2E')
  }
  return projects
}

export function resolveReceiptMode(options, allChangedFiles, gitAllFiles = []) {
  if (options.harness) {
    return 'harness'
  }
  if (options.files.length > 0) {
    const covered = new Set(allChangedFiles)
    if (gitAllFiles.some((file) => !covered.has(file))) {
      return 'explicit'
    }
  }
  const hasCompleteTypecheck = options.typecheck === 'auto' || options.typecheck === 'all'
  if (options.full) {
    const isCompleteFull =
      Boolean(options.guards) &&
      Boolean(options.compliance) &&
      Boolean(options.memory) &&
      hasCompleteTypecheck
    return isCompleteFull ? 'full' : 'explicit'
  }
  return options.memory && hasCompleteTypecheck ? 'changed' : 'explicit'
}

export function isInternalDevRepo(root) {
  return existsSync(path.join(root, '.agents', 'hooks')) || existsSync(path.join(root, 'AGENTS.md'))
}

const RUNTIME_TRANSIENT_RE =
  /^\.agents\/hooks\/\.(?:gate-receipt|codex-review-receipt|state\.json|relay-state\.json|codex-ledger\.jsonl)|^\.gemini-task(?:\/|$)/i

export function computeFallbackRepoFingerprint(root) {
  try {
    const opts = {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe']
    }
    const s = spawnSync(
      'git',
      ['-c', 'core.quotePath=false', 'status', '--porcelain=v1', '-z', '-uall'],
      opts
    )
    const u = spawnSync('git', ['diff', '--binary'], opts)
    const c = spawnSync('git', ['diff', '--cached', '--binary'], opts)
    if (s.error || s.status !== 0 || u.error || u.status !== 0 || c.error || c.status !== 0) {
      return null
    }
    const statusEntries = (s.stdout || '').split('\0').filter((entry) => {
      if (!entry) {
        return false
      }
      const rel = entry.length >= 4 ? entry.slice(3).replaceAll('\\', '/').replace(/^\.\//, '') : ''
      return !RUNTIME_TRANSIENT_RE.test(rel)
    })
    const hash = createHash('sha256').update(
      `${statusEntries.join('\0')}\n---UNSTAGED---\n${u.stdout || ''}\n---STAGED---\n${c.stdout || ''}`
    )
    const untracked = statusEntries
      .filter((e) => e.startsWith('?? '))
      .map((e) => e.slice(3).replaceAll('\\', '/').replace(/^\.\//, ''))
      .filter((rel) => rel && !RUNTIME_TRANSIENT_RE.test(rel))
      .sort()
    for (const rel of untracked) {
      const abs = path.resolve(root, rel)
      hash.update(`\nUNTRACKED:${rel}\n`)
      hash.update(existsSync(abs) && statSync(abs).isFile() ? readFileSync(abs) : '__MISSING__')
    }
    return hash.digest('hex').slice(0, 16)
  } catch {
    return null
  }
}

export async function loadComputeRepoFingerprint(root) {
  if (!isInternalDevRepo(root)) {
    return computeFallbackRepoFingerprint
  }
  const helpersPath = path.join(root, '.agents', 'hooks', 'coco-hooks-helpers.mjs')
  if (!existsSync(helpersPath)) {
    throw new Error('Internal dev repo is missing required .agents/hooks/coco-hooks-helpers.mjs')
  }
  const mod = await import(pathToFileURL(helpersPath).href)
  if (typeof mod.computeRepoFingerprint !== 'function') {
    throw new Error(
      'Internal dev repo helper .agents/hooks/coco-hooks-helpers.mjs does not export computeRepoFingerprint'
    )
  }
  return mod.computeRepoFingerprint
}

// Advisory only: never replace the existing required gate selection.
export function discoverImpactTests(files, root) {
  const web = 'src/main/gemini/web/'
  if (
    !files.some(
      (f) =>
        normalizePath(f).startsWith(web) || normalizePath(f).startsWith('resources/gemini-web/')
    )
  ) {
    return []
  }
  return ['web-engine', 'web-health-probe', 'web-multimodal', 'web-reliability']
    .map((name) => `${web + name}.test.ts`)
    .filter((f) => existsSync(path.join(root, f)))
}
