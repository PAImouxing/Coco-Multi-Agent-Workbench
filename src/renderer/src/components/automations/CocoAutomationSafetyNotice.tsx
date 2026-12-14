import React from 'react'
import { ShieldCheck } from 'lucide-react'
import { useAppStore } from '@/store/index'

export function CocoAutomationSafetyNotice(): React.JSX.Element {
  const openSettingsPage = useAppStore((s) => s.openSettingsPage)
  const openSettingsTarget = useAppStore((s) => s.openSettingsTarget)

  const handleOpenApiSettings = (): void => {
    openSettingsTarget({ pane: 'agents', repoId: null })
    openSettingsPage()
  }

  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      <div className="flex min-w-0 items-center gap-2">
        <ShieldCheck className="size-3.5 shrink-0 text-foreground/70" />
        <span className="leading-relaxed">
          定时任务仅使用官方 API Key 在 Coco
          运行期间执行，当前仅支持只读分析本机项目（不会自动修改文件），禁止使用登录态 CLI
          以防封号。
        </span>
      </div>
      <button
        type="button"
        onClick={handleOpenApiSettings}
        className="shrink-0 font-medium text-foreground underline-offset-4 hover:underline"
      >
        检查 API Key →
      </button>
    </div>
  )
}
