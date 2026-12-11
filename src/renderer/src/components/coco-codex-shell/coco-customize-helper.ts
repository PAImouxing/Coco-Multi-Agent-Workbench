import type { Bot } from '../../../../shared/bot-types'

export type RealPluginRow = {
  pluginKey: string
  name: string
  description: string
  enabled: boolean
}

export type RealSkillSourceKind = 'discovered' | 'managed'

export type RealSkillRow = {
  key: string
  name: string
  sourceKind: RealSkillSourceKind
  scopeLabel: string
  stateLabel: string
  description: string
  version: string
}

export type RealBotRow = {
  id: string
  name: string
  agent: string
  modelLabel: string
  paused: boolean
  folder: string
  raw: Bot
}

export type RawPluginEntry = {
  pluginKey: string
  name?: string | null
  description?: string | null
  status?: string | null
}

export type RawManagedSkillEntry = {
  packageId: string
  name?: string | null
  scope?: string | null
  state?: string | null
  destinationIdentity?: string | null
  versionId?: string | null
}

export function mapRealPlugins(rawList: unknown): RealPluginRow[] {
  if (!Array.isArray(rawList)) {
    return []
  }
  const rows: RealPluginRow[] = []
  for (const item of rawList) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const entry = item as Partial<RawPluginEntry>
    const pluginKey = typeof entry.pluginKey === 'string' ? entry.pluginKey.trim() : ''
    if (!pluginKey) {
      continue
    }
    rows.push({
      pluginKey,
      name: (typeof entry.name === 'string' && entry.name.trim()) || pluginKey,
      description:
        (typeof entry.description === 'string' && entry.description.trim()) || '已安装的本机插件',
      enabled: entry.status !== 'disabled'
    })
  }
  return rows
}

function formatSkillScopeLabel(scope: string | null | undefined): string {
  if (scope === 'project') {
    return '项目'
  }
  if (scope === 'global' || scope === 'user') {
    return '全局'
  }
  return scope?.trim() || '本机'
}

export type RawDiscoveredSkillEntry = {
  id?: string | null
  name?: string | null
  description?: string | null
  sourceKind?: string | null
  sourceLabel?: string | null
  providers?: readonly string[] | null
  directoryPath?: string | null
  skillFilePath?: string | null
}

export type RawSkillDiscoveryResult = {
  skills?: readonly RawDiscoveredSkillEntry[] | null
}

function formatDiscoveredScopeLabel(entry: Partial<RawDiscoveredSkillEntry>): string {
  const label = typeof entry.sourceLabel === 'string' ? entry.sourceLabel.trim() : ''
  if (label) {
    return label
  }
  if (entry.sourceKind === 'repo') {
    return '项目仓库'
  }
  if (entry.sourceKind === 'bundled') {
    return '内置'
  }
  if (entry.sourceKind === 'plugin') {
    return '插件提供'
  }
  return '本机目录'
}

export function mapDiscoveredSkills(rawResult: unknown): RealSkillRow[] {
  if (!rawResult || typeof rawResult !== 'object') {
    return []
  }
  const rawSkills = (rawResult as RawSkillDiscoveryResult).skills
  if (!Array.isArray(rawSkills)) {
    return []
  }
  const rows: RealSkillRow[] = []
  for (const item of rawSkills) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const entry = item as Partial<RawDiscoveredSkillEntry>
    const name = typeof entry.name === 'string' ? entry.name.trim() : ''
    if (!name) {
      continue
    }
    const id = (typeof entry.id === 'string' && entry.id.trim()) || name
    const scopeLabel = formatDiscoveredScopeLabel(entry)
    const rawDesc = typeof entry.description === 'string' ? entry.description.trim() : ''
    const pathHint =
      typeof entry.directoryPath === 'string' && entry.directoryPath.trim()
        ? entry.directoryPath.trim()
        : scopeLabel
    rows.push({
      key: `discovered:${id}`,
      name,
      sourceKind: 'discovered',
      scopeLabel,
      stateLabel: '已发现',
      description: rawDesc || `来源：${pathHint}`,
      version: '本机'
    })
  }
  return rows
}

export function mapRealSkills(rawList: unknown): RealSkillRow[] {
  if (!Array.isArray(rawList)) {
    return []
  }
  const rows: RealSkillRow[] = []
  for (const item of rawList) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const entry = item as Partial<RawManagedSkillEntry>
    const packageId = typeof entry.packageId === 'string' ? entry.packageId.trim() : ''
    if (!packageId) {
      continue
    }
    const scopeLabel = formatSkillScopeLabel(entry.scope)
    const stateLabel = (typeof entry.state === 'string' && entry.state.trim()) || '已安装'
    rows.push({
      key: `${packageId}-${entry.scope ?? 'local'}-${entry.destinationIdentity ?? ''}`,
      name: (typeof entry.name === 'string' && entry.name.trim()) || packageId,
      sourceKind: 'managed',
      scopeLabel,
      stateLabel,
      description: `作用域：${scopeLabel} · 状态：${stateLabel}`,
      version: (typeof entry.versionId === 'string' && entry.versionId.trim()) || '已安装'
    })
  }
  return rows
}

/** 合并本机扫描技能与托管安装技能，按小写技能名去重并优先保留信息更完整的描述。 */
export function mergeRealSkills(
  discovered: readonly RealSkillRow[],
  managed: readonly RealSkillRow[]
): RealSkillRow[] {
  const byName = new Map<string, RealSkillRow>()
  for (const row of discovered) {
    const k = row.name.trim().toLowerCase()
    if (!k) {
      continue
    }
    if (!byName.has(k)) {
      byName.set(k, row)
    }
  }
  for (const row of managed) {
    const k = row.name.trim().toLowerCase()
    if (!k) {
      continue
    }
    const existing = byName.get(k)
    if (!existing) {
      byName.set(k, row)
    } else {
      // 保留托管元数据版本/状态同时延续本机 SKILL.md 的真实说明
      byName.set(k, {
        ...row,
        description: existing.description || row.description
      })
    }
  }
  return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name))
}

export function mapRealBots(bots: readonly Bot[]): RealBotRow[] {
  return bots.map((bot) => {
    const model = bot.launch?.model?.trim()
    return {
      id: bot.id,
      name: bot.name,
      agent: bot.agent,
      modelLabel: model ? `${bot.agent} · ${model}` : bot.agent,
      paused: bot.paused,
      folder: bot.folder,
      raw: bot
    }
  })
}

export function filterByKeyword<T extends { name: string; description?: string }>(
  items: readonly T[],
  keyword: string
): T[] {
  const kw = keyword.trim().toLowerCase()
  if (!kw) {
    return [...items]
  }
  return items.filter(
    (item) =>
      item.name.toLowerCase().includes(kw) ||
      (item.description ? item.description.toLowerCase().includes(kw) : false)
  )
}
