import { useDetectedAgents } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { useAppStore } from '@/store/index'
import { CocoAgentIcon } from './CocoAgentIcons'
import { openCocoAgentSettings } from './coco-api-tokens-client'
import type { CocoAgentEntry } from './coco-codex-shell-store'
import { resolveTuiAgentForCocoEntry } from './coco-native-chat-launcher'

export type CocoFirstRunStep = 'detect' | 'project' | 'web'

export function useFirstRun(agent: CocoAgentEntry | null, project: boolean) {
  const { detectedIds, isLoading, refresh, detectionFailed } = useDetectedAgents({ kind: 'local' })
  if (!agent || agent.kind === 'api' || agent.kind === 'desktop') {
    return null
  }
  const cli = resolveTuiAgentForCocoEntry(agent)
  const installed = Boolean(cli && detectedIds?.includes(cli))
  const step: CocoFirstRunStep | null =
    agent.kind === 'web'
      ? 'web'
      : !cli
        ? project
          ? null
          : 'project'
        : !installed
          ? 'detect'
          : !project
            ? 'project'
            : null
  if (step === null) {
    return null
  }
  const check = () => {
    if (step === 'detect') {
      void refresh()
    } else if (step === 'project') {
      useAppStore.getState().openModal('add-repo')
    }
  }
  return { step, check, checking: isLoading, failed: detectionFailed }
}

const FIRST_RUN_STEPS: readonly { id: Exclude<CocoFirstRunStep, 'web'>; label: string }[] = [
  { id: 'detect', label: '检测工具' },
  { id: 'project', label: '打开项目' }
]

export function CocoFirstRun({
  agent,
  setup,
  onWeb
}: {
  agent: CocoAgentEntry
  setup: NonNullable<ReturnType<typeof useFirstRun>>
  onWeb: () => void
}) {
  const { step, check, checking, failed } = setup
  const title =
    step === 'detect'
      ? '配置第一个模型'
      : step === 'project'
        ? '打开你的第一个项目'
        : `使用 ${agent.name}`
  const note =
    step === 'detect'
      ? checking
        ? '正在检测本机工具…'
        : failed
          ? '本机检测未完成，请重试。'
          : '选择已安装的命令行工具，或前往设置配置代理。'
      : step === 'project'
        ? '选择项目文件夹，确定本次对话的工作范围。'
        : '仅在内置网页手动操作，不会转发对话或附件。'
  const actionLabel =
    step === 'detect' ? '检测本机工具' : step === 'project' ? '打开项目文件夹' : '打开内置网页'

  return (
    <section className="coco-v2-welcome">
      <div className="coco-v2-welcome-mark">
        <CocoAgentIcon agent={agent} size={24} />
      </div>
      <h1 className="coco-v2-welcome-heading">{title}</h1>
      <p className="coco-v2-welcome-hint">{note}</p>
      {step !== 'web' ? (
        <div className="coco-v2-welcome-actions">
          {FIRST_RUN_STEPS.map((item, i) => (
            <span
              className={item.id === step ? 'coco-v2-tag' : 'coco-v2-welcome-hint'}
              key={item.id}
            >
              {i + 1}　{item.label}
            </span>
          ))}
        </div>
      ) : null}
      <div className="coco-v2-welcome-actions">
        <button
          type="button"
          className="coco-v2-btn-primary"
          disabled={step === 'detect' && checking}
          onClick={step === 'web' ? onWeb : check}
        >
          {actionLabel}
        </button>
        {step === 'detect' ? (
          <button
            type="button"
            className="coco-v2-pill-btn"
            onClick={() => {
              openCocoAgentSettings()
            }}
          >
            配置代理与 API Key
          </button>
        ) : null}
      </div>
    </section>
  )
}
