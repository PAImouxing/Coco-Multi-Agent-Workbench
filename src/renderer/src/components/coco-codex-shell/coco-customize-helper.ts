import type { Bot } from '../../../../shared/bot-types'

export type RealPluginRow = {
  pluginKey: string
  name: string
  description: string
  enabled: boolean
}

export type RealSkillRow = {
  key: string
  name: string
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
      scopeLabel,
      stateLabel,
      description: `作用域：${scopeLabel} · 状态：${stateLabel}`,
      version: (typeof entry.versionId === 'string' && entry.versionId.trim()) || '已安装'
    })
  }
  return rows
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
