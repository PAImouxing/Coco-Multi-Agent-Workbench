import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { declaredSkillMetadata } from '../../../shared/skills/discovery/skill-metadata'
import { fetchGithubSkillBundle, type GithubJsonFetcher } from './github-skill-repo'
import { writeSkillBundleAcrossRoots } from './skill-bundle-writer'
import {
  allKnownProviderSkillRoots,
  allKnownWorkspaceSkillRoots,
  appendProjectSkillGitExclude,
  defaultMarketplaceSkillsRoot,
  isValidDirectory,
  resolveAgentSkillRoots,
  resolveInstalledProviderSkillRoots,
  resolveWorkspaceAgentSkillRoots
} from './skill-marketplace-roots'

export {
  defaultMarketplaceSkillsRoot,
  isSkillInstalledAtTarget,
  resolveAgentSkillRoots,
  resolveInstalledProviderSkillRoots,
  resolveWorkspaceAgentSkillRoots
} from './skill-marketplace-roots'

import { fetchRemoteSkillText, type MarketplaceSkillFetchResult } from './skill-marketplace-fetch'
export type { MarketplaceSkillFetchResult }

const SAFE_SKILL_ID_PATTERN = /^[a-z0-9][a-z0-9-_]{0,63}$/i
const ALLOWED_RAW_GITHUB_PREFIX = 'https://raw.githubusercontent.com/'

export type MarketplaceSkillActionResult =
  | {
      ok: true
      skillId: string
      installedPath: string
      installedPaths?: string[]
      installedFileCount?: number
      companionNote?: string
    }
  | { ok: false; error: string }

export type MarketplaceSkillPreviewResult =
  | { ok: true; content: string }
  | { ok: false; error: string }

export function isValidMarketplaceSkillId(skillId: string): boolean {
  return SAFE_SKILL_ID_PATTERN.test(skillId)
}

export function isAllowedMarketplaceSkillUrl(rawSkillUrl: string): boolean {
  return rawSkillUrl.startsWith(ALLOWED_RAW_GITHUB_PREFIX) && rawSkillUrl.endsWith('/SKILL.md')
}

export function validateSkillMarkdownFrontmatter(markdown: string): string | null {
  if (!declaredSkillMetadata(markdown)) {
    return 'SKILL.md 缺少合法的 YAML frontmatter（必须以 --- 包裹并声明非空的 name 与 description），已取消写入。'
  }
  return null
}

export function listInstalledMarketplaceSkillIds(
  skillsRoot: string = defaultMarketplaceSkillsRoot()
): string[] {
  if (!existsSync(skillsRoot)) {
    return []
  }
  try {
    return readdirSync(skillsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && isValidMarketplaceSkillId(entry.name))
      .filter((entry) => existsSync(join(skillsRoot, entry.name, 'SKILL.md')))
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

function writeSkillAcrossRoots(
  roots: readonly string[],
  skillId: string,
  content: string
): { ok: true; writtenPaths: string[] } | { ok: false; error: string } {
  return writeSkillBundleAcrossRoots(roots, skillId, [{ relativePath: 'SKILL.md', content }])
}

export async function previewMarketplaceSkill(params: {
  skillId: string
  rawSkillUrl: string
  skillsRoot?: string
  fetchText?: (url: string) => Promise<MarketplaceSkillFetchResult>
}): Promise<MarketplaceSkillPreviewResult> {
  if (!isValidMarketplaceSkillId(params.skillId)) {
    return { ok: false, error: '非法的 Skill ID。' }
  }
  const skillsRoot = params.skillsRoot ?? defaultMarketplaceSkillsRoot()
  const localPath = join(skillsRoot, params.skillId, 'SKILL.md')
  if (existsSync(localPath)) {
    try {
      return { ok: true, content: readFileSync(localPath, 'utf-8') }
    } catch {
      // Fall through to remote fetch.
    }
  }
  if (!isAllowedMarketplaceSkillUrl(params.rawSkillUrl)) {
    return { ok: false, error: '仅允许从 GitHub raw 仓库地址预览 SKILL.md。' }
  }
  try {
    const fetcher = params.fetchText ?? fetchRemoteSkillText
    const fetched = await fetcher(params.rawSkillUrl)
    if (!fetched.ok || !fetched.text.trim()) {
      return { ok: false, error: `拉取 SKILL.md 失败（HTTP ${fetched.status}）。` }
    }
    return { ok: true, content: fetched.text }
  } catch (error) {
    return { ok: false, error: `网络请求失败：${String(error)}` }
  }
}

export async function installMarketplaceSkill(params: {
  skillId: string
  rawSkillUrl: string
  skillsRoot?: string
  homeDir?: string
  fetchText?: (url: string) => Promise<MarketplaceSkillFetchResult>
  fetchJson?: GithubJsonFetcher
  includeCompanions?: boolean
}): Promise<MarketplaceSkillActionResult> {
  if (!isValidMarketplaceSkillId(params.skillId)) {
    return { ok: false, error: '非法的 Skill ID。' }
  }
  if (!isAllowedMarketplaceSkillUrl(params.rawSkillUrl)) {
    return { ok: false, error: '仅允许从 GitHub raw 仓库地址安装 SKILL.md。' }
  }
  const roots = params.skillsRoot
    ? [params.skillsRoot]
    : resolveInstalledProviderSkillRoots(params.homeDir)
  let fetched: MarketplaceSkillFetchResult
  try {
    const fetcher = params.fetchText ?? fetchRemoteSkillText
    fetched = await fetcher(params.rawSkillUrl)
  } catch (error) {
    return { ok: false, error: `下载 SKILL.md 失败：${String(error)}` }
  }
  if (!fetched.ok) {
    return { ok: false, error: `GitHub 拉取失败（HTTP ${fetched.status}），请检查网络或代理设置。` }
  }
  if (!fetched.text.trim()) {
    return { ok: false, error: '远端 SKILL.md 内容为空，已取消安装。' }
  }
  const frontmatterError = validateSkillMarkdownFrontmatter(fetched.text)
  if (frontmatterError) {
    return { ok: false, error: frontmatterError }
  }

  // Only fetch companion scripts/references when running against real network or explicit fetchJson.
  const shouldFetchBundle =
    params.includeCompanions !== false && (!params.fetchText || Boolean(params.fetchJson))
  const bundle = shouldFetchBundle
    ? await fetchGithubSkillBundle({
        rawSkillUrl: params.rawSkillUrl,
        primarySkillMarkdown: fetched.text,
        fetchJson: params.fetchJson,
        fetchText: params.fetchText
      })
    : { files: [{ relativePath: 'SKILL.md', content: fetched.text }], companionCount: 0 }

  const writeOutcome = writeSkillBundleAcrossRoots(roots, params.skillId, bundle.files)
  if (!writeOutcome.ok) {
    return writeOutcome
  }
  return {
    ok: true,
    skillId: params.skillId,
    installedPath:
      writeOutcome.writtenPaths[0] ??
      join(defaultMarketplaceSkillsRoot(params.homeDir), params.skillId, 'SKILL.md'),
    installedPaths: writeOutcome.writtenPaths,
    installedFileCount: bundle.files.length,
    companionNote: bundle.degradedNote
  }
}

export function writeLocalMarketplaceSkill(params: {
  skillId: string
  content: string
  skillsRoot?: string
  targetAgentIds?: readonly string[]
  homeDir?: string
  projectDir?: string | null
  previousProjectDir?: string | null
  cleanOtherRoots?: boolean
}): MarketplaceSkillActionResult {
  if (!isValidMarketplaceSkillId(params.skillId)) {
    return { ok: false, error: '非法的 Skill ID。' }
  }
  if (!params.content.trim()) {
    return { ok: false, error: 'Skill 内容为空，已取消写入。' }
  }
  const frontmatterError = validateSkillMarkdownFrontmatter(params.content)
  if (frontmatterError) {
    return { ok: false, error: frontmatterError }
  }
  const hasProjectDir = typeof params.projectDir === 'string' && params.projectDir.trim().length > 0
  if (hasProjectDir && !isValidDirectory(params.projectDir)) {
    return { ok: false, error: `绑定的项目目录不存在或无法访问：${params.projectDir}` }
  }
  const roots = params.skillsRoot
    ? [params.skillsRoot]
    : hasProjectDir && isValidDirectory(params.projectDir)
      ? resolveWorkspaceAgentSkillRoots(params.projectDir, params.targetAgentIds ?? [])
      : resolveAgentSkillRoots(params.targetAgentIds ?? [], params.homeDir)

  if (!params.skillsRoot && (params.cleanOtherRoots || hasProjectDir)) {
    const staleRoots = new Set<string>(allKnownProviderSkillRoots(params.homeDir))
    if (hasProjectDir && isValidDirectory(params.projectDir)) {
      for (const root of allKnownWorkspaceSkillRoots(params.projectDir)) {
        staleRoots.add(root)
      }
    }
    if (isValidDirectory(params.previousProjectDir)) {
      for (const root of allKnownWorkspaceSkillRoots(params.previousProjectDir)) {
        staleRoots.add(root)
      }
    }
    for (const root of roots) {
      staleRoots.delete(root)
    }
    for (const staleRoot of staleRoots) {
      try {
        const staleDir = join(staleRoot, params.skillId)
        if (existsSync(staleDir)) {
          rmSync(staleDir, { recursive: true, force: true })
        }
      } catch {
        // Ignore stale root cleanup failure.
      }
    }
  }

  const writeOutcome = writeSkillAcrossRoots(roots, params.skillId, params.content)
  if (!writeOutcome.ok) {
    return writeOutcome
  }
  if (!params.skillsRoot && hasProjectDir && isValidDirectory(params.projectDir)) {
    appendProjectSkillGitExclude(params.projectDir, roots, params.skillId)
  }
  return {
    ok: true,
    skillId: params.skillId,
    installedPath:
      writeOutcome.writtenPaths[0] ??
      join(defaultMarketplaceSkillsRoot(params.homeDir), params.skillId, 'SKILL.md'),
    installedPaths: writeOutcome.writtenPaths
  }
}

export function uninstallMarketplaceSkill(
  skillId: string,
  skillsRoot?: string,
  options?: { homeDir?: string; allKnownProviders?: boolean; projectDir?: string | null }
): MarketplaceSkillActionResult {
  if (!isValidMarketplaceSkillId(skillId)) {
    return { ok: false, error: '非法的 Skill ID。' }
  }
  const rootSet = new Set<string>(
    skillsRoot
      ? [skillsRoot]
      : options?.allKnownProviders
        ? allKnownProviderSkillRoots(options.homeDir)
        : [defaultMarketplaceSkillsRoot(options?.homeDir)]
  )
  if (!skillsRoot && isValidDirectory(options?.projectDir)) {
    for (const root of allKnownWorkspaceSkillRoots(options.projectDir)) {
      rootSet.add(root)
    }
  }
  const roots = Array.from(rootSet)
  const removedDirs: string[] = []
  try {
    for (const root of roots) {
      const skillDir = join(root, skillId)
      if (existsSync(skillDir)) {
        rmSync(skillDir, { recursive: true, force: true })
        removedDirs.push(skillDir)
      }
    }
    return {
      ok: true,
      skillId,
      installedPath: removedDirs[0] ?? join(roots[0]!, skillId),
      installedPaths: removedDirs
    }
  } catch (error) {
    return { ok: false, error: `卸载失败：${String(error)}` }
  }
}
