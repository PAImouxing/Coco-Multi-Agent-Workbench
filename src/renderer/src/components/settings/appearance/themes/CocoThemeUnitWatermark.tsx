import type { CocoThemeId } from './coco-theme-types'

type ThemeUnitWatermarkProps = {
  themeId: CocoThemeId
}

export function CocoThemeUnitWatermark({ themeId }: ThemeUnitWatermarkProps): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 600 600"
      fill="none"
      stroke="currentColor"
      className="coco-eva-geometry-svg"
      data-theme-watermark={themeId}
      aria-hidden="true"
    >
      <circle cx="300" cy="300" r="228" strokeWidth="1" strokeDasharray="6 12" opacity="0.35" />
      <circle cx="300" cy="300" r="186" strokeWidth="1" opacity="0.22" />
    </svg>
  )
}
