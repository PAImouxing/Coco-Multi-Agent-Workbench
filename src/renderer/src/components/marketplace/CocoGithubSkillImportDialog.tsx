import { useState } from 'react'
import { Download, FolderGit2, Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'

type ScannedSkillItem = {
  skillId: string
  repoPath: string
  rawSkillUrl: string
  fileCount: number
  hasScripts: boolean
}

type CocoGithubSkillImportDialogProps = {
  open: boolean
  installedSkillSet: ReadonlySet<string>
  onClose: () => void
  onInstalled: () => Promise<void>
}

const DEFAULT_REPO_URL = 'https://github.com/anthropics/skills'

export function CocoGithubSkillImportDialog({
  open,
  installedSkillSet,
  onClose,
  onInstalled
}: CocoGithubSkillImportDialogProps): React.JSX.Element {
  const [repoInput, setRepoInput] = useState(DEFAULT_REPO_URL)
  const [scanning, setScanning] = useState(false)
  const [installing, setInstalling] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)
  const [scannedRepo, setScannedRepo] = useState<{
    owner: string
    repo: string
    ref: string
    skills: ScannedSkillItem[]
  } | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())

  const handleScan = async (overrideUrl?: string): Promise<void> => {
    const target = (overrideUrl ?? repoInput).trim()
    if (!target) {
      setScanError('请输入 GitHub 仓库地址。')
      return
    }
    setScanning(true)
    setScanError(null)
    try {
      const res = await window.api.skills.marketplaceScanGithubRepo(target)
      if (!res.ok) {
        setScannedRepo(null)
        setSelectedIds(new Set())
        setScanError(res.error)
        return
      }
      setScannedRepo({ owner: res.owner, repo: res.repo, ref: res.ref, skills: res.skills })
      setSelectedIds(new Set(res.skills.map((item) => item.skillId)))
    } catch (error) {
      setScanError(`扫描失败：${String(error)}`)
    } finally {
      setScanning(false)
    }
  }

  const toggleSkill = (skillId: string): void => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(skillId)) {
        next.delete(skillId)
      } else {
        next.add(skillId)
      }
      return next
    })
  }

  const toggleAll = (): void => {
    if (!scannedRepo) {
      return
    }
    if (selectedIds.size === scannedRepo.skills.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(scannedRepo.skills.map((item) => item.skillId)))
    }
  }

  const handleInstallSelected = async (): Promise<void> => {
    if (!scannedRepo || selectedIds.size === 0) {
      return
    }
    setInstalling(true)
    let okCount = 0
    let totalFiles = 0
    let firstError: string | null = null
    try {
      const targets = scannedRepo.skills.filter((item) => selectedIds.has(item.skillId))
      for (const item of targets) {
        const res = await window.api.skills.marketplaceInstall({
          skillId: item.skillId,
          rawSkillUrl: item.rawSkillUrl
        })
        if (res.ok) {
          okCount++
          totalFiles += res.installedFileCount ?? 1
        } else if (!firstError) {
          firstError = `${item.skillId}: ${res.error}`
        }
      }
      await onInstalled()
      if (okCount > 0) {
        toast.success(`已完成 ${okCount} 个技能整包安装/更新（共写入 ${totalFiles} 个文件）`)
      }
      if (firstError) {
        toast.error(`部分技能安装失败：${firstError}`)
      }
      if (okCount > 0 && !firstError) {
        onClose()
      }
    } finally {
      setInstalling(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen && !installing) {
          onClose()
        }
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm">
            <FolderGit2 className="size-4 text-primary" />
            从 GitHub 仓库导入 / 更新技能包
          </DialogTitle>
          <DialogDescription className="text-xs">
            输入任意符合 Agent Skills 规范的公开 GitHub 仓库，自动扫描并整包安装 SKILL.md 与配套
            scripts/、references/。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Input
              value={repoInput}
              onChange={(event) => setRepoInput(event.target.value)}
              placeholder="https://github.com/anthropics/skills"
              disabled={scanning || installing}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  void handleScan()
                }
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={scanning || installing}
              onClick={() => void handleScan()}
            >
              {scanning ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <RefreshCw className="size-3.5" />
              )}
              扫描
            </Button>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>快捷填入：</span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={scanning || installing}
              onClick={() => {
                setRepoInput(DEFAULT_REPO_URL)
                void handleScan(DEFAULT_REPO_URL)
              }}
            >
              anthropics/skills（官方 19 项）
            </Button>
          </div>

          {scanError ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {scanError}
            </div>
          ) : null}

          {scannedRepo ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {scannedRepo.owner}/{scannedRepo.repo} ({scannedRepo.ref}) · 发现{' '}
                  {scannedRepo.skills.length} 个技能
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={installing}
                  onClick={toggleAll}
                >
                  {selectedIds.size === scannedRepo.skills.length ? '取消全选' : '全选'}
                </Button>
              </div>
              <div className="max-h-64 space-y-1.5 overflow-y-auto scrollbar-sleek rounded-md border border-border p-2">
                {scannedRepo.skills.map((item) => {
                  const checked = selectedIds.has(item.skillId)
                  const installed = installedSkillSet.has(item.skillId)
                  return (
                    <label
                      key={item.skillId}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-muted/60"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Checkbox
                          checked={checked}
                          disabled={installing}
                          onCheckedChange={() => toggleSkill(item.skillId)}
                        />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-foreground">{item.skillId}</div>
                          <div className="truncate text-muted-foreground">{item.repoPath}</div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {item.hasScripts ? (
                          <Badge variant="secondary" className="text-3xs">
                            含 scripts/
                          </Badge>
                        ) : null}
                        <Badge variant="outline" className="text-3xs">
                          {item.fileCount} 文件
                        </Badge>
                        {installed ? (
                          <Badge variant="outline" className="text-3xs text-primary">
                            已装·可更新
                          </Badge>
                        ) : null}
                      </div>
                    </label>
                  )
                })}
              </div>
            </div>
          ) : null}
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" size="sm" disabled={installing} onClick={onClose}>
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!scannedRepo || selectedIds.size === 0 || installing}
            onClick={() => void handleInstallSelected()}
          >
            {installing ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Download className="size-3.5" />
            )}
            {installing ? '正在整包安装…' : `整包安装 / 更新所选（${selectedIds.size}）`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
