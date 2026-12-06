import type { CocoThemeId } from './coco-theme-types'

type EvaUnitWatermarkProps = {
  themeId: CocoThemeId
}

export function CocoEvaUnitWatermark({ themeId }: EvaUnitWatermarkProps): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 600 600"
      fill="none"
      stroke="currentColor"
      className="coco-eva-geometry-svg"
      data-theme-watermark={themeId}
      aria-hidden="true"
    >
      <circle cx="300" cy="300" r="228" strokeWidth="1" strokeDasharray="6 12" opacity="0.3" />
    </svg>
  )
}
