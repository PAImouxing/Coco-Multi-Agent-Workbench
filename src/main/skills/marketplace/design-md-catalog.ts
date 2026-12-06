import { existsSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fetchRemoteSkillText, type MarketplaceSkillFetchResult } from './skill-marketplace-fetch'

const SAFE_DESIGN_SLUG = /^[a-z0-9][a-z0-9.-]{0,63}$/i
const DESIGN_MD_RAW_BASE =
  'https://raw.githubusercontent.com/VoltAgent/awesome-design-md/main/design-md'

export type DesignMdPreviewResult =
  | { ok: true; slug: string; content: string; sourceUrl: string }
  | { ok: false; error: string }

export type DesignMdApplyResult =
  | { ok: true; slug: string; targetPath: string }
  | { ok: false; error: string }

export function isValidDesignMdSlug(slug: string): boolean {
  return SAFE_DESIGN_SLUG.test(slug) && !slug.includes('..')
}

export function buildDesignMdRawUrl(slug: string): string {
  return `${DESIGN_MD_RAW_BASE}/${slug}/DESIGN.md`
}

export async function previewAwesomeDesignMd(
  slug: string,
  fetchText: (url: string) => Promise<MarketplaceSkillFetchResult> = fetchRemoteSkillText
): Promise<DesignMdPreviewResult> {
  const clean = slug.trim()
  if (!isValidDesignMdSlug(clean)) {
    return { ok: false, error: '非法的设计规范标识（slug）。' }
  }
  const sourceUrl = buildDesignMdRawUrl(clean)
  try {
    const res = await fetchText(sourceUrl)
    if (!res.ok || !res.text.trim()) {
      return {
        ok: false,
        error: `拉取 ${clean}/DESIGN.md 失败（HTTP ${res.status}），请检查网络或代理设置。`
      }
    }
    return { ok: true, slug: clean, content: res.text, sourceUrl }
  } catch (error) {
    return { ok: false, error: `网络请求失败：${String(error)}` }
  }
}

export async function applyAwesomeDesignMd(params: {
  slug: string
  projectDir: string
  fetchText?: (url: string) => Promise<MarketplaceSkillFetchResult>
}): Promise<DesignMdApplyResult> {
  const dir = params.projectDir.trim()
  if (!dir || !existsSync(dir)) {
    return { ok: false, error: '目标项目目录不存在，请重新选择。' }
  }
  try {
    if (!statSync(dir).isDirectory()) {
      return { ok: false, error: '所选路径不是有效目录。' }
    }
  } catch {
    return { ok: false, error: '无法访问目标项目目录。' }
  }

  const preview = await previewAwesomeDesignMd(params.slug, params.fetchText)
  if (!preview.ok) {
    return preview
  }
  const targetPath = join(dir, 'DESIGN.md')
  try {
    writeFileSync(targetPath, preview.content, 'utf-8')
    return { ok: true, slug: preview.slug, targetPath }
  } catch (error) {
    return { ok: false, error: `写入 DESIGN.md 失败：${String(error)}` }
  }
}
