import {
  FOLLOW_CLIENT_DEFAULT_VALUE,
  type OrchestratorEffortFieldState,
  type OrchestratorModelOption
} from './antigravity-orchestrator-catalog'

export type OrchestratorModelRowProps = {
  title: string
  subtitle: string
  modelLabel: string
  effortLabel: string
  modelValue: string
  effortValue: string
  modelOptions: readonly OrchestratorModelOption[]
  effortState: OrchestratorEffortFieldState
  disabled: boolean
  onModelChange: (value: string) => void
  onEffortChange: (value: string) => void
}

export function OrchestratorModelRow(props: OrchestratorModelRowProps): React.JSX.Element {
  return (
    <div className="coco-orch-modal-row coco-orch-modal-row-stack">
      <div className="coco-orch-modal-row-main">
        <div className="coco-orch-modal-row-text">
          <div className="coco-orch-modal-row-title">{props.title}</div>
          <div className="coco-orch-modal-row-sub">{props.subtitle}</div>
        </div>
        <div className="coco-orch-modal-controls">
          <select
            aria-label={props.modelLabel}
            className="coco-orch-select"
            value={props.modelValue}
            disabled={props.disabled}
            onChange={(event) => props.onModelChange(event.target.value)}
          >
            <option value={FOLLOW_CLIENT_DEFAULT_VALUE}>跟随客户端默认</option>
            {props.modelOptions.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}（{item.roleBadge}）
              </option>
            ))}
          </select>
          <select
            aria-label={props.effortLabel}
            className="coco-orch-select coco-orch-select-effort"
            data-incompatible={props.effortState.incompatible ? 'true' : 'false'}
            value={props.effortValue}
            disabled={props.disabled}
            onChange={(event) => props.onEffortChange(event.target.value)}
          >
            {props.effortState.options.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {props.effortState.warningMessage ? (
        <div
          className={
            props.effortState.incompatible
              ? 'coco-orch-inline-warn coco-orch-inline-warn-blocking'
              : 'coco-orch-inline-warn'
          }
          role="alert"
        >
          {props.effortState.warningMessage}
        </div>
      ) : null}
    </div>
  )
}
