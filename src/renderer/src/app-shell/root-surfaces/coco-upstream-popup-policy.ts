/**
 * Coco v2 纯净外壳的上游自动弹窗白名单总闸。
 *
 * 原则：
 * - 在 Coco 外壳下，全面屏蔽上游 Orca 遗留的推广弹窗、漫游气泡、遥测横幅、
 *   Orca 云账户登出卡与带 Orca 品牌/旧路径的自动 Nudge，避免打扰与路径错位。
 * - 仅放行已完成 Coco 定制的首次引导（OnboardingFlow）、Coco-Releases 更新卡（UpdateCard）、
 *   关窗确认（CocoWindowCloseDialog）以及用户主动点击打开的业务弹窗。
 */
export const COCO_SUPPRESSED_UPSTREAM_POPUP_SURFACES = [
  'feature-tips',
  'feature-wall',
  'setup-guide',
  'chat-ui-here-corner-card',
  'contextual-tour-overlay',
  'telemetry-first-launch-banner',
  'skill-freshness-nudge',
  'agent-hook-consent-card',
  'codex-shared-settings-notice-card',
  'mcp-stale-terminals-startup-offer',
  'language-pack-discovery',
  'unexpected-signout-card'
] as const

export function shouldAllowUpstreamAutoPopups(cocoCodexShellEnabled: boolean): boolean {
  return !cocoCodexShellEnabled
}
