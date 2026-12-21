// Read-only compliance gate for the Coco red lines that can be verified without a human.
// Judgment-only rules (real-agent test ban, ToS behavior, prototype-first flow) stay in README.md.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..')
const RELEASE_REPO = 'PAImouxing/Coco-Releases'

const flags = new Set(process.argv.slice(2))
const strict = flags.has('--strict')
const asJson = flags.has('--json')
const withOnline = flags.has('--online')
const showHelp = flags.has('--help')

const abs = (rel) => path.join(REPO_ROOT, rel)
const IS_INTERNAL_DEV_REPO = existsSync(abs('.agents/hooks')) || existsSync(abs('AGENTS.md'))

function readText(rel) {
  try {
    return readFileSync(abs(rel), 'utf8')
  } catch {
    return null
  }
}

function gitRaw(args) {
  try {
    return execFileSync('git', args, {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    })
  } catch {
    return null
  }
}

function gitOut(args) {
  return gitRaw(args)?.trim() ?? null
}

const walkSkipDirs = new Set(['node_modules', '.git', 'dist', 'out', '.cache'])

function walkFiles(root, onFile) {
  const stack = [root]
  while (stack.length > 0) {
    const current = stack.pop()
    let entries
    try {
      entries = readdirSync(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) {
        if (!walkSkipDirs.has(entry.name)) {
          stack.push(full)
        }
      } else if (entry.isFile()) {
        onFile(full)
      }
    }
  }
}

const SECRET_PATTERNS = [
  /sk-[A-Za-z0-9]{20,}/,
  /ghp_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/
]

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.md',
  '.yml',
  '.yaml',
  '.css',
  '.html',
  '.bat',
  '.ps1',
  '.sh',
  '.txt',
  '.toml'
])

const checks = [
  {
    id: 'handoff.size',
    severity: 'fail',
    enabled: IS_INTERNAL_DEV_REPO,
    run() {
      if (!existsSync(abs('HANDOFF.md'))) {
        return { ok: false, detail: 'HANDOFF.md 缺失' }
      }
      const size = statSync(abs('HANDOFF.md')).size
      // 用户明确取消 HANDOFF.md 体积上限，仅校验存在且非空并展示字节数
      return { ok: size > 0, detail: `${size} B（无体积上限）` }
    }
  },
  {
    id: 'version.consistency',
    severity: 'fail',
    run() {
      const pkg = JSON.parse(readText('package.json'))
      const version = pkg.version
      const issues = []
      const top = readText('CHANGELOG.md')?.match(/^##\s*v?([0-9]+\.[0-9]+\.[0-9]+)/m)?.[1]
      if (top !== version) {
        issues.push(`CHANGELOG 顶部 ${top ?? '未找到'} ≠ package.json ${version}`)
      }
      if (IS_INTERNAL_DEV_REPO && !readText('HANDOFF.md')?.includes(`v${version}`)) {
        issues.push(`HANDOFF 未提及 v${version}`)
      }
      const escapedVersion = version.replaceAll('.', '\\.')
      const downloadLinkRe = new RegExp(`<ins>[^<]*v${escapedVersion}[^<]*</ins>`)
      for (const readmePath of ['README.md', 'docs/readme/README.zh-CN.md']) {
        const readme = readText(readmePath)
        if (!readme) {
          issues.push(`缺少 ${readmePath}`)
          continue
        }
        if (!readme.includes(`release-v${version}`)) {
          issues.push(`${readmePath} Release 徽标未同步至 release-v${version}`)
        }
        if (!downloadLinkRe.test(readme)) {
          issues.push(`${readmePath} 下载链接文案未同步至 v${version}`)
        }
      }
      const yml = readText('dist/latest.yml')
      if (yml) {
        const ymlVersion = yml.match(/^version:\s*([0-9]+\.[0-9]+\.[0-9]+)/m)?.[1]
        if (ymlVersion !== version) {
          issues.push(`dist/latest.yml ${ymlVersion} ≠ ${version}`)
        }
        const ymlSize = yml.match(/^\s{2}size:\s*([0-9]+)/m)?.[1]
        const exe = abs('dist/coco-windows-setup.exe')
        if (ymlSize && existsSync(exe) && String(statSync(exe).size) !== ymlSize) {
          issues.push(`安装包大小 ${statSync(exe).size} ≠ latest.yml ${ymlSize}`)
        }
      }
      return { ok: issues.length === 0, detail: issues.join('；') || `v${version}` }
    }
  },
  {
    id: 'handoff.commit',
    severity: 'warn',
    enabled: IS_INTERNAL_DEV_REPO,
    run() {
      const head = gitOut(['rev-parse', 'HEAD']) ?? ''
      const recorded = readText('HANDOFF.md')?.match(/[0-9a-f]{7,40}/)?.[0]
      if (!head) {
        return { ok: false, detail: '无法读取 HEAD（git 不可用？）' }
      }
      if (!recorded) {
        return { ok: false, detail: 'HANDOFF 未记录提交哈希' }
      }
      const shorter = recorded.length <= head.length ? recorded : head
      const aligned = head.startsWith(shorter) || recorded.startsWith(head)
      const headShort = head.slice(0, 12)
      return { ok: aligned, detail: `HANDOFF ${recorded} / HEAD ${headShort}` }
    }
  },
  {
    id: 'dev.profile',
    severity: 'fail',
    run() {
      const ignoreRule = gitOut(['check-ignore', '-v', '.coco-dev-profile'])
      const tracked = (gitOut(['ls-files', '.coco-dev-profile']) ?? '') !== ''
      const exists = existsSync(abs('.coco-dev-profile'))
      const issues = []
      if (ignoreRule === null) {
        issues.push('.coco-dev-profile 未被 git 忽略（建议写入 .gitignore）')
      } else if (ignoreRule.includes('info/exclude')) {
        issues.push(
          '仅由 .git/info/exclude 忽略（本地私有，换机器或重克隆即失效，建议写入 .gitignore）'
        )
      }
      if (tracked) {
        issues.push('.coco-dev-profile 被 git 跟踪')
      }
      const tail = exists ? '目录存在' : '目录暂不存在'
      if (issues.length === 0) {
        return { ok: true, detail: `已忽略，${tail}` }
      }
      return {
        ok: false,
        severity: tracked ? 'fail' : 'warn',
        detail: issues.join('；')
      }
    }
  },
  {
    id: 'dev.launch-env',
    severity: 'fail',
    enabled: IS_INTERNAL_DEV_REPO,
    run() {
      const bat = readText('启动Coco.bat')
      if (bat === null) {
        return { ok: false, detail: '启动Coco.bat 缺失' }
      }
      const issues = []
      if (!/--user-data-dir\s*=\s*"?[^"\r\n]*\.coco-dev-profile/.test(bat)) {
        issues.push('缺少 --user-data-dir=.coco-dev-profile')
      }
      if (!/ORCA_BACKGROUND_LAUNCH\s*=\s*1/i.test(bat)) {
        issues.push('缺少 ORCA_BACKGROUND_LAUNCH=1')
      }
      return { ok: issues.length === 0, detail: issues.join('；') || '隔离参数齐备' }
    }
  },
  {
    id: 'orca.isolation',
    severity: 'fail',
    run() {
      const surfaces = new Set([
        'package.json',
        '启动Coco.bat',
        'config/electron-builder.config.cjs'
      ])
      const scanExt = new Set(['.mjs', '.cjs', '.js', '.ts', '.ps1', '.bat', '.sh', '.json'])
      for (const dir of ['.agents/hooks', 'config/scripts']) {
        const fullDir = abs(dir)
        if (!existsSync(fullDir)) {
          continue
        }
        walkFiles(fullDir, (file) => {
          const rel = path.relative(REPO_ROOT, file).replaceAll('\\', '/')
          if (
            rel === 'config/scripts/compliance/coco-compliance-check.mjs' ||
            /\.test\.[^/]+$/i.test(rel) ||
            !scanExt.has(path.extname(rel).toLowerCase())
          ) {
            return
          }
          surfaces.add(rel)
        })
      }
      const destructive =
        /(remove-item|stop-process|copy-item|move-item|set-content|taskkill|rm\s+-rf|del\s+)/i
      const orcaPath = /(programs[\\/]+orca|%appdata%[\\/]+orca|appdata[\\/]+orca)/i
      const commentLine = /^\s*(?:\/\/|\*|#)/
      const regexConstLine = /^\s*(?:export\s+)?const\s+\w+\s*=\s*\//
      const hits = []
      for (const rel of surfaces) {
        const text = readText(rel)
        if (!text) {
          continue
        }
        for (const line of text.split(/\r?\n/)) {
          if (commentLine.test(line) || regexConstLine.test(line)) {
            continue
          }
          if (destructive.test(line) && orcaPath.test(line)) {
            hits.push(rel)
            break
          }
        }
      }
      const builder = readText('config/electron-builder.config.cjs') ?? ''
      const issues = hits.map((rel) => `疑似对正式版 Orca 执行破坏性命令：${rel}`)
      if (!/name:\s*'coco'/.test(builder)) {
        issues.push("打包身份未锁定 name: 'coco'（用户数据可能回落 %APPDATA%\\Orca）")
      }
      const detail = issues.join('；') || "未发现破坏性命令，打包身份为 name: 'coco'"
      return { ok: issues.length === 0, detail }
    }
  },
  {
    id: 'hooks.no-verify',
    severity: 'fail',
    run() {
      const targets = ['package.json', '.husky', 'config/scripts/preflight', 'config/scripts/git']
      const hits = []
      for (const rel of targets) {
        const full = abs(rel)
        if (!existsSync(full)) {
          continue
        }
        const scan = (file) => {
          try {
            if (statSync(file).size > 2 * 1024 * 1024) {
              return
            }
            if (readFileSync(file, 'utf8').includes('--no-verify')) {
              hits.push(path.relative(REPO_ROOT, file))
            }
          } catch {}
        }
        if (statSync(full).isFile()) {
          scan(full)
        } else {
          walkFiles(full, scan)
        }
      }
      return { ok: hits.length === 0, detail: hits.join('；') || '未发现 --no-verify' }
    }
  },
  {
    id: 'secrets.changed',
    severity: 'fail',
    run() {
      const status = gitRaw([
        '-c',
        'core.quotePath=false',
        'status',
        '--porcelain=v1',
        '-z',
        '-uall'
      ])
      if (status === null) {
        return { ok: false, detail: '无法读取 git 状态（Fail-Closed）' }
      }
      const tokens = status.split('\0')
      const entries = []
      for (let i = 0; i < tokens.length; i += 1) {
        const token = tokens[i]
        if (!token || token.length < 4) {
          continue
        }
        const code = token.slice(0, 2)
        const target = token.slice(3)
        if (code[0] === 'R' || code[0] === 'C') {
          i += 1
        }
        if (code.includes('D') || !target) {
          continue
        }
        entries.push(target)
      }
      const files = []
      for (const rel of entries) {
        const full = abs(rel)
        if (!existsSync(full)) {
          continue
        }
        if (statSync(full).isDirectory()) {
          walkFiles(full, (file) =>
            files.push(path.relative(REPO_ROOT, file).replaceAll('\\', '/'))
          )
        } else {
          files.push(rel.replaceAll('\\', '/'))
        }
      }
      const changed = files
        .filter((rel) => !rel.startsWith('config/scripts/compliance/'))
        .filter((rel) => TEXT_EXTENSIONS.has(path.extname(rel).toLowerCase()))
      const hits = []
      for (const rel of changed) {
        const full = abs(rel)
        if (!existsSync(full)) {
          continue
        }
        try {
          if (statSync(full).size > 2 * 1024 * 1024) {
            continue
          }
          const text = readFileSync(full, 'utf8')
          if (SECRET_PATTERNS.some((pattern) => pattern.test(text))) {
            hits.push(rel)
          }
        } catch {}
      }
      return {
        ok: hits.length === 0,
        detail:
          hits.length === 0 ? `${changed.length} 个变更文件已扫描` : `疑似密钥：${hits.join('；')}`
      }
    }
  },
  {
    id: 'worktree.clean',
    severity: 'warn',
    run() {
      const status = gitOut(['status', '--porcelain=v1'])
      if (status === null) {
        return { ok: false, detail: '无法读取 git 状态' }
      }
      const count = status.split(/\r?\n/).filter(Boolean).length
      return { ok: count === 0, detail: count === 0 ? '工作区干净' : `${count} 个未提交改动` }
    }
  },
  {
    id: 'stash.sentinel',
    severity: 'warn',
    enabled: IS_INTERNAL_DEV_REPO,
    run() {
      const stash = gitOut(['stash', 'list']) ?? ''
      const kept = stash.includes('dynamic-wallpaper')
      return {
        ok: kept,
        detail: kept ? '动态壁纸备份仍在 stash' : 'stash 中未见 dynamic-wallpaper 备份'
      }
    }
  },
  {
    id: 'release.online',
    severity: 'fail',
    enabled: withOnline,
    async run() {
      const pkg = JSON.parse(readText('package.json'))
      const version = pkg.version
      const response = await fetch(`https://api.github.com/repos/${RELEASE_REPO}/releases/latest`, {
        headers: { 'User-Agent': 'coco-compliance-check' },
        signal: AbortSignal.timeout(20000)
      })
      if (!response.ok) {
        return { ok: false, detail: `GitHub API ${response.status}` }
      }
      const release = await response.json()
      const issues = []
      if (release.tag_name !== `v${version}`) {
        issues.push(`Latest tag ${release.tag_name} ≠ v${version}`)
      }
      if (release.draft || release.prerelease) {
        issues.push('Latest 为 Draft/Prerelease')
      }
      const localYml = readText('dist/latest.yml')
      if (localYml) {
        const asset = (release.assets ?? []).find((item) => item.name === 'latest.yml')
        if (!asset) {
          issues.push('线上缺少 latest.yml')
        } else if (asset.state !== 'uploaded') {
          issues.push(`latest.yml 状态 ${asset.state}`)
        } else {
          const remoteUrl = asset.browser_download_url ?? asset.url
          const remoteText = await (
            await fetch(remoteUrl, { signal: AbortSignal.timeout(20000) })
          ).text()
          const localHash = createHash('sha256').update(localYml).digest('hex')
          const remoteHash = createHash('sha256').update(remoteText).digest('hex')
          if (localHash !== remoteHash) {
            issues.push('本地 latest.yml 与线上不一致')
          }
        }
      }
      return { ok: issues.length === 0, detail: issues.join('；') || `Latest v${version}` }
    }
  }
]

function printHelp() {
  console.log(`Coco 合规自检（只读，不启动客户端、不发送任何消息）
用法：node config/scripts/compliance/coco-compliance-check.mjs [--strict] [--json] [--online]
  --strict   WARN 也视为失败
  --json     输出机器可读 JSON
  --online   额外核对 GitHub 发布仓 Latest 与 latest.yml`)
}

async function main() {
  if (showHelp) {
    printHelp()
    return 0
  }
  const results = []
  for (const check of checks) {
    if (check.enabled === false) {
      continue
    }
    let outcome
    try {
      outcome = await check.run()
    } catch (error) {
      outcome = { ok: false, detail: `检查抛出异常：${error?.message ?? error}` }
    }
    const level = outcome.severity ?? check.severity
    results.push({
      id: check.id,
      severity: level,
      status: outcome.ok ? 'PASS' : level === 'fail' ? 'FAIL' : 'WARN',
      detail: outcome.detail
    })
  }
  const summary = {
    pass: results.filter((item) => item.status === 'PASS').length,
    warn: results.filter((item) => item.status === 'WARN').length,
    fail: results.filter((item) => item.status === 'FAIL').length
  }
  const exitCode = summary.fail > 0 || (strict && summary.warn > 0) ? 1 : 0
  if (asJson) {
    console.log(
      JSON.stringify(
        { repo: REPO_ROOT, strict, online: withOnline, results, summary, exitCode },
        null,
        2
      )
    )
    return exitCode
  }
  console.log(`Coco 合规自检（只读）仓库：${REPO_ROOT}`)
  for (const item of results) {
    console.log(`[${item.status}] ${item.id.padEnd(20)} ${item.detail}`)
  }
  console.log(
    `\n汇总：PASS ${summary.pass} / WARN ${summary.warn} / FAIL ${summary.fail} → 退出码 ${exitCode}`
  )
  return exitCode
}

process.exitCode = await main()
