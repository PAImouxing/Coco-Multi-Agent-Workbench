import { fetchRemoteSkillText, type MarketplaceSkillFetchResult } from './skill-marketplace-fetch'

const SAFE_SEGMENT = /^[a-zA-Z0-9._-]+$/
const MAX_BUNDLE_FILES = 35
const SKIP_SKILL_PARENT_DIRS = new Set(['template', 'node_modules', '.git', 'dist', 'out'])

export type ParsedGithubRepo = {
  owner: string
  repo: string
  ref?: string
  subpath?: string
}

export type ParsedRawGithubSkill = {
  owner: string
  repo: string
  ref: string
  dirPath: string
}

export type ScannedGithubSkill = {
  skillId: string
  repoPath: string
  rawSkillUrl: string
  fileCount: number
  hasScripts: boolean
}

export type ScanGithubSkillRepoResult =
  | {
      ok: true
      owner: string
      repo: string
      ref: string
      repoUrl: string
      skills: ScannedGithubSkill[]
    }
  | { ok: false; error: string }

export type SkillBundleFile = {
  relativePath: string
  content: string
}

export type FetchSkillBundleResult = {
  files: SkillBundleFile[]
  companionCount: number
  degradedNote?: string
}

export type GithubJsonFetcher = (
  url: string
) => Promise<{ ok: boolean; status: number; data: unknown }>

export function isSafeRelativeSkillPath(relativePath: string): boolean {
  const normalized = relativePath.replaceAll('\\', '/')
  if (!normalized || normalized.startsWith('/') || normalized.includes(':')) {
    return false
  }
  const parts = normalized.split('/')
  return parts.every((part) => part.length > 0 && part !== '.' && part !== '..')
}

export function parseGithubSkillRepoUrl(rawInput: string): ParsedGithubRepo | null {
  const trimmed = rawInput.trim().replace(/\/+$/, '')
  if (!trimmed) {
    return null
  }
  if (/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(trimmed)) {
    const [owner, repoRaw] = trimmed.split('/')
    const repo = repoRaw!.replace(/\.git$/i, '')
    return owner && repo ? { owner, repo } : null
  }
  let url: URL
  try {
    url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`)
  } catch {
    return null
  }
  if (url.hostname !== 'github.com' && url.hostname !== 'www.github.com') {
    return null
  }
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts.length < 2) {
    return null
  }
  const owner = parts[0]!
  const repo = parts[1]!.replace(/\.git$/i, '')
  if (!SAFE_SEGMENT.test(owner) || !SAFE_SEGMENT.test(repo)) {
    return null
  }
  if (parts[2] === 'tree' && parts[3]) {
    const ref = parts[3]
    const subpath = parts.slice(4).join('/') || undefined
    return { owner, repo, ref, subpath }
  }
  return { owner, repo }
}

export function parseRawGithubSkillUrl(rawSkillUrl: string): ParsedRawGithubSkill | null {
  let url: URL
  try {
    url = new URL(rawSkillUrl)
  } catch {
    return null
  }
  if (url.hostname !== 'raw.githubusercontent.com') {
    return null
  }
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts.length < 4 || parts.at(-1) !== 'SKILL.md') {
    return null
  }
  const [owner, repo, ref, ...rest] = parts
  const dirPath = rest.slice(0, -1).join('/')
  if (!owner || !repo || !ref || !SAFE_SEGMENT.test(owner) || !SAFE_SEGMENT.test(repo)) {
    return null
  }
  return { owner, repo, ref, dirPath }
}

async function fetchGithubJson(
  url: string
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const res = await fetchRemoteSkillText(url)
  if (!res.ok || !res.text) {
    return { ok: false, status: res.status, data: null }
  }
  try {
    return { ok: true, status: res.status, data: JSON.parse(res.text) as unknown }
  } catch {
    return { ok: false, status: res.status, data: null }
  }
}

type GitTreeEntry = { path?: string; type?: string; size?: number }

function extractTreeEntries(data: unknown): GitTreeEntry[] {
  if (!data || typeof data !== 'object') {
    return []
  }
  const tree = (data as { tree?: unknown }).tree
  return Array.isArray(tree) ? (tree as GitTreeEntry[]) : []
}

function isSupportedCompanionFile(relativePath: string): boolean {
  if (!isSafeRelativeSkillPath(relativePath) || relativePath === 'SKILL.md') {
    return false
  }
  const lower = relativePath.toLowerCase()
  // Skip binary archives or compiled blobs; keep text scripts, docs, configs and templates.
  if (/\.(png|jpg|jpeg|gif|webp|ico|mp4|mp3|zip|tar|gz|pdf|exe|dll|so|dylib|woff2?)$/.test(lower)) {
    return false
  }
  return true
}

export async function scanGithubSkillRepo(
  repoInput: string,
  fetchJson: GithubJsonFetcher = fetchGithubJson
): Promise<ScanGithubSkillRepoResult> {
  const parsed = parseGithubSkillRepoUrl(repoInput)
  if (!parsed) {
    return {
      ok: false,
      error:
        '请输入合法的 GitHub 仓库地址（如 https://github.com/anthropics/skills 或 owner/repo）。'
    }
  }
  let ref = parsed.ref
  if (!ref) {
    const meta = await fetchJson(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`)
    if (!meta.ok) {
      return {
        ok: false,
        error:
          meta.status === 403 || meta.status === 429
            ? 'GitHub API 匿名请求已达速率上限，请稍后再试或检查代理出口 IP。'
            : `读取仓库信息失败（HTTP ${meta.status}），请确认仓库为公开可访问。`
      }
    }
    const defaultBranch = (meta.data as { default_branch?: unknown })?.default_branch
    ref = typeof defaultBranch === 'string' && defaultBranch ? defaultBranch : 'main'
  }

  const treeRes = await fetchJson(
    `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`
  )
  if (!treeRes.ok) {
    return {
      ok: false,
      error:
        treeRes.status === 403 || treeRes.status === 429
          ? 'GitHub API 匿名请求已达速率上限，请稍后再试。'
          : `扫描仓库目录失败（HTTP ${treeRes.status}）。`
    }
  }

  const blobs = extractTreeEntries(treeRes.data).filter(
    (item): item is Required<Pick<GitTreeEntry, 'path'>> & GitTreeEntry =>
      item.type === 'blob' && typeof item.path === 'string' && isSafeRelativeSkillPath(item.path)
  )
  const prefix = parsed.subpath ? `${parsed.subpath.replace(/\/+$/, '')}/` : ''
  const skillDirs: string[] = []
  for (const blob of blobs) {
    if (prefix && !blob.path.startsWith(prefix)) {
      continue
    }
    if (blob.path.endsWith('/SKILL.md')) {
      const dir = blob.path.slice(0, -'/SKILL.md'.length)
      const firstSeg = dir.split('/')[0] ?? ''
      if (!SKIP_SKILL_PARENT_DIRS.has(firstSeg)) {
        skillDirs.push(dir)
      }
    }
  }

  const skills: ScannedGithubSkill[] = skillDirs
    .map((dir) => {
      const dirPrefix = `${dir}/`
      const members = blobs.filter((b) => b.path.startsWith(dirPrefix))
      const skillId = dir.split('/').pop() ?? dir
      return {
        skillId,
        repoPath: dir,
        rawSkillUrl: `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${ref}/${dir}/SKILL.md`,
        fileCount: members.length,
        hasScripts: members.some((b) => b.path.slice(dirPrefix.length).startsWith('scripts/'))
      }
    })
    .filter((item) => /^[a-z0-9][a-z0-9-_]{0,63}$/i.test(item.skillId))
    .sort((a, b) => a.skillId.localeCompare(b.skillId))

  if (skills.length === 0) {
    return { ok: false, error: '该仓库中未发现包含 SKILL.md 的标准技能目录。' }
  }
  return {
    ok: true,
    owner: parsed.owner,
    repo: parsed.repo,
    ref,
    repoUrl: `https://github.com/${parsed.owner}/${parsed.repo}`,
    skills
  }
}

export async function fetchGithubSkillBundle(params: {
  rawSkillUrl: string
  primarySkillMarkdown: string
  fetchJson?: GithubJsonFetcher
  fetchText?: (url: string) => Promise<MarketplaceSkillFetchResult>
}): Promise<FetchSkillBundleResult> {
  const baseFiles: SkillBundleFile[] = [
    { relativePath: 'SKILL.md', content: params.primarySkillMarkdown }
  ]
  const parsed = parseRawGithubSkillUrl(params.rawSkillUrl)
  if (!parsed || !parsed.dirPath) {
    return { files: baseFiles, companionCount: 0 }
  }
  const fetchJson = params.fetchJson ?? fetchGithubJson
  const fetchText = params.fetchText ?? fetchRemoteSkillText
  const treeRes = await fetchJson(
    `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${encodeURIComponent(parsed.ref)}?recursive=1`
  )
  if (!treeRes.ok) {
    return {
      files: baseFiles,
      companionCount: 0,
      degradedNote:
        treeRes.status === 403 || treeRes.status === 429
          ? '已安装 SKILL.md（GitHub API 限流，配套脚本待稍后更新）'
          : undefined
    }
  }
  const dirPrefix = `${parsed.dirPath}/`
  const companions = extractTreeEntries(treeRes.data)
    .filter(
      (entry): entry is Required<Pick<GitTreeEntry, 'path'>> & GitTreeEntry =>
        entry.type === 'blob' &&
        typeof entry.path === 'string' &&
        entry.path.startsWith(dirPrefix) &&
        (entry.size ?? 0) <= 512 * 1024
    )
    .map((entry) => entry.path.slice(dirPrefix.length))
    .filter(isSupportedCompanionFile)
    .slice(0, MAX_BUNDLE_FILES)

  const fetched = await Promise.all(
    companions.map(async (relativePath) => {
      const url = `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${parsed.ref}/${parsed.dirPath}/${relativePath}`
      try {
        const res = await fetchText(url)
        return res.ok ? { relativePath, content: res.text } : null
      } catch {
        return null
      }
    })
  )
  const validCompanions = fetched.filter((item): item is SkillBundleFile => item !== null)
  return {
    files: [...baseFiles, ...validCompanions],
    companionCount: validCompanions.length
  }
}
