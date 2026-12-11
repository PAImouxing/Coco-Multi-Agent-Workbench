import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, Copy, Loader2, RefreshCw, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  formatSanitizedHealthReport,
  type CocoHealthCategory,
  type CocoHealthFixAction,
  type CocoHealthReport
} from '../../../../shared/health-center/coco-health-types'
import { COCO_MULTI_MODEL_TEAM_SKILL_ID } from '../../../../shared/orchestration/multi-model-team-preset'
import { normalizeMultiModelTeamWorkspace } from '../../../../shared/orchestration/multi-model-team-groups'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store/index'
import { HealthCheckGroupCard } from './HealthCheckGroupCard'

const CATEGORY_META: readonly {
  key: CocoHealthCategory
  title: string
  description: string
}[] = [
  {
    key: 'agents',
    title: '代理 CLI 与登录态',
    description: '检查本机已安装的编码代理 CLI 及其鉴权登录状态'
  },
  {
    key: 'network',
    title: '网络与 Skill 市场连通性',
    description: '短超时实测 GitHub API 连通性与系统代理配置，避免安装或拉取静默卡死'
  },
  {
    key: 'team',
    title: '多模型协同与防串群检查',
    description: '扫描旧版全局冲突技能残留及当前协同群绑定目录有效性'
  },
  {
    key: 'environment',
    title: 'Git、工具链与磁盘空间',
    description: '聚合本机 Git、项目依赖工具及磁盘可用空间检测'
  }
]

export default function HealthCenterPage(
  props: {
    onOpenTeam?: () => void
  } = {}
): React.JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const closeHealthPage = useAppStore((s) => s.closeHealthPage)
  const openTeamPage = useAppStore((s) => s.openTeamPage)

  const activeProjectDir = useMemo(() => {
    const workspace = normalizeMultiModelTeamWorkspace(
      settings?.multiModelTeamWorkspace,
      settings?.multiModelTeamPreset
    )
    const activeGroup =
      workspace.groups.find((g) => g.id === workspace.activeGroupId) ?? workspace.groups[0]
    return activeGroup?.projectDir ?? null
  }, [settings?.multiModelTeamPreset, settings?.multiModelTeamWorkspace])

  const [report, setReport] = useState<CocoHealthReport | null>(null)
  const [loading, setLoading] = useState(false)
  const [fixing, setFixing] = useState(false)

  const runCheck = useCallback(async () => {
    setLoading(true)
    try {
      const next = await window.api.skills.runHealthCheck({ projectDir: activeProjectDir })
      setReport(next)
    } catch (err) {
      toast.error(`环境体检失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setLoading(false)
    }
  }, [activeProjectDir])

  useEffect(() => {
    void runCheck()
  }, [runCheck])

  const handleFixAction = async (action: CocoHealthFixAction): Promise<void> => {
    if (action.kind === 'copy-command') {
      await navigator.clipboard.writeText(action.command)
      toast.success(`已复制命令：${action.command}`)
      return
    }
    if (action.kind === 'open-team-settings') {
      if (props.onOpenTeam) {
        props.onOpenTeam()
      } else {
        openTeamPage()
      }
      return
    }
    if (action.kind === 'recheck') {
      await runCheck()
      return
    }
    if (action.kind === 'clean-legacy-skill') {
      setFixing(true)
      try {
        const res = await window.api.skills.marketplaceUninstall(COCO_MULTI_MODEL_TEAM_SKILL_ID)
        if (res.ok) {
          toast.success('已一键清理旧版全局单团队技能 coco-multi-model-team')
          await runCheck()
        } else {
          toast.error(res.error)
        }
      } finally {
        setFixing(false)
      }
    }
  }

  const handleCopyReport = async (): Promise<void> => {
    if (!report) {
      return
    }
    await navigator.clipboard.writeText(formatSanitizedHealthReport(report))
    toast.success('已复制脱敏诊断报告（已自动移除敏感凭据）')
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-background text-foreground">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/60 px-5 py-3">
        <div className="flex items-center gap-2">
          <Activity className="size-4 text-primary" />
          <h1 className="text-sm font-semibold">环境体检与自愈中心</h1>
          {report ? (
            <span className="rounded bg-muted px-2 py-0.5 text-[11px] tabular-nums text-muted-foreground">
              通过 {report.summaryCounts.pass} · 告警 {report.summaryCounts.warn} · 失败{' '}
              {report.summaryCounts.fail}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={!report || loading}
            onClick={() => void handleCopyReport()}
          >
            <Copy className="size-3" />
            复制脱敏诊断报告
          </Button>
          <Button
            type="button"
            variant="default"
            size="xs"
            disabled={loading || fixing}
            onClick={() => void runCheck()}
          >
            {loading ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <RefreshCw className="size-3" />
            )}
            重新体检
          </Button>
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label="关闭环境体检中心"
            onClick={closeHealthPage}
          >
            <X className="size-4" />
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-sleek px-5 py-4">
        <div className="mx-auto max-w-4xl space-y-4 pb-8">
          {loading && !report ? (
            <div className="flex items-center justify-center gap-2 rounded-lg border border-border/60 bg-muted/20 py-12 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              正在并行检测本机代理 CLI、网络连通性、Git 工具链与多群配置...
            </div>
          ) : null}

          {report
            ? CATEGORY_META.map((cat) => (
                <HealthCheckGroupCard
                  key={cat.key}
                  title={cat.title}
                  description={cat.description}
                  items={report.items.filter((item) => item.category === cat.key)}
                  busy={loading || fixing}
                  onRunFix={(action) => void handleFixAction(action)}
                />
              ))
            : null}
        </div>
      </div>
    </div>
  )
}
