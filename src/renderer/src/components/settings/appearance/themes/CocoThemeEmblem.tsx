import type { CocoThemeId } from './coco-theme-types'

type EmblemProps = {
  themeId: CocoThemeId
  color?: string
  accentColor?: string
  className?: string
}

export function CocoThemeEmblem({
  themeId,
  color = 'currentColor',
  accentColor,
  className = 'size-6'
}: EmblemProps): React.JSX.Element {
  const accent = accentColor ?? color
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {themeId === 'asuka' && (
        <g stroke={color} strokeWidth="1.6" strokeLinejoin="round">
          <polygon points="18,4 32,16 26,31 18,26 10,31 4,16" />
          <circle cx="13" cy="16" r="1.8" fill={accent} stroke="none" />
          <circle cx="23" cy="16" r="1.8" fill={accent} stroke="none" />
          <path d="M12 22h12" stroke={accent} />
        </g>
      )}

      {themeId === 'miku' && (
        <g stroke={color} strokeWidth="1.7" strokeLinecap="round">
          <path d="M7 22v-5a11 11 0 0 1 22 0v5" />
          <rect x="4.5" y="19" width="4" height="9" rx="2" fill={accent} stroke="none" />
          <rect x="27.5" y="19" width="4" height="9" rx="2" fill={accent} stroke="none" />
          <path d="M13 24v-7M18 26V13M23 24v-9" stroke={color} strokeWidth="2" />
        </g>
      )}

      {themeId === 'isekai' && (
        <g stroke={color} strokeWidth="1.6" strokeLinejoin="round">
          <path d="M18 4l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" />
          <circle cx="18" cy="18" r="3" fill={accent} stroke="none" />
        </g>
      )}

      {themeId === 'lucy' && (
        <g stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 6a12 12 0 1 0 0 24 9 9 0 1 1 0-24z" stroke={accent} />
          <path d="M16 14h6l3 4h5M16 22h5l3-2h6" />
          <circle cx="30" cy="18" r="1.8" fill={accent} stroke="none" />
        </g>
      )}

      {themeId === 'madoka' && (
        <g stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="18" cy="18" r="12" strokeOpacity="0.65" />
          <path d="M18 7l2.6 7.4L28 17l-7.4 2.6L18 27l-2.6-7.4L8 17l7.4-2.6z" stroke={accent} />
          <circle cx="18" cy="17" r="2.2" fill={accent} stroke="none" />
        </g>
      )}

      {themeId === 'sora' && (
        <g stroke={color} strokeWidth="1.8" strokeLinejoin="miter">
          <polygon points="18,3 33,18 18,33 3,18" />
          <path d="M18 8v20M8 18h20" stroke={accent} strokeWidth="1.4" />
          <circle cx="18" cy="18" r="2.5" fill={accent} stroke="none" />
        </g>
      )}
    </svg>
  )
}
