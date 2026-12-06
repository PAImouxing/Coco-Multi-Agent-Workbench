import { useEffect, useId, useRef, useState } from 'react'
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
import { Label } from '@/components/ui/label'
import { useAppStore } from '@/store/index'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { resolveWindowCloseBehavior } from './window-close-behavior'
import {
  setWindowCloseChoiceHandler,
  type WindowCloseChoiceOutcome
} from './window-close-request-coordinator'

function isWindowsDesktop(): boolean {
  return getRendererAppPlatform() === 'win32' && !isWebClientLocation()
}

export default function CocoWindowCloseDialog(): React.JSX.Element {
  const checkboxId = useId()
  const [open, setOpen] = useState(false)
  const [rememberChoice, setRememberChoice] = useState(false)
  const resolverRef = useRef<((outcome: WindowCloseChoiceOutcome) => void) | null>(null)
  const updateSettings = useAppStore((state) => state.updateSettings)

  useEffect(() => {
    const settle = (outcome: WindowCloseChoiceOutcome): void => {
      const resolve = resolverRef.current
      resolverRef.current = null
      setOpen(false)
      resolve?.(outcome)
    }

    setWindowCloseChoiceHandler((data) => {
      // Explicit quits (tray Quit, Ctrl+Q, updater restart) must never be blocked by the close prompt.
      if (data.isQuitting || !isWindowsDesktop()) {
        return 'continue'
      }
      const behavior = resolveWindowCloseBehavior(useAppStore.getState().settings)
      if (behavior === 'quit') {
        return 'continue'
      }
      if (behavior === 'tray') {
        window.api.ui.hideWindowToTray()
        return 'handled'
      }
      return new Promise<WindowCloseChoiceOutcome>((resolve) => {
        resolverRef.current = resolve
        setRememberChoice(false)
        setOpen(true)
      })
    })

    return () => {
      setWindowCloseChoiceHandler(null)
      settle('cancel')
    }
  }, [])

  const resolveDialog = (outcome: WindowCloseChoiceOutcome): void => {
    const resolve = resolverRef.current
    resolverRef.current = null
    setOpen(false)
    resolve?.(outcome)
  }

  const handleMinimizeToTray = (): void => {
    if (rememberChoice) {
      void updateSettings({ windowCloseBehavior: 'tray', minimizeToTrayOnClose: true })
    }
    window.api.ui.hideWindowToTray()
    resolveDialog('handled')
  }

  const handleQuitApp = (): void => {
    if (rememberChoice) {
      void updateSettings({ windowCloseBehavior: 'quit', minimizeToTrayOnClose: false })
    }
    resolveDialog('continue')
  }

  const handleCancel = (): void => {
    resolveDialog('cancel')
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          handleCancel()
        }
      }}
    >
      <DialogContent className="max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="text-sm">关闭 Coco</DialogTitle>
          <DialogDescription className="text-xs">
            点击关闭按钮时，希望最小化到右下角系统托盘继续运行，还是直接关闭软件？
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <Checkbox
            id={checkboxId}
            checked={rememberChoice}
            onCheckedChange={(checked) => setRememberChoice(checked === true)}
          />
          <Label htmlFor={checkboxId} className="text-xs font-normal text-muted-foreground">
            记住我的选择，下次不再询问（可在设置 → 外观修改）
          </Label>
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleCancel}>
            取消
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={handleMinimizeToTray}>
            最小化到托盘
          </Button>
          <Button type="button" variant="destructive" size="sm" onClick={handleQuitApp}>
            关闭软件
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
