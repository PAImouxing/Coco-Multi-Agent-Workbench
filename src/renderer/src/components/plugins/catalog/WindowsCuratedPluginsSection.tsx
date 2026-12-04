import { useMemo, useState } from 'react'
import { Bot, Code2, FileEdit, Palette, Sparkles } from 'lucide-react'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'
import { PluginListGroup } from '../list/PluginListGroup'
import type { PluginListEntry } from '../list/plugin-list-entries'
import { CatalogCard, type CatalogCardHandlers } from './PluginCatalogGroups'

type CuratedCategoryId = 'agents' | 'devtools' | 'editors' | 'themes'

type CuratedCategory = {
  id: CuratedCategoryId
  label: string
  detail: string
  icon: typeof Bot
  pluginKeys: readonly string[]
}

/**
 * 从 GitHub 官方库（stablyai/orca-plugins）与社区库（stablyai/orca-community-plugins）
 * 精选出的较新、高口碑且完全适配 Windows 的插件，按实用场景分组。
 */
const WINDOWS_CURATED_CATEGORIES: readonly CuratedCategory[] = [
  {
    id: 'agents',
    label: '智能体与效率',
    detail: 'Token 用量监控、多智能体编排与会话管理',
    icon: Bot,
    pluginKeys: [
      'wilsonliu123.token-pulse',
      'zhanxiaogao.ai-usage',
      'wujiahu.antigravity-swarm-hive',
      'zb4608656.session-organizer',
      'wqliang.wecom-bridge',
      'zeiion.pigeon'
    ]
  },
  {
    id: 'devtools',
    label: '开发与 Git',
    detail: 'Git 面板、行级 Blame、项目树与 Node 版本管理',
    icon: Code2,
    pluginKeys: [
      'mcxinyu.jb-git-panel',
      'yeonjin1357.line-blame',
      'woodfishhhh.better-project-tree',
      'jonah-chan.gitee',
      'rekanara.nvm-manager'
    ]
  },
  {
    id: 'editors',
    label: '编辑器与文档',
    detail: '白板画图、电子表格、Word 预览与图片标注',
    icon: FileEdit,
    pluginKeys: [
      'stablyai.orca-excalidraw',
      'stablyai.orca-spreadsheet',
      'stablyai.orca-docx',
      'stablyai.orca-image-markup',
      'hajubal.json-editor'
    ]
  },
  {
    id: 'themes',
    label: '外观与图标',
    detail: '热门配色主题与 VS Code / IDEA 图标包',
    icon: Palette,
    pluginKeys: [
      'stablyai.orca-catppuccin-theme',
      'stablyai.orca-one-dark-pro-theme',
      'xiaoclovemoney.idea-new-ui-themes',
      'heibaige123.vscode-icons',
      'luckjokerwang.nightwave-theme',
      'stablyai.orca-dracula-theme'
    ]
  }
]

export function WindowsCuratedPluginsSection({
  entries,
  cardHandlers
}: {
  entries: readonly PluginListEntry[]
  cardHandlers: CatalogCardHandlers
}): React.JSX.Element | null {
  const [activeCategory, setActiveCategory] = useState<CuratedCategoryId>('agents')

  const entriesByKey = useMemo(() => {
    const map = new Map<string, PluginListEntry>()
    for (const entry of entries) {
      if (!entry.listing?.blockedByKillList) {
        map.set(entry.pluginKey, entry)
      }
    }
    return map
  }, [entries])

  const populatedCategories = useMemo(
    () =>
      WINDOWS_CURATED_CATEGORIES.map((category) => ({
        ...category,
        items: category.pluginKeys
          .map((key) => entriesByKey.get(key))
          .filter((entry): entry is PluginListEntry => Boolean(entry))
      })).filter((category) => category.items.length > 0),
    [entriesByKey]
  )

  if (populatedCategories.length === 0) {
    return null
  }

  const current =
    populatedCategories.find((category) => category.id === activeCategory) ??
    populatedCategories[0]!

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Sparkles className="size-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          <span>Windows 热门精选</span>
          <span className="font-normal text-muted-foreground">· {current.detail}</span>
        </div>
        <ToggleGroup
          type="single"
          variant="segmented"
          size="xs"
          spacing={1}
          value={current.id}
          onValueChange={(next) => {
            if (next) {
              setActiveCategory(next as CuratedCategoryId)
            }
          }}
          aria-label="Windows 精选分类"
          className="flex-wrap"
        >
          {populatedCategories.map((category) => {
            const Icon = category.icon
            return (
              <ToggleGroupItem key={category.id} value={category.id}>
                <Icon className="size-3" aria-hidden="true" />
                {category.label}
              </ToggleGroupItem>
            )
          })}
        </ToggleGroup>
      </div>
      <PluginListGroup layout="grid" title={current.label} showHeading={false}>
        {current.items.map((entry) => (
          <CatalogCard key={entry.pluginKey} entry={entry} handlers={cardHandlers} />
        ))}
      </PluginListGroup>
    </div>
  )
}
