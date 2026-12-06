import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import type { TeamGroupMemoryPaths } from '../../shared/orchestration/multi-model-team-groups'
import { isSkillInstalledAtTarget } from '../skills/marketplace/skill-marketplace-roots'

const SAFE_GROUP_ID_PATTERN = /^[a-z0-9][a-z0-9-_]{0,63}$/i

export type TeamGroupMemoryActionResult =
  | {
      ok: true
      paths: TeamGroupMemoryPaths
      createdFiles: string[]
      skippedFiles: string[]
      gitExcludeUpdated: boolean
    }
  | { ok: false; error: string }

export type TeamGroupMemoryReadResult =
  | {
      ok: true
      paths: TeamGroupMemoryPaths
      initialized: boolean
      baseline: string
      stateLog: string
      skillSynced?: boolean
    }
  | { ok: false; error: string }

export type TeamGroupMemorySaveResult =
  | { ok: true; paths: TeamGroupMemoryPaths }
  | { ok: false; error: string }

export function resolveTeamGroupMemoryPaths(params: {
  groupId: string
  projectDir?: string | null
  homeDir?: string
  isolateWithinProject?: boolean
}): { ok: true; paths: TeamGroupMemoryPaths } | { ok: false; error: string } {
  const groupId = typeof params.groupId === 'string' ? params.groupId.trim() : ''
  if (!SAFE_GROUP_ID_PATTERN.test(groupId)) {
    return { ok: false, error: '非法的群组 ID，仅允许字母、数字、连字符和下划线。' }
  }

  const trimmedProjectDir = typeof params.projectDir === 'string' ? params.projectDir.trim() : ''
  if (trimmedProjectDir) {
    if (!existsSync(trimmedProjectDir)) {
      return { ok: false, error: `绑定的项目目录不存在：${trimmedProjectDir}` }
    }
    try {
      if (!statSync(trimmedProjectDir).isDirectory()) {
        return { ok: false, error: `绑定路径不是有效目录：${trimmedProjectDir}` }
      }
    } catch {
      return { ok: false, error: `无法访问项目目录：${trimmedProjectDir}` }
    }
    const memoryDir = params.isolateWithinProject
      ? join(trimmedProjectDir, '.project-memory', 'groups', groupId)
      : join(trimmedProjectDir, '.project-memory')
    return {
      ok: true,
      paths: {
        memoryDir,
        baselinePath: join(memoryDir, 'BASELINE.md'),
        stateLogPath: join(memoryDir, 'STATE_LOG.md')
      }
    }
  }

  const baseHome = params.homeDir ?? homedir()
  const memoryDir = join(baseHome, '.coco', 'team-groups', groupId, 'memory')
  return {
    ok: true,
    paths: {
      memoryDir,
      baselinePath: join(memoryDir, 'BASELINE.md'),
      stateLogPath: join(memoryDir, 'STATE_LOG.md')
    }
  }
}

function buildBaselineTemplate(groupName: string, projectDir: string | null): string {
  const today = new Date().toISOString().slice(0, 10)
  return [
    `# ${groupName} 基线与防遗忘大纲（Baseline）`,
    '',
    '- **基线版本**：`v1.0`',
    `- **更新日期**：\`${today}\``,
    `- **绑定目录**：\`${projectDir ?? '独立业务群记忆库（未绑定项目目录）'}\``,
    '',
    '---',
    '',
    '## 1. 群组定位与目标',
    '- 在此写清本群负责的业务/项目目标、核心交付物与成功标准。',
    '',
    '## 2. 不可妥协的红线与约束',
    '- 一轮合一高效对齐 + 三问法则前置核验（先读原始代码/运行时、查 GitHub 高星参考、用真实测试数据自证）。',
    '- 严禁逆向或抓取未公开私有接口；严禁硬编码敏感密钥；高风险操作前先征得确认。',
    '- 严禁并发叠加多个重型构建或全量检查导致内存溢出。',
    '',
    '## 3. 核心模块与常用命令',
    '- 常用构建/测试/发布命令在此补充。',
    ''
  ].join('\n')
}

function buildStateLogTemplate(groupName: string): string {
  const today = new Date().toISOString().slice(0, 10)
  return [
    `# ${groupName} 滚动变更日志（State Log）`,
    '',
    '> 倒序记录（最新在最顶部），仅保留最近 10 条；超出归档至 `archive/STATE_LOG_YYYYMM.md`。',
    '',
    `## #1 | ${today} | 初始化「${groupName}」独立记忆库`,
    '- **涉及文件**：`BASELINE.md`、`STATE_LOG.md`',
    '- **核心改动**：建立本群专属防遗忘读写闭环，与其他协同群组完全隔离。',
    '- **验证状态**：已实测磁盘落盘成功。',
    '- **未决与下一步**：按需补充 `BASELINE.md` 并开始派发任务。',
    ''
  ].join('\n')
}

function writeFileAtomic(filePath: string, content: string): void {
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`
  writeFileSync(tmpPath, content, 'utf-8')
  renameSync(tmpPath, filePath)
}

function resolveGitInfoExcludePath(projectDir: string): string | null {
  const dotGit = join(projectDir, '.git')
  if (!existsSync(dotGit)) {
    return null
  }
  try {
    const st = statSync(dotGit)
    if (st.isDirectory()) {
      return join(dotGit, 'info', 'exclude')
    }
    if (st.isFile()) {
      const raw = readFileSync(dotGit, 'utf-8')
      const match = raw.match(/^\s*gitdir:\s*(.+?)\s*$/m)
      if (!match) {
        return null
      }
      const gitDir = resolve(projectDir, match[1])
      const commonDirFile = join(gitDir, 'commondir')
      if (existsSync(commonDirFile)) {
        const commonRel = readFileSync(commonDirFile, 'utf-8').trim()
        if (commonRel) {
          return join(resolve(gitDir, commonRel), 'info', 'exclude')
        }
      }
      return join(gitDir, 'info', 'exclude')
    }
  } catch {
    return null
  }
  return null
}

function appendGitInfoExclude(projectDir: string): boolean {
  const excludePath = resolveGitInfoExcludePath(projectDir)
  if (!excludePath || !existsSync(excludePath)) {
    return false
  }
  try {
    const current = readFileSync(excludePath, 'utf-8')
    const lines = current.split(/\r?\n/).map((line) => line.trim())
    if (lines.includes('.project-memory/')) {
      return false
    }
    const prefix = current.endsWith('\n') || current.length === 0 ? current : `${current}\n`
    writeFileAtomic(excludePath, `${prefix}.project-memory/\n`)
    return true
  } catch {
    return false
  }
}

export function initTeamGroupMemory(params: {
  groupId: string
  groupName: string
  projectDir?: string | null
  homeDir?: string
  isolateWithinProject?: boolean
}): TeamGroupMemoryActionResult {
  const resolved = resolveTeamGroupMemoryPaths(params)
  if (!resolved.ok) {
    return resolved
  }
  const { paths } = resolved
  const createdFiles: string[] = []
  const skippedFiles: string[] = []
  try {
    mkdirSync(paths.memoryDir, { recursive: true })
    if (!existsSync(paths.baselinePath)) {
      writeFileSync(
        paths.baselinePath,
        buildBaselineTemplate(params.groupName || '协同群', params.projectDir ?? null),
        'utf-8'
      )
      createdFiles.push('BASELINE.md')
    } else {
      skippedFiles.push('BASELINE.md')
    }
    if (!existsSync(paths.stateLogPath)) {
      writeFileSync(
        paths.stateLogPath,
        buildStateLogTemplate(params.groupName || '协同群'),
        'utf-8'
      )
      createdFiles.push('STATE_LOG.md')
    } else {
      skippedFiles.push('STATE_LOG.md')
    }
    const gitExcludeUpdated = params.projectDir ? appendGitInfoExclude(params.projectDir) : false
    return { ok: true, paths, createdFiles, skippedFiles, gitExcludeUpdated }
  } catch (error) {
    return { ok: false, error: `初始化群记忆库失败：${String(error)}` }
  }
}

export function readTeamGroupMemory(params: {
  groupId: string
  projectDir?: string | null
  homeDir?: string
  isolateWithinProject?: boolean
  skillId?: string
}): TeamGroupMemoryReadResult {
  const resolved = resolveTeamGroupMemoryPaths(params)
  if (!resolved.ok) {
    return resolved
  }
  const { paths } = resolved
  const hasBaseline = existsSync(paths.baselinePath)
  const hasStateLog = existsSync(paths.stateLogPath)
  const skillSynced = params.skillId
    ? isSkillInstalledAtTarget(params.skillId, params.projectDir, params.homeDir)
    : undefined
  try {
    return {
      ok: true,
      paths,
      initialized: hasBaseline || hasStateLog,
      baseline: hasBaseline ? readFileSync(paths.baselinePath, 'utf-8') : '',
      stateLog: hasStateLog ? readFileSync(paths.stateLogPath, 'utf-8') : '',
      ...(typeof skillSynced === 'boolean' ? { skillSynced } : {})
    }
  } catch (error) {
    return { ok: false, error: `读取群记忆库失败：${String(error)}` }
  }
}

export function saveTeamGroupMemory(params: {
  groupId: string
  projectDir?: string | null
  homeDir?: string
  isolateWithinProject?: boolean
  baseline?: string
  stateLog?: string
}): TeamGroupMemorySaveResult {
  const resolved = resolveTeamGroupMemoryPaths(params)
  if (!resolved.ok) {
    return resolved
  }
  const { paths } = resolved
  try {
    mkdirSync(paths.memoryDir, { recursive: true })
    if (typeof params.baseline === 'string') {
      writeFileAtomic(paths.baselinePath, params.baseline)
    }
    if (typeof params.stateLog === 'string') {
      writeFileAtomic(paths.stateLogPath, params.stateLog)
    }
    return { ok: true, paths }
  } catch (error) {
    return { ok: false, error: `保存群记忆库失败：${String(error)}` }
  }
}
