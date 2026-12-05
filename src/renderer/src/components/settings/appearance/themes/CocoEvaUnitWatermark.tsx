import type { CocoThemeId } from './coco-theme-types'

type EvaUnitWatermarkProps = {
  themeId: Extract<CocoThemeId, 'asuka' | 'isekai'>
}

export function CocoEvaUnitWatermark({ themeId }: EvaUnitWatermarkProps): React.JSX.Element {
  if (themeId === 'isekai') {
    return (
      <svg
        viewBox="0 0 600 600"
        fill="none"
        stroke="currentColor"
        className="coco-eva-geometry-svg"
        aria-hidden="true"
      >
        <circle cx="300" cy="300" r="242" strokeWidth="1" />
        <circle cx="300" cy="300" r="255" strokeWidth="5" strokeDasharray="1 25.7" />
        <circle cx="300" cy="300" r="230" strokeDasharray="90 18 2 18" />
        <circle cx="300" cy="300" r="215" strokeWidth="3" strokeDasharray="200 22 2 22" />
        <circle cx="300" cy="300" r="198" strokeWidth="1" strokeDasharray="2 7" opacity="0.7" />
        <path d="M300 26v68m0 412v68M26 300h68m412 0h68" strokeWidth="2" />
        <path d="M300 112l188 188-188 188-188-188Z" />
        <path
          d="M300 128l172 172-172 172-172-172ZM146 146h28v-18m280 18h-28v-18M146 454h28v18m280-18h-28v18"
          strokeWidth="1"
          opacity="0.7"
        />
        <g>
          <circle cx="300" cy="72" r="9" fill="currentColor" stroke="none" />
          <circle cx="300" cy="72" r="15" />
          <circle cx="300" cy="528" r="5" fill="currentColor" />
          <path d="M63 294h12v12H63zM525 294h12v12h-12z" strokeWidth="2" />
        </g>
        <text className="coco-eva-art-label" x="175" y="180">
          EVANGELION / UNIT-00
        </text>
        <text className="coco-eva-art-micro" x="190" y="196">
          PROTOTYPE // COCO WORKBENCH
        </text>
        <text className="coco-eva-art-unit" x="156" y="368">
          00
        </text>
        <path d="M196 398h208m-208 8h52m104 0h52" strokeWidth="1" opacity="0.7" />
        <text className="coco-eva-art-label" x="218" y="430">
          FIRST CHILD
        </text>
        <text className="coco-eva-art-micro" x="199" y="446">
          REI AYANAMI // 00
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
      <path
        d="M80 60h235l200 200v235H280L80 295Z"
        fill="currentColor"
        fillOpacity="0.06"
        stroke="none"
      />
      <path d="M80 60h235l200 200v235H280L80 295Z" strokeWidth="2" />
      <path d="M90 20h250l215 215M45 115v200l225 225h260" strokeWidth="12" />
      <path
        d="M102 82h204l187 187v204H289L102 286ZM68 155v149l215 215h155M132 100h150l190 190v154"
        strokeWidth="1"
        opacity="0.7"
      />
      <path d="M354 110l70 70m-36-88 70 70" strokeWidth="18" />
      <path d="M90 323l24 24m-24-6 24 24m-24-6 24 24" strokeWidth="5" />
      <text className="coco-eva-art-label" x="112" y="126">
        EVANGELION / UNIT-02
      </text>
      <text className="coco-eva-art-micro" x="112" y="146">
        PRODUCTION MODEL // COCO WORKBENCH
      </text>
      <path
        d="M112 164h92m10 0h35m39 13v-22h22M130 236v-28h28M435 390v28h-28"
        strokeWidth="1"
        opacity="0.7"
      />
      <circle cx="116" cy="186" r="3" />
      <circle cx="130" cy="186" r="3" />
      <circle cx="144" cy="186" r="3" />
      <text className="coco-eva-art-unit" x="150" y="390">
        02
      </text>
      <path d="M140 454h310" strokeWidth="2" />
      <path
        d="M140 444h310M140 461v12m10-12v7m10-7v7m10-7v12m10-12v7m10-7v7m10-7v12M350 461h100"
        strokeWidth="1"
        opacity="0.7"
      />
      <text className="coco-eva-art-label" x="278" y="492">
        SECOND CHILD
      </text>
      <text className="coco-eva-art-micro" x="294" y="508">
        ASUKA LANGLEY // 02
      </text>
      <path d="M459 420h12v12h-12zM480 441h12v12h-12z" fill="currentColor" stroke="none" />
    </svg>
  )
}
