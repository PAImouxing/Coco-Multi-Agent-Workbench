import { useCallback, useEffect, useState } from 'react'
import { FolderOpen, Loader2, RefreshCw, Save, Sparkles, Unlink } from 'lucide-react'
import { toast } from 'sonner'
import type {
  MultiModelTeamGroup,
  TeamGroupMemoryPaths
} from '../../../../shared/orchestration/multi-model-team-groups'
import { Button } from '@/components/ui/button'

type TeamGroupMemoryTabProps = {
  group: MultiModelTeamGroup
  isolateWithinProject: boolean
  onUpdateProjectDir: (projectDir: string | null) => void
  onMemoryPathsChange: (paths: TeamGroupMemoryPaths | null) => void
  onSkillSyncedChange: (synced: boolean) => void
}

export function TeamGroupMemoryTab({
  group,
  isolateWithinProject,
  onUpdateProjectDir,
  onMemoryPathsChange,
  onSkillSyncedChange
}: TeamGroupMemoryTabProps): React.JSX.Element {
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [initialized, setInitialized] = useState(false)
  const [paths, setPaths] = useState<TeamGroupMemoryPaths | null>(null)
  const [baseline, setBaseline] = useState('')
  const [stateLog, setStateLog] = useState('')
  const [errorText, setErrorText] = useState<string | null>(null)

  const loadMemory = useCallback(async () => {
    setLoading(true)
    setErrorText(null)
    try {
      const res = await window.api.skills.teamGroupReadMemory({
        groupId: group.id,
        projectDir: group.projectDir,
        isolateWithinProject,
        skillId: group.skillId
      })
      if (!res.ok) {
        setErrorText(res.error)
        setPaths(null)
        onMemoryPathsChange(null)
        return
      }
      setPaths(res.paths)
      setInitialized(res.initialized)
      setBaseline(res.baseline)
      setStateLog(res.stateLog)
      onMemoryPathsChange(res.paths)
      if (typeof res.skillSynced === 'boolean') {
        onSkillSyncedChange(res.skillSynced)
      }
    } finally {
      setLoading(false)
    }
  }, [
    group.id,
    group.projectDir,
    group.skillId,
    isolateWithinProject,
    onMemoryPathsChange,
    onSkillSyncedChange
  ])

  useEffect(() => {
    void loadMemory()
  }, [loadMemory])

  const handleInit = async (): Promise<void> => {
    setSaving(true)
    try {
      const res = await window.api.skills.teamGroupInitMemory({
        groupId: group.id,
        groupName: group.name,
        projectDir: group.projectDir,
        isolateWithinProject
      })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      const note =
        res.createdFiles.length > 0
          ? `已创建 ${res.createdFiles.join('、')}`
          : '记忆库已存在（未覆盖原有文件）'
      toast.success(res.gitExcludeUpdated ? `${note}，已写入 .git/info/exclude` : note)
      await loadMemory()
    } finally {
      setSaving(false)
    }
  }

  const handleSave = async (): Promise<void> => {
    setSaving(true)
    try {
      const res = await window.api.skills.teamGroupSaveMemory({
        groupId: group.id,
        projectDir: group.projectDir,
        isolateWithinProject,
        baseline,
        stateLog
      })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      setInitialized(true)
      toast.success('已保存本群记忆库（BASELINE.md / STATE_LOG.md）')
    } finally {
      setSaving(false)
    }
  }

  const handlePickProjectDir = async (): Promise<void> => {
    const picked = await window.api.skills.teamGroupPickProjectDir()
    if (picked) {
      onUpdateProjectDir(picked)
    }
  }

  const handleOpenFolder = async (): Promise<void> => {
    const res = await window.api.skills.teamGroupOpenMemoryDir({
      groupId: group.id,
      projectDir: group.projectDir,
      isolateWithinProject
    })
    if (!res.ok) {
      toast.error(res.error)
    }
  }

  return (
    <div className="space-y-4 pb-10">
      <div className="rounded-lg border border-border/60 bg-card/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs font-semibold text-foreground">本群独立记忆库位置</div>
            <div className="truncate font-mono text-[11px] text-muted-foreground">
              {paths?.memoryDir ?? '加载中…'}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => void handlePickProjectDir()}
            >
              <FolderOpen className="size-3" />
              {group.projectDir ? '更换项目目录' : '绑定项目目录'}
            </Button>
            {group.projectDir ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => onUpdateProjectDir(null)}
              >
                <Unlink className="size-3" />
                解绑
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => void handleOpenFolder()}
            >
              打开目录
            </Button>
            <Button type="button" variant="outline" size="xs" onClick={() => void loadMemory()}>
              <RefreshCw className="size-3" />
              重载
            </Button>
            <Button
              type="button"
              variant="default"
              size="xs"
              disabled={saving}
              onClick={() => void handleInit()}
            >
              <Sparkles className="size-3" />
              {initialized ? '补全缺失文件' : '一键初始化记忆库'}
            </Button>
          </div>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          {isolateWithinProject
            ? `检测到多个群组共用同一项目目录，已自动隔离至 .project-memory/groups/${group.id} 防止记忆互相覆盖。`
            : `绑定项目目录时落盘至 .project-memory/ 并自动写入 .git/info/exclude（且本群技能仅写项目内、零全局污染）；未绑定时隔离在 ~/.coco/team-groups/${group.id}/memory。`}
        </p>
        {errorText ? <p className="mt-2 text-xs text-destructive">{errorText}</p> : null}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          正在读取群记忆库…
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-foreground">
                BASELINE.md（本群基线大纲与铁律）
              </label>
              <Button
                type="button"
                variant="default"
                size="xs"
                disabled={saving}
                onClick={() => void handleSave()}
              >
                <Save className="size-3" />
                保存记忆库
              </Button>
            </div>
            <textarea
              value={baseline}
              onChange={(e) => setBaseline(e.target.value)}
              rows={9}
              placeholder="点击上方「一键初始化记忆库」生成标准基线模板，或直接在此编写…"
              className="w-full rounded-md border border-border/70 bg-background p-3 font-mono text-xs leading-relaxed text-foreground outline-none focus:border-foreground/40"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              STATE_LOG.md（倒序滚动变更日志，保留最近 10 条）
            </label>
            <textarea
              value={stateLog}
              onChange={(e) => setStateLog(e.target.value)}
              rows={9}
              placeholder="每次实质修改后自动倒序记录在此…"
              className="w-full rounded-md border border-border/70 bg-background p-3 font-mono text-xs leading-relaxed text-foreground outline-none focus:border-foreground/40"
            />
          </div>
        </div>
      )}
    </div>
  )
}
