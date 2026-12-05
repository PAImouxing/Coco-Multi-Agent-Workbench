import type { CocoThemeId } from './coco-theme-types'
import { CocoEvaUnitWatermark } from './CocoEvaUnitWatermark'

type ThemeUnitWatermarkProps = {
  themeId: CocoThemeId
}

export function CocoThemeUnitWatermark({ themeId }: ThemeUnitWatermarkProps): React.JSX.Element {
  if (themeId === 'asuka' || themeId === 'unit00') {
    return <CocoEvaUnitWatermark themeId={themeId} />
  }

  if (themeId === 'miku') {
    return (
      <svg
        viewBox="0 0 600 600"
        fill="none"
        stroke="currentColor"
        className="coco-eva-geometry-svg"
        aria-hidden="true"
      >
        {/* Acoustic resonance rings & 39Hz frequency ticks */}
        <circle cx="300" cy="300" r="246" strokeWidth="1" strokeDasharray="4 10" opacity="0.65" />
        <circle cx="300" cy="300" r="218" strokeWidth="2" strokeDasharray="130 24 18 24" />
        <circle cx="300" cy="300" r="186" strokeWidth="1" opacity="0.55" />
        <path d="M110 300q38-72 76 0t76 0 76 0 76 0 76 0" strokeWidth="2" opacity="0.78" />
        <path d="M124 300q34 52 68 0t68 0 68 0 68 0 68 0" strokeWidth="1" opacity="0.42" />
        {/* Equalizer frequency bars at bottom */}
        <path
          d="M180 436v-24m16 24v-44m16 44v-30m16 30v-58m16 58v-36m16 36v-64m16 64v-42m16 42v-50m16 50v-28m16 28v-46m16 46v-32m16 32v-54m16 54v-38m16 38v-22"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.6"
        />
        <text className="coco-eva-art-label" x="194" y="168">
          HATSUNE MIKU / VOCAL-01
        </text>
        <text className="coco-eva-art-micro" x="212" y="186">
          39.0 HZ ACOUSTIC STAGE // COCO
        </text>
        <text className="coco-eva-art-unit" x="176" y="364">
          39
        </text>
        <text className="coco-eva-art-label" x="228" y="472">
          SYNTHESIS CHANNEL
        </text>
      </svg>
    )
  }

  if (themeId === 'lucy') {
    return (
      <svg
        viewBox="0 0 600 600"
        fill="none"
        stroke="currentColor"
        className="coco-eva-geometry-svg"
        aria-hidden="true"
      >
        {/* Lunar orbit & netrunner neural topology */}
        <ellipse
          cx="300"
          cy="300"
          rx="248"
          ry="118"
          transform="rotate(-24 300 300)"
          strokeWidth="1.5"
        />
        <ellipse
          cx="300"
          cy="300"
          rx="212"
          ry="92"
          transform="rotate(-24 300 300)"
          strokeWidth="1"
          strokeDasharray="6 10"
          opacity="0.65"
        />
        <circle cx="446" cy="216" r="26" strokeWidth="1.5" />
        <circle cx="446" cy="216" r="14" fill="currentColor" fillOpacity="0.14" stroke="none" />
        <path d="M92 140h118l28 28h120M92 460h150l28-28h190" strokeWidth="1.5" opacity="0.7" />
        <path d="M116 140v48m364 244v-44" strokeWidth="1" strokeDasharray="3 5" />
        <circle cx="92" cy="140" r="4" fill="currentColor" stroke="none" />
        <circle cx="460" cy="432" r="4" fill="currentColor" stroke="none" />
        <text className="coco-eva-art-label" x="122" y="128">
          NETRUNNER / NIGHT CITY
        </text>
        <text className="coco-eva-art-micro" x="122" y="160">
          LUNAR ORBIT PROTOCOL // COCO WORKBENCH
        </text>
        <text className="coco-eva-art-unit" x="174" y="376">
          77
        </text>
        <text className="coco-eva-art-label" x="284" y="486">
          LUCY KUSHINADA // LINK
        </text>
      </svg>
    )
  }

  if (themeId === 'raiden') {
    return (
      <svg
        viewBox="0 0 600 600"
        fill="none"
        stroke="currentColor"
        className="coco-eva-geometry-svg"
        aria-hidden="true"
      >
        {/* Inazuma Mitsudomoe thunder ring & lacquer hairline frame */}
        <rect x="64" y="64" width="472" height="472" strokeWidth="1" opacity="0.45" />
        <rect
          x="78"
          y="78"
          width="444"
          height="444"
          strokeWidth="1"
          strokeDasharray="16 8"
          opacity="0.3"
        />
        <circle cx="300" cy="300" r="204" strokeWidth="2.5" />
        <circle cx="300" cy="300" r="184" strokeWidth="1" opacity="0.6" />
        <circle cx="300" cy="300" r="98" strokeWidth="1.5" strokeDasharray="44 16" />
        {/* 3 Tomoe orbital medallions */}
        <circle cx="300" cy="116" r="14" strokeWidth="2" />
        <circle cx="300" cy="116" r="5" fill="currentColor" stroke="none" />
        <circle cx="140" cy="392" r="14" strokeWidth="2" />
        <circle cx="140" cy="392" r="5" fill="currentColor" stroke="none" />
        <circle cx="460" cy="392" r="14" strokeWidth="2" />
        <circle cx="460" cy="392" r="5" fill="currentColor" stroke="none" />
        <path d="M300 42v36m0 444v36M42 300h36m444 0h36" strokeWidth="2" />
        <text className="coco-eva-art-label" x="196" y="176">
          INAZUMA / ETERNITY
        </text>
        <text className="coco-eva-art-micro" x="212" y="194">
          PLANE OF EUTHYMIA // COCO
        </text>
        <text className="coco-eva-art-unit" x="196" y="370">
          雷
        </text>
        <text className="coco-eva-art-label" x="214" y="454">
          RAIDEN SHOGUN // 03
        </text>
      </svg>
    )
  }

  return (
    <svg
      viewBox="0 0 600 600"
      fill="none"
      stroke="currentColor"
      className="coco-eva-geometry-svg"
      aria-hidden="true"
    >
      {/* Rhine Lab Swiss 2x grid + scientific prism + molecular arc */}
      <path
        d="M96 96h408v408H96zM96 232h408M96 368h408M232 96v408M368 96v408"
        strokeWidth="1"
        opacity="0.34"
      />
      <polygon points="300,116 468,420 132,420" strokeWidth="2" />
      <polygon
        points="300,152 436,400 164,400"
        strokeWidth="1"
        strokeDasharray="6 6"
        opacity="0.65"
      />
      <circle cx="300" cy="316" r="76" strokeWidth="1.5" opacity="0.7" />
      <path d="M132 132h44m0-12v24M424 468h44m-44-12v24" strokeWidth="1.5" />
      <text className="coco-eva-art-label" x="116" y="122">
        RHINE LAB / SECTOR-03
      </text>
      <text className="coco-eva-art-micro" x="116" y="140">
        RESEARCH ARCHIVE // COCO WORKBENCH
      </text>
      <text className="coco-eva-art-unit" x="184" y="378">
        RL
      </text>
      <text className="coco-eva-art-label" x="220" y="468">
        CLEARANCE LV.3 // COLOMBIA
      </text>
    </svg>
  )
}
