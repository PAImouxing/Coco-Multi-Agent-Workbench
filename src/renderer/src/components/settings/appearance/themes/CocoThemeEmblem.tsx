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
      {themeId === 'whale-fantasy' && (
        <g stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 21c2.5-7 10-10 17-7 2.5 1 4.5 3 7 2.5-1.2 4-4.5 6.5-8.5 7.5-6 1.5-12.5 0-15.5-3z" />
          <circle cx="14" cy="17.5" r="1.5" fill={accent} stroke="none" />
          <path d="M9 26c4 1.5 14 1.5 18 0" stroke={accent} opacity="0.7" />
        </g>
      )}

      {themeId === 'rainy-night' && (
        <g stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 19a11 11 0 0 1 22 0H7z" />
          <path d="M18 8v19a2.5 2.5 0 0 1-5 0" />
          <path d="M11 24v3M24 23v4M27 11l-1.5 3" stroke={accent} />
        </g>
      )}

      {themeId === 'xinghai-heart' && (
        <g stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 5l3 9.5L30.5 18 21 21l-3 9.5L15 21 5.5 18 15 14.5z" stroke={accent} />
          <circle cx="18" cy="18" r="2.2" fill={color} stroke="none" />
        </g>
      )}

      {themeId === 'whale-senren' && (
        <g stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="18" cy="18" r="3" fill={accent} stroke="none" />
          <path d="M18 6c3 4 3 8 0 10-3-2-3-6 0-10zM18 30c3-4 3-8 0-10-3 2-3 6 0 10zM6 18c4-3 8-3 10 0-2 3-6 3-10 0zM30 18c-4-3-8-3-10 0 2 3 6 3 10 0z" />
        </g>
      )}

      {themeId === 'shorekeeper' && (
        <g stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 23c3-2.5 6-2.5 9 0s6 2.5 9 0 6-2.5 8 0" stroke={accent} />
          <path d="M18 6l2.4 6.6L27 15l-6.6 2.4L18 24l-2.4-6.6L9 15l6.6-2.4z" />
        </g>
      )}

      {themeId === 'cyber-neon' && (
        <g stroke={color} strokeWidth="1.6" strokeLinejoin="round">
          <polygon points="18,5 31,18 18,31 5,18" stroke={accent} />
          <polygon points="18,11 25,18 18,25 11,18" />
          <circle cx="18" cy="18" r="2" fill={accent} stroke="none" />
        </g>
      )}

      {themeId === 'silver-glass' && (
        <g stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="18,4 28,12 24,29 12,29 8,12" />
          <path d="M8 12l10 6 10-6M18 18v11" stroke={accent} opacity="0.85" />
        </g>
      )}
    </svg>
  )
}
