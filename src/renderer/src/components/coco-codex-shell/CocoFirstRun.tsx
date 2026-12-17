import React from 'react'
import { useDetectedAgents } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { useAppStore } from '@/store/index'
import { CocoAgentIcon } from './CocoAgentIcons'
import { openCocoAgentSettings } from './coco-api-tokens-client'
import type { CocoAgentEntry } from './coco-codex-shell-store'
import { resolveTuiAgentForCocoEntry } from './coco-native-chat-launcher'

export function useFirstRun(agent: CocoAgentEntry | null, project: boolean) {
  const { detectedIds, isLoading, refresh, detectionFailed } = useDetectedAgents({ kind: 'local' })
  const limits = useAppStore((s) => s.rateLimits)
  const [confirmed, setConfirmed] = React.useState<string>()
  if (!agent || agent.kind === 'api') {
    return null
  }
  const status =
    agent.id === 'codex'
      ? limits.codex
      : agent.id === 'claude'
        ? limits.claude
        : agent.id === 'antigravity'
          ? limits.antigravity
          : null
  const cli = resolveTuiAgentForCocoEntry(agent)
  const installed = cli && detectedIds?.includes(cli)
  const step =
    agent.kind === 'web'
      ? 3
      : !cli
        ? project
          ? null
          : 2
        : !installed
          ? 0
          : status?.status !== 'ok' && confirmed !== agent.id
            ? 1
            : !project
              ? 2
              : null
  if (step === null) {
    return null
  }
  const check = () => {
    if (step === 0) {
      void refresh()
    } else if (step === 1) {
      setConfirmed(agent.id)
      void useAppStore.getState().fetchRateLimits()
    } else {
      useAppStore.getState().openModal('add-repo')
    }
  }
  return { step, check, checking: isLoading, failed: detectionFailed }
}
export function CocoFirstRun({
  agent,
  setup,
  onWeb,
  onSwitchGeminiApi,
  onOpenGeminiDesktopRisk
}: {
  agent: CocoAgentEntry
  setup: NonNullable<ReturnType<typeof useFirstRun>>
  onWeb: () => void
  onSwitchGeminiApi?: () => void
  onOpenGeminiDesktopRisk?: () => void
}) {
  const { step, check, checking, failed } = setup
  const title = [
    '配置第一个模型',
    `确认 ${agent.name} 的登录状态`,
    '打开你的第一个项目',
    `使用 ${agent.name}`
  ][step]
  const note = [
    checking
      ? '正在检测本机工具…'
      : failed
        ? '本机检测未完成，请重试。'
        : '选择已安装的命令行工具，或前往设置配置代理。',
    '请在官方客户端完成登录。若本机无法读取状态，可自行确认后继续。',
    '选择项目文件夹，确定本次对话的工作范围。',
    '仅在内置网页手动操作，不会转发对话或附件。'
  ][step]
  return (
    <section className="coco-v2-welcome">
      <div className="coco-v2-welcome-mark">
        <CocoAgentIcon agent={agent} size={24} />
      </div>
      <h1 className="coco-v2-welcome-heading">{title}</h1>
      <p className="coco-v2-welcome-hint">{note}</p>
      {step !== 3 ? (
        <div className="coco-v2-welcome-actions">
          {['检测工具', '确认登录', '打开项目'].map((label, i) => (
            <span className={i === step ? 'coco-v2-tag' : 'coco-v2-welcome-hint'} key={label}>
              {i + 1}　{label}
            </span>
          ))}
        </div>
      ) : null}
      <div className="coco-v2-welcome-actions">
        <button
          type="button"
          className="coco-v2-btn-primary"
          disabled={step === 0 && checking}
          onClick={step === 3 ? onWeb : check}
        >
          {['检测本机工具', '我已登录，继续', '打开项目文件夹', '打开内置网页'][step]}
        </button>
        {step < 2 ? (
          <button
            type="button"
            className="coco-v2-pill-btn"
            onClick={() => {
              openCocoAgentSettings()
            }}
          >
            配置代理与 API Key
          </button>
        ) : step === 2 && agent.id === 'gemini' ? (
          <button type="button" className="coco-v2-pill-btn" onClick={onWeb}>
            先用 Gemini 网页端
          </button>
        ) : null}
        {agent.id === 'gemini' && onSwitchGeminiApi ? (
          <button type="button" className="coco-v2-pill-btn" onClick={onSwitchGeminiApi}>
            改用官方 API 直连
          </button>
        ) : null}
        {agent.id === 'gemini' && onOpenGeminiDesktopRisk ? (
          <button type="button" className="coco-v2-pill-btn" onClick={onOpenGeminiDesktopRisk}>
            桌面端桥接（实验）
          </button>
        ) : null}
      </div>
    </section>
  )
}
