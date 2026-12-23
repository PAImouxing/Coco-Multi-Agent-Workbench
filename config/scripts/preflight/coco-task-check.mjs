// Fast feedback only. Never writes gate or review receipts.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolveOxcCliInvocation } from '../tool-invocation/oxc-cli-invocation.mjs'

const root = fs.realpathSync(fileURLToPath(new URL('../../../', import.meta.url)))
function ensure(ok, reason) {
  if (!ok) {
    throw new Error(reason)
  }
}
function file(f) {
  ensure(
    typeof f === 'string' &&
      /^[.\w\u0080-\uffff][\w\u0080-\uffff. /@()+-]*$/.test(f) &&
      !f.split('/').includes('..'),
    'invalid path'
  )
  const full = path.join(root, f)
  ensure(
    path.relative(full, fs.realpathSync(full)) === '' && fs.statSync(full).isFile(),
    'not a regular project file'
  )
  return f
}
function load(f) {
  return JSON.parse(fs.readFileSync(path.join(root, file(f)), 'utf8'))
}
// This deadline is shared by every check in the turn, including retries.
export function checkBudget(deadline, now = Date.now()) {
  ensure(Number.isSafeInteger(deadline), 'missing turn deadline: report UNVERIFIED')
  const available = Math.min(150000, deadline - now - 60000)
  ensure(available >= 3000, 'reserve time for delivery: report UNVERIFIED')
  return available
}
function run(deadline, name, bin, args) {
  const cli = resolveOxcCliInvocation(bin, bin, root)
  const result = spawnSync(cli.command, [...cli.prefixArgs, ...args], {
    cwd: root,
    timeout: checkBudget(deadline),
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024
  })
  ensure(result.error?.code !== 'ETIMEDOUT', `${name} timed out: report UNVERIFIED`)
  if (result.error) {
    throw result.error
  }
  if (result.status !== 0) {
    const detail = [result.stdout, result.stderr].join('\n').trim().slice(0, 1800)
    throw new Error(`${name} exit=${result.status}\n${detail}`)
  }
  console.log(name, 'PASS')
}
function main() {
  const [id, flag, ...other] = process.argv.slice(2)
  ensure(
    !other.length && (!flag || flag === '--format') && /^[\w-]+$/.test(id || ''),
    'check:task -- <task_id> [--format]'
  )
  const state = load('.agents/hooks/.relay-state.json')
  const s = state.currentSlice
  ensure(
    state.enabled &&
      state.managedSlices &&
      state.phase === 'implementing' &&
      state.runControl === 'running' &&
      !state.blocker &&
      s?.tasks.includes(id) &&
      state.activeDesktopTasks.some((t) => t.taskId === id),
    'no active task or relay paused'
  )
  const scope = load(`.gemini-task/${id}/scope.json`)
  ensure(
    Array.isArray(scope.files) &&
      scope.files.length &&
      scope.files.every((f) => s.files.includes(f)),
    'scope mismatch'
  )
  // Keep the per-invocation cap even when the owning watcher renews the turn.
  const stop = Date.now() + 150000
  function runStep(name, bin, args) {
    const current = load(`.gemini-task/${id}/scope.json`)
    ensure(JSON.stringify(current.files) === JSON.stringify(scope.files), 'scope changed')
    ensure(!current.closing, '收尾：立即保存已完成项并交卷，缺项 report UNVERIFIED')
    const deadline = Math.min(current.deadlineMs, stop + 60000)
    checkBudget(deadline)
    const marker = path.join(root, '.gemini-task', id, 'check-progress.json')
    const tmp = `${marker}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify({ name, started: Date.now() }), { flag: 'wx' })
    fs.renameSync(tmp, marker)
    run(deadline, name, bin, args)
  }
  checkBudget(scope.deadlineMs)
  const files = scope.files.map(file)
  const tests = s.tests.map(file)
  const fmt = files.filter((f) => /\.(?:[cm]?[jt]sx?|json|css|mdx?|ya?ml)$/i.test(f))
  const lint = files.filter((f) => /\.[cm]?[jt]sx?$/i.test(f))
  ensure(fmt.length || tests.length, 'no supported checks; report UNVERIFIED')
  if (fmt.length) {
    if (flag) {
      runStep('format', 'oxfmt', ['--write', ...fmt])
    }
    runStep('format-check', 'oxfmt', ['--check', ...fmt])
  }
  if (lint.length) {
    runStep('lint', 'oxlint', ['-c', '.oxlintrc.json', ...lint])
  }
  if (tests.length) {
    runStep('tests', 'vitest', ['run', '--maxWorkers=1', '-c', 'config/vitest.config.ts', ...tests])
  }
  const latest = load(`.gemini-task/${id}/scope.json`)
  if (latest.closing || latest.deadlineMs - Date.now() <= 90000) {
    console.log('收尾：立即保存并交卷，未验列缺项，禁止继续开工。')
  }
  console.log('Type checks required at host gate:coco')
  console.log(
    `TASK CHECK PASS ${s.id}: ${files.length} files, ${tests.length} test targets. Host gate still required.`
  )
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    main()
  } catch (error) {
    console.error('TASK CHECK FAILED:', error.message)
    console.error('先保存进度。临近截止立即交卷，未验 UNVERIFIED，失败未修 BLOCKED。')
    process.exitCode = 1
  }
}
