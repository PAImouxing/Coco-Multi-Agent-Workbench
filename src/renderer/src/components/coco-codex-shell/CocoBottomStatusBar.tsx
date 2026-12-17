import type React from 'react'
import { useCocoUsageBarController } from './use-coco-usage-bar-controller'
import { CocoStatusBarUsageArea } from './CocoStatusBarUsageArea'

export function CocoBottomStatusBar(): React.JSX.Element {
  const controller = useCocoUsageBarController()

  return (
    <footer className="coco-orca-statusbar" aria-label="底部状态条">
      <div className="coco-orca-sb-left">
        <CocoStatusBarUsageArea controller={controller} />
      </div>
    </footer>
  )
}
