import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const SAFE_SKILL_ID_PATTERN = /^[a-z0-9][a-z0-9-_]{0,63}$/i
const ALLOWED_RAW_GITHUB_PREFIX = 'https://raw.githubusercontent.com/'

export type MarketplaceSkillFetchResult = {
  ok: boolean
  status: number
  text: string
}

export type MarketplaceSkillActionResult =
  | { ok: true; skillId: string; installedPath: string }
  | { ok: false; error: string }

export type MarketplaceSkillPreviewResult =
  | { ok: true; content: string }
  | { ok: false; error: string }

export function defaultMarketplaceSkillsRoot(): string {
  return join(homedir(), '.agents', 'skills')
}

export function isValidMarketplaceSkillId(skillId: string): boolean {
  return SAFE_SKILL_ID_PATTERN.test(skillId)
}

export function isAllowedMarketplaceSkillUrl(rawSkillUrl: string): boolean {
  return rawSkillUrl.startsWith(ALLOWED_RAW_GITHUB_PREFIX) && rawSkillUrl.endsWith('/SKILL.md')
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

async function fetchRemoteSkillText(rawSkillUrl: string): Promise<MarketplaceSkillFetchResult> {
  try {
    const electron = await import('electron')
    if (electron.net && typeof electron.net.fetch === 'function') {
      const response = await electron.net.fetch(rawSkillUrl, {
        headers: { 'User-Agent': 'Coco-Marketplace/1.0' }
      })
      const text = response.ok ? await response.text() : ''
      return { ok: response.ok, status: response.status, text }
    }
  } catch {
    // Fallback to global fetch in pure Node / Vitest environments.
  }
  const response = await fetch(rawSkillUrl, {
    headers: { 'User-Agent': 'Coco-Marketplace/1.0' }
  })
  const text = response.ok ? await response.text() : ''
  return { ok: response.ok, status: response.status, text }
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
  fetchText?: (url: string) => Promise<MarketplaceSkillFetchResult>
}): Promise<MarketplaceSkillActionResult> {
  if (!isValidMarketplaceSkillId(params.skillId)) {
    return { ok: false, error: '非法的 Skill ID。' }
  }
  if (!isAllowedMarketplaceSkillUrl(params.rawSkillUrl)) {
    return { ok: false, error: '仅允许从 GitHub raw 仓库地址安装 SKILL.md。' }
  }
  const skillsRoot = params.skillsRoot ?? defaultMarketplaceSkillsRoot()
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

  const skillDir = join(skillsRoot, params.skillId)
  const targetFile = join(skillDir, 'SKILL.md')
  try {
    mkdirSync(skillDir, { recursive: true })
    writeFileSync(targetFile, fetched.text, 'utf-8')
    return { ok: true, skillId: params.skillId, installedPath: targetFile }
  } catch (error) {
    try {
      rmSync(skillDir, { recursive: true, force: true })
    } catch {
      // Ignore cleanup failure.
    }
    return { ok: false, error: `写入本地技能目录失败：${String(error)}` }
  }
}

export function writeLocalMarketplaceSkill(params: {
  skillId: string
  content: string
  skillsRoot?: string
}): MarketplaceSkillActionResult {
  if (!isValidMarketplaceSkillId(params.skillId)) {
    return { ok: false, error: '非法的 Skill ID。' }
  }
  if (!params.content.trim()) {
    return { ok: false, error: 'Skill 内容为空，已取消写入。' }
  }
  const skillsRoot = params.skillsRoot ?? defaultMarketplaceSkillsRoot()
  const skillDir = join(skillsRoot, params.skillId)
  const targetFile = join(skillDir, 'SKILL.md')
  try {
    mkdirSync(skillDir, { recursive: true })
    writeFileSync(targetFile, params.content, 'utf-8')
    return { ok: true, skillId: params.skillId, installedPath: targetFile }
  } catch (error) {
    try {
      rmSync(skillDir, { recursive: true, force: true })
    } catch {
      // Ignore cleanup failure.
    }
    return { ok: false, error: `写入本地技能目录失败：${String(error)}` }
  }
}

export function uninstallMarketplaceSkill(
  skillId: string,
  skillsRoot: string = defaultMarketplaceSkillsRoot()
): MarketplaceSkillActionResult {
  if (!isValidMarketplaceSkillId(skillId)) {
    return { ok: false, error: '非法的 Skill ID。' }
  }
  const skillDir = join(skillsRoot, skillId)
  try {
    if (existsSync(skillDir)) {
      rmSync(skillDir, { recursive: true, force: true })
    }
    return { ok: true, skillId, installedPath: skillDir }
  } catch (error) {
    return { ok: false, error: `卸载失败：${String(error)}` }
  }
}
