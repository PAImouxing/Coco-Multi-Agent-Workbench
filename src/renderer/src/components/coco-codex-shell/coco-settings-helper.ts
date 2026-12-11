export type CocoSettingsTabId = 'network' | 'agents' | 'mcp' | 'general' | 'about'

export type CocoSettingsTabMeta = {
  id: CocoSettingsTabId
  name: string
  description: string
  keywords: string[]
}

export const COCO_SETTINGS_TABS: readonly CocoSettingsTabMeta[] = [
  {
    id: 'network',
    name: '客户端网络',
    description: '固定 Coco 客户端专属代理线路与出口 IP，不改写系统代理',
    keywords: ['网络', '代理', 'proxy', 'socks5', 'http', 'ip', '连通性']
  },
  {
    id: 'agents',
    name: '代理与 API Key',
    description: '管理本机官方 CLI 引擎与 2026 防封合规官方 API Key',
    keywords: ['代理', '模型', 'cli', 'claude', 'codex', 'antigravity', 'api', 'key', 'token']
  },
  {
    id: 'mcp',
    name: 'MCP 服务器',
    description: '管理连接给 AI 代理的本机 MCP 工具服务',
    keywords: ['mcp', '服务器', 'server', '工具', 'stdio', 'http']
  },
  {
    id: 'general',
    name: '通用与工作区',
    description: '外观主题、工作区目录、Windows 默认终端、界面语言与通知',
    keywords: [
      '通用',
      '外观',
      '主题',
      '浅色',
      '深色',
      '暗色',
      'theme',
      'dark',
      'light',
      '终端',
      'shell',
      'powershell',
      '工作区',
      '目录',
      '文件夹',
      '语言',
      '通知',
      'language',
      'workspace'
    ]
  },
  {
    id: 'about',
    name: '关于与更新',
    description: '当前客户端版本、环境体检自愈、自动更新与公开 Release 渠道',
    keywords: [
      '关于',
      '更新',
      '版本',
      '体检',
      '健康',
      '诊断',
      '自愈',
      'update',
      'version',
      'release',
      'coco'
    ]
  }
] as const

export function getCocoSettingsTabMeta(tabId: CocoSettingsTabId): CocoSettingsTabMeta {
  return COCO_SETTINGS_TABS.find((item) => item.id === tabId) ?? COCO_SETTINGS_TABS[0]
}

export function filterCocoSettingsTabs(query: string): CocoSettingsTabMeta[] {
  const normalized = query.trim().toLowerCase()
  if (!normalized) {
    return [...COCO_SETTINGS_TABS]
  }
  return COCO_SETTINGS_TABS.filter(
    (item) =>
      item.name.toLowerCase().includes(normalized) ||
      item.description.toLowerCase().includes(normalized) ||
      item.keywords.some((kw) => kw.toLowerCase().includes(normalized))
  )
}
