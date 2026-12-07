import React from 'react'
import {
  buildCocoAutomationRrule,
  COCO_AUTOMATION_TEMPLATES,
  type CocoAutomationTemplate
} from './coco-automations-helper'

export function CocoAutomationTemplatesGrid(props: {
  onSelectTemplate: (tpl: CocoAutomationTemplate) => void
}): React.JSX.Element {
  const { onSelectTemplate } = props
  return (
    <div>
      <div className="coco-v2-section-label">
        <span>场景模板 · 一键创建</span>
        <span>{COCO_AUTOMATION_TEMPLATES.length}</span>
      </div>
      <div className="coco-v2-grid-2">
        {COCO_AUTOMATION_TEMPLATES.map((tpl) => {
          const tplRrule = buildCocoAutomationRrule({
            preset: tpl.preset,
            time: tpl.time,
            dayOfWeek: tpl.dayOfWeek
          })
          return (
            <div key={tpl.id} className="coco-v2-flat-card">
              <div>
                <div className="coco-v2-card-foot">
                  <h3 className="coco-v2-card-title">{tpl.title}</h3>
                  <span className="coco-v2-tag">{tpl.scheduleLabel}</span>
                </div>
                <p className="coco-v2-card-desc">{tpl.desc}</p>
              </div>
              <div className="coco-v2-card-foot">
                <span className="coco-v2-rrule-code" title={tplRrule}>
                  {tplRrule}
                </span>
                <button
                  type="button"
                  className="coco-v2-btn-secondary coco-v2-btn-compact"
                  onClick={() => onSelectTemplate(tpl)}
                >
                  <span className="coco-v2-card-cta">使用模板</span>
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
