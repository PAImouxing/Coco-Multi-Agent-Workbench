import React, { useEffect, useState } from 'react'
import { Download, RefreshCw, Sparkles, X } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { Button } from '@/components/ui/button'
import { getReleaseNotesUrlForVersion } from '../../../../../shared/updater/release-channel'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { resolveUpdateReminderModalState } from './update-reminder-modal-model'

export function UpdateReminderModal(): React.JSX.Element | null {
  const status = useAppStore((state) => state.updateStatus)
  const changelog = useAppStore((state) => state.updateChangelog)
  // Intentionally kept in memory only: re-appears on every app restart until upgraded to latest.
  const [snoozedVersion, setSnoozedVersion] = useState<string | null>(null)
  const [currentVersion, setCurrentVersion] = useState<string | null>(null)
  const [actionBusy, setActionBusy] = useState(false)

  useEffect(() => {
    let active = true
    void window.api.updater
      .getVersion()
      .then((version) => {
        if (active) {
          setCurrentVersion(version)
        }
      })
      .catch(() => {
        // Ignore version lookup failures.
      })
    return () => {
      active = false
    }
  }, [])

  const modal = resolveUpdateReminderModalState(status, snoozedVersion)
  if (!modal.visible || !modal.version) {
    return null
  }

  const releaseNotesUrl =
    changelog?.release.releaseNotesUrl ?? getReleaseNotesUrlForVersion(modal.version)

  const handleDownload = (): void => {
    setActionBusy(true)
    void window.api.updater
      .download()
      .catch(console.error)
      .finally(() => setActionBusy(false))
  }

  const handleInstall = (): void => {
    setActionBusy(true)
    void window.api.updater
      .quitAndInstall()
      .catch(console.error)
      .finally(() => setActionBusy(false))
  }

  const handleSnoozeSession = (): void => {
    setSnoozedVersion(modal.version)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="发现 Coco 新版本"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 text-card-foreground shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-foreground">发现 Coco 新版本</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {currentVersion
                  ? `当前版本 v${currentVersion} → 最新版本 v${modal.version}`
                  : `最新版本 v${modal.version} 已发布`}
              </p>
            </div>
          </div>
          {modal.phase !== 'downloading' && !modal.installing ? (
            <button
              type="button"
              onClick={handleSnoozeSession}
              aria-label="本次稍后提醒"
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <div className="mt-4 space-y-2.5 text-xs leading-relaxed text-muted-foreground">
          {changelog?.release.description ? (
            <p className="max-h-28 overflow-y-auto scrollbar-sleek rounded-md border border-border/70 bg-muted/30 p-2.5 text-foreground/90">
              {changelog.release.description}
            </p>
          ) : (
            <p>
              建议立即升级至最新版本以获取最新功能与问题修复。未安装最新版本前，每次打开 Coco
              都会继续提醒。
            </p>
          )}

          {modal.phase === 'downloading' ? (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-foreground">
                <span>正在下载更新包…</span>
                <span className="tabular-nums">{modal.percent}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-200"
                  style={{ width: `${modal.percent}%` }}
                />
              </div>
            </div>
          ) : null}

          {modal.phase === 'downloaded' ? (
            <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-emerald-700 dark:text-emerald-300">
              {modal.installing
                ? '正在准备安装并重启 Coco…'
                : '更新包已下载完成，点击下方按钮即可覆盖安装并重启。'}
            </div>
          ) : null}

          {modal.phase === 'error' && modal.errorMessage ? (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-700 dark:text-amber-300">
              更新遇到问题：{modal.errorMessage}
            </div>
          ) : null}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void openAppHttpLink(releaseNotesUrl)}
            className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            查看更新说明
          </button>

          <div className="flex items-center gap-2">
            {modal.phase !== 'downloading' && !modal.installing ? (
              <Button variant="outline" size="sm" onClick={handleSnoozeSession}>
                本次稍后提醒
              </Button>
            ) : null}

            {modal.phase === 'available' || modal.phase === 'error' ? (
              <Button size="sm" onClick={handleDownload} disabled={actionBusy}>
                <Download className="mr-1.5 h-3.5 w-3.5" />
                立即下载更新
              </Button>
            ) : null}

            {modal.phase === 'downloading' ? (
              <Button size="sm" disabled>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                下载中 {modal.percent}%
              </Button>
            ) : null}

            {modal.phase === 'downloaded' ? (
              <Button size="sm" onClick={handleInstall} disabled={actionBusy || modal.installing}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                {modal.installing ? '正在安装…' : '立即重启并安装'}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
