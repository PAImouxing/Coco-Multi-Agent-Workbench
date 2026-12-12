import { readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { declaredSkillMetadata } from '../../../shared/skills/discovery/skill-metadata'
import { pathExists } from '../../storage/coco-async-file-io'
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

export async function listInstalledMarketplaceSkillIds(
  skillsRoot: string = defaultMarketplaceSkillsRoot()
): Promise<string[]> {
  if (!(await pathExists(skillsRoot))) {
    return []
  }
  try {
    const entries = await readdir(skillsRoot, { withFileTypes: true })
    const candidates = entries.filter(
      (entry) => entry.isDirectory() && isValidMarketplaceSkillId(entry.name)
    )
    const presence = await Promise.all(
      candidates.map((entry) => pathExists(join(skillsRoot, entry.name, 'SKILL.md')))
    )
    return candidates
      .filter((_entry, index) => presence[index])
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

async function writeSkillAcrossRoots(
  roots: readonly string[],
  skillId: string,
  content: string
): Promise<{ ok: true; writtenPaths: string[] } | { ok: false; error: string }> {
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
  if (await pathExists(localPath)) {
    try {
      return { ok: true, content: await readFile(localPath, 'utf-8') }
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
    : await resolveInstalledProviderSkillRoots(params.homeDir)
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

  const writeOutcome = await writeSkillBundleAcrossRoots(roots, params.skillId, bundle.files)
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

export async function writeLocalMarketplaceSkill(params: {
  skillId: string
  content: string
  skillsRoot?: string
  targetAgentIds?: readonly string[]
  homeDir?: string
  projectDir?: string | null
  previousProjectDir?: string | null
  cleanOtherRoots?: boolean
}): Promise<MarketplaceSkillActionResult> {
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
  const validProjectDir =
    hasProjectDir && params.projectDir && (await isValidDirectory(params.projectDir))
      ? params.projectDir
      : null
  if (hasProjectDir && !validProjectDir) {
    return { ok: false, error: `绑定的项目目录不存在或无法访问：${params.projectDir}` }
  }
  const roots = params.skillsRoot
    ? [params.skillsRoot]
    : validProjectDir
      ? resolveWorkspaceAgentSkillRoots(validProjectDir, params.targetAgentIds ?? [])
      : resolveAgentSkillRoots(params.targetAgentIds ?? [], params.homeDir)

  if (!params.skillsRoot && (params.cleanOtherRoots || hasProjectDir)) {
    const staleRoots = new Set<string>(allKnownProviderSkillRoots(params.homeDir))
    if (validProjectDir) {
      for (const root of allKnownWorkspaceSkillRoots(validProjectDir)) {
        staleRoots.add(root)
      }
    }
    if (params.previousProjectDir && (await isValidDirectory(params.previousProjectDir))) {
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
        if (await pathExists(staleDir)) {
          await rm(staleDir, { recursive: true, force: true })
        }
      } catch {
        // Ignore stale root cleanup failure.
      }
    }
  }

  const writeOutcome = await writeSkillAcrossRoots(roots, params.skillId, params.content)
  if (!writeOutcome.ok) {
    return writeOutcome
  }
  if (!params.skillsRoot && validProjectDir) {
    await appendProjectSkillGitExclude(validProjectDir, roots, params.skillId)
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

export async function uninstallMarketplaceSkill(
  skillId: string,
  skillsRoot?: string,
  options?: { homeDir?: string; allKnownProviders?: boolean; projectDir?: string | null }
): Promise<MarketplaceSkillActionResult> {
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
  if (!skillsRoot && options?.projectDir && (await isValidDirectory(options.projectDir))) {
    for (const root of allKnownWorkspaceSkillRoots(options.projectDir)) {
      rootSet.add(root)
    }
  }
  const roots = Array.from(rootSet)
  const removedDirs: string[] = []
  try {
    for (const root of roots) {
      const skillDir = join(root, skillId)
      if (await pathExists(skillDir)) {
        await rm(skillDir, { recursive: true, force: true })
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
