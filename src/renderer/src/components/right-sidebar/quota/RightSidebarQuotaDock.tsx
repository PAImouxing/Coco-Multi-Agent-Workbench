import type React from 'react'

export function RightSidebarQuotaDock(_props: { open: boolean }): React.JSX.Element | null {
  // Why: Coco v2 永锁浅色壳，额度入口已收敛至侧栏 Popover，不再挂载经典右侧额度面板。
  return null
}
