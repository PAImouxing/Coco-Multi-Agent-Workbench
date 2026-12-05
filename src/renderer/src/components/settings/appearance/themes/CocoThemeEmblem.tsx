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
      {themeId === 'unit00' && (
        <g stroke={color} strokeWidth="1.6" strokeLinejoin="round">
          <polygon points="18,3 31,10.5 31,25.5 18,33 5,25.5 5,10.5" />
          <circle cx="18" cy="18" r="5.5" stroke={accent} />
          <circle cx="18" cy="18" r="2" fill={accent} stroke="none" />
          <path d="M18 3v6M18 27v6M5 18h5M26 18h5" strokeOpacity="0.6" />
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

      {themeId === 'unit02' && (
        <g stroke={color} strokeWidth="1.6" strokeLinejoin="round">
          <polygon points="18,4 32,16 26,31 18,26 10,31 4,16" />
          <circle cx="13" cy="16" r="1.8" fill={accent} stroke="none" />
          <circle cx="16.5" cy="14.5" r="1.4" fill={accent} stroke="none" />
          <circle cx="19.5" cy="14.5" r="1.4" fill={accent} stroke="none" />
          <circle cx="23" cy="16" r="1.8" fill={accent} stroke="none" />
          <path d="M12 22h12" stroke={accent} />
        </g>
      )}

      {themeId === 'unit01' && (
        <g stroke={color} strokeWidth="1.6" strokeLinejoin="round">
          <path d="M18 3l3 10 9 4-4 12-8 4-8-4-4-12 9-4z" />
          <polyline
            points="10,21 14,21 16,16 19,25 22,19 26,21"
            stroke={accent}
            strokeWidth="1.8"
          />
        </g>
      )}

      {themeId === 'frieren' && (
        <g stroke={color} strokeWidth="1.5" strokeLinejoin="round">
          <circle cx="18" cy="18" r="13.5" strokeOpacity="0.7" />
          <polygon points="18,6 28,23.5 8,23.5" />
          <polygon points="18,30 28,12.5 8,12.5" stroke={accent} />
          <circle cx="18" cy="18" r="2.5" fill={accent} stroke="none" />
        </g>
      )}

      {themeId === 'zerotwo' && (
        <g stroke={color} strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
          <path d="M12 16L9 5l6 8M24 16l3-11-6 8" stroke={accent} />
          <polygon points="18,11 28,21 18,31 8,21" />
          <circle cx="18" cy="21" r="2.5" fill={accent} stroke="none" />
        </g>
      )}

      {themeId === 'rem' && (
        <g stroke={color} strokeWidth="1.6" strokeLinecap="round">
          <path d="M18 4v28M4 18h28M8 8l20 20M28 8L8 28" />
          <circle cx="18" cy="18" r="4.5" fill={accent} fillOpacity="0.25" stroke={accent} />
        </g>
      )}

      {themeId === 'lucy' && (
        <g stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 6a12 12 0 1 0 0 24 9 9 0 1 1 0-24z" stroke={accent} />
          <path d="M16 14h6l3 4h5M16 22h5l3-2h6" />
          <circle cx="30" cy="18" r="1.8" fill={accent} stroke="none" />
        </g>
      )}

      {themeId === 'gojo' && (
        <g stroke={color} strokeWidth="1.6">
          <circle cx="18" cy="18" r="13" strokeOpacity="0.65" />
          <circle cx="18" cy="18" r="8" stroke={accent} strokeDasharray="3 2" />
          <path
            d="M11 18c0-3 3.5-3 7 0s7 3 7 0-3.5-3-7 0-7 3-7 0z"
            stroke={accent}
            strokeWidth="1.8"
          />
        </g>
      )}

      {themeId === 'rhine' && (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {/* Open-cell hexagon inspired by Rhine Lab research emblem */}
          <path d="M18 4L30 11v10M30 25L18 32 6 25V15" />
          <path d="M18 11l6 3.5v7L18 25l-6-3.5v-7z" stroke={accent} />
          <circle cx="18" cy="18" r="2.2" fill={accent} stroke="none" />
        </g>
      )}

      {themeId === 'prism' && (
        <g stroke={color} strokeWidth="1.6" strokeLinejoin="round">
          <polygon points="18,4 31,18 18,32 5,18" />
          <polyline points="18,4 22,18 18,32" stroke={accent} />
          <line x1="5" y1="18" x2="31" y2="18" strokeOpacity="0.65" />
        </g>
      )}

      {themeId === 'raiden' && (
        <g stroke={color} strokeWidth="1.6" strokeLinecap="round">
          <circle cx="18" cy="18" r="13" strokeOpacity="0.7" />
          <circle cx="18" cy="11" r="2.4" fill={accent} stroke="none" />
          <circle cx="12" cy="21.5" r="2.4" fill={accent} stroke="none" />
          <circle cx="24" cy="21.5" r="2.4" fill={accent} stroke="none" />
          <path d="M18 11c3 1 5 4 4 7M12 21.5c1-3 4-5 7-4M24 21.5c-3 1-6-1-6.5-4" stroke={accent} />
        </g>
      )}
    </svg>
  )
}
