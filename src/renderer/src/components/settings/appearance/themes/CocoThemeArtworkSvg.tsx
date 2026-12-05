import type { CocoThemeId } from './coco-theme-types'

type ArtworkProps = {
  themeId: CocoThemeId
  strokeColor: string
  accentColor: string
}

export function CocoThemeArtworkSvg({
  themeId,
  strokeColor,
  accentColor
}: ArtworkProps): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 560 640"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="h-full w-full select-none"
      aria-hidden="true"
    >
      {/* Common subtle telemetry frame */}
      <g stroke={strokeColor} strokeOpacity="0.35" strokeWidth="1">
        <path d="M40 580 L520 580 M440 40 L520 40 L520 120" />
        <path d="M90 60 L520 60" strokeDasharray="4 6" />
        <circle cx="480" cy="84" r="3.5" fill={accentColor} fillOpacity="0.6" />
      </g>

      {themeId === 'unit00' && (
        <g stroke={strokeColor} strokeWidth="1.6">
          {/* Unit-00 hexagonal sync grid + proto mono-eye + Rei bob-hair silhouette curves */}
          <polygon points="310,120 420,184 420,312 310,376 200,312 200,184" strokeOpacity="0.7" />
          <polygon
            points="310,152 392,200 392,296 310,344 228,296 228,200"
            strokeDasharray="6 4"
            strokeOpacity="0.55"
          />
          <circle cx="310" cy="248" r="56" stroke={accentColor} strokeWidth="2.2" />
          <circle cx="310" cy="248" r="22" fill={accentColor} fillOpacity="0.16" />
          <path
            d="M180 490 C190 360 225 220 310 195 C395 220 430 360 440 490"
            strokeOpacity="0.8"
          />
          <path
            d="M235 470 C248 395 270 355 310 350 C350 355 372 395 385 470"
            strokeOpacity="0.6"
          />
          <path d="M150 248 L225 248 M395 248 L470 248 M310 92 L310 165" strokeOpacity="0.5" />
          <text
            x="242"
            y="545"
            fill={strokeColor}
            fontSize="54"
            fontWeight="700"
            letterSpacing="8"
            opacity="0.45"
          >
            00
          </text>
        </g>
      )}

      {themeId === 'miku' && (
        <g stroke={strokeColor} strokeWidth="1.8">
          {/* Twin-tail ribbon curves + Vocaloid 01 equalizer bars + headphone rings */}
          <path
            d="M295 160 C200 185 135 280 110 470 C145 430 185 370 215 290"
            strokeOpacity="0.85"
          />
          <path
            d="M325 160 C420 185 485 280 510 470 C475 430 435 370 405 290"
            strokeOpacity="0.85"
          />
          <circle cx="310" cy="235" r="78" strokeOpacity="0.6" />
          <circle
            cx="310"
            cy="235"
            r="96"
            strokeDasharray="10 6"
            stroke={accentColor}
            strokeOpacity="0.65"
          />
          <rect
            x="218"
            y="205"
            width="16"
            height="58"
            rx="8"
            fill={accentColor}
            fillOpacity="0.25"
          />
          <rect
            x="386"
            y="205"
            width="16"
            height="58"
            rx="8"
            fill={accentColor}
            fillOpacity="0.25"
          />
          {/* Soundwave spectrum */}
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((idx) => {
            const height = 24 + ((idx * 37) % 68)
            return (
              <rect
                key={idx}
                x={198 + idx * 26}
                y={490 - height}
                width="12"
                height={height}
                rx="3"
                stroke={idx % 3 === 0 ? accentColor : strokeColor}
                fill={idx % 3 === 0 ? accentColor : strokeColor}
                fillOpacity="0.16"
              />
            )
          })}
          <text
            x="260"
            y="555"
            fill={strokeColor}
            fontSize="48"
            fontWeight="700"
            letterSpacing="6"
            opacity="0.48"
          >
            01
          </text>
        </g>
      )}

      {themeId === 'unit02' && (
        <g stroke={strokeColor} strokeWidth="1.8">
          {/* Unit-02 quad-optics + chevron wings + target reticle */}
          <path d="M130 220 L310 130 L490 220 L430 330 L310 275 L190 330 Z" strokeOpacity="0.75" />
          <circle cx="265" cy="225" r="14" stroke={accentColor} />
          <circle cx="295" cy="212" r="10" stroke={accentColor} />
          <circle cx="325" cy="212" r="10" stroke={accentColor} />
          <circle cx="355" cy="225" r="14" stroke={accentColor} />
          <path d="M160 390 L310 315 L460 390 M190 435 L310 375 L430 435" strokeOpacity="0.6" />
          <path d="M310 95 L310 475" strokeDasharray="5 5" strokeOpacity="0.45" />
          <text
            x="242"
            y="545"
            fill={strokeColor}
            fontSize="54"
            fontWeight="700"
            letterSpacing="8"
            opacity="0.48"
          >
            02
          </text>
        </g>
      )}

      {themeId === 'unit01' && (
        <g stroke={strokeColor} strokeWidth="1.8">
          {/* Unit-01 iconic horn silhouette + shoulder pylon + berserk waveform */}
          <path
            d="M310 90 L328 195 L415 240 L375 345 L310 395 L245 345 L205 240 L292 195 Z"
            strokeOpacity="0.85"
          />
          <path d="M165 180 L215 155 L215 370 L165 345 Z" strokeOpacity="0.55" />
          <path d="M455 180 L405 155 L405 370 L455 345 Z" strokeOpacity="0.55" />
          <polyline
            points="140,460 205,460 232,415 262,502 296,390 330,492 365,432 395,460 470,460"
            stroke={accentColor}
            strokeWidth="2.2"
          />
          <text
            x="246"
            y="555"
            fill={strokeColor}
            fontSize="48"
            fontWeight="700"
            letterSpacing="6"
            opacity="0.45"
          >
            EVA-01
          </text>
        </g>
      )}

      {themeId === 'frieren' && (
        <g stroke={strokeColor} strokeWidth="1.5">
          {/* Arcane hexagram magic circle + blue moon weed petals + staff crescent */}
          <circle cx="310" cy="275" r="142" strokeOpacity="0.7" />
          <circle cx="310" cy="275" r="122" strokeDasharray="4 6" strokeOpacity="0.55" />
          <polygon points="310,145 422,340 198,340" strokeOpacity="0.75" />
          <polygon points="310,405 422,210 198,210" stroke={accentColor} strokeOpacity="0.75" />
          <circle cx="310" cy="275" r="34" stroke={accentColor} strokeWidth="2" />
          <path d="M310 418 L310 550" stroke={accentColor} strokeWidth="2" />
          <path d="M275 450 C295 435 325 435 345 450" strokeOpacity="0.7" />
          <text
            x="210"
            y="560"
            fill={strokeColor}
            fontSize="30"
            fontWeight="600"
            letterSpacing="9"
            opacity="0.45"
          >
            AUREOLE
          </text>
        </g>
      )}

      {themeId === 'zerotwo' && (
        <g stroke={strokeColor} strokeWidth="1.8">
          {/* Twin oni horns + diamond neural prism + sakura petal arcs */}
          <path d="M245 250 L215 115 L280 220" stroke={accentColor} strokeWidth="2.4" />
          <path d="M375 250 L405 115 L340 220" stroke={accentColor} strokeWidth="2.4" />
          <polygon points="310,175 425,290 310,405 195,290" strokeOpacity="0.8" />
          <polygon
            points="310,215 385,290 310,365 235,290"
            strokeDasharray="6 4"
            strokeOpacity="0.55"
          />
          <path d="M165 445 Q310 385 455 445" stroke={accentColor} strokeOpacity="0.65" />
          <text
            x="232"
            y="545"
            fill={strokeColor}
            fontSize="50"
            fontWeight="700"
            letterSpacing="8"
            opacity="0.48"
          >
            002
          </text>
        </g>
      )}

      {themeId === 'rem' && (
        <g stroke={strokeColor} strokeWidth="1.6">
          {/* Eight-point frost crystal + star orbit */}
          <circle cx="310" cy="275" r="126" strokeDasharray="3 7" strokeOpacity="0.55" />
          {[0, 45, 90, 135].map((deg) => (
            <g key={deg} transform={`rotate(${deg} 310 275)`}>
              <line x1="310" y1="145" x2="310" y2="405" strokeOpacity="0.78" />
              <polyline points="292,175 310,158 328,175" stroke={accentColor} />
              <polyline points="292,375 310,392 328,375" stroke={accentColor} />
            </g>
          ))}
          <circle cx="310" cy="275" r="32" fill={strokeColor} fillOpacity="0.12" />
          <path d="M170 475 Q310 420 450 475" stroke={accentColor} strokeOpacity="0.65" />
          <text
            x="242"
            y="548"
            fill={strokeColor}
            fontSize="42"
            fontWeight="700"
            letterSpacing="10"
            opacity="0.45"
          >
            REM
          </text>
        </g>
      )}

      {themeId === 'lucy' && (
        <g stroke={strokeColor} strokeWidth="1.6">
          {/* Cyber netrunner neural circuit + lunar arc + data matrix */}
          <path
            d="M350 150 A120 120 0 1 0 350 390 A90 90 0 1 1 350 150 Z"
            stroke={accentColor}
            strokeWidth="2"
          />
          <path d="M150 220 L235 220 L270 255 L390 255 L430 215 L490 215" strokeOpacity="0.8" />
          <path d="M170 325 L260 325 L295 290 L425 290 L465 330" strokeOpacity="0.65" />
          <circle cx="270" cy="255" r="5" fill={strokeColor} />
          <circle cx="390" cy="255" r="5" fill={accentColor} />
          <circle cx="295" cy="290" r="5" fill={accentColor} />
          <rect
            x="195"
            y="425"
            width="230"
            height="44"
            rx="4"
            strokeDasharray="8 4"
            strokeOpacity="0.55"
          />
          <text
            x="218"
            y="454"
            fill={strokeColor}
            fontSize="22"
            fontWeight="700"
            letterSpacing="5"
            opacity="0.55"
          >
            NETRUNNER // 77
          </text>
        </g>
      )}

      {themeId === 'gojo' && (
        <g stroke={strokeColor} strokeWidth="1.7">
          {/* Limitless concentric gravity rings + Six Eyes iris + Infinity symbol */}
          {[46, 78, 112, 148].map((radius, idx) => (
            <circle
              key={radius}
              cx="310"
              cy="268"
              r={radius}
              stroke={idx % 2 === 1 ? accentColor : strokeColor}
              strokeDasharray={idx === 2 ? '8 6' : undefined}
              strokeOpacity={0.8 - idx * 0.12}
            />
          ))}
          <path
            d="M235 470 C235 438 282 438 310 470 C338 502 385 502 385 470 C385 438 338 438 310 470 C282 502 235 502 235 470 Z"
            stroke={accentColor}
            strokeWidth="2.4"
          />
          <line x1="160" y1="268" x2="460" y2="268" strokeOpacity="0.4" />
          <line x1="310" y1="115" x2="310" y2="415" strokeOpacity="0.4" />
        </g>
      )}
    </svg>
  )
}
