import React, { useState } from 'react'
import { useCocoCodexShellStore, type CocoAgentKind } from './coco-codex-shell-store'

export function CocoCustomAgentDialog(): React.JSX.Element | null {
  const open = useCocoCodexShellStore((s) => s.customAgentModalOpen)
  const setOpen = useCocoCodexShellStore((s) => s.setCustomAgentModalOpen)
  const addCustomAgent = useCocoCodexShellStore((s) => s.addCustomAgent)

  const [name, setName] = useState('')
  const [badgeText, setBadgeText] = useState('')
  const [kind, setKind] = useState<CocoAgentKind>('cli')
  const [commandOrUrl, setCommandOrUrl] = useState('')

  if (!open) {
    return null
  }

  const handleSubmit = (event: React.FormEvent): void => {
    event.preventDefault()
    if (!name.trim()) {
      return
    }
    addCustomAgent({
      name,
      badgeText,
      kind,
      commandOrUrl
    })
    setName('')
    setBadgeText('')
    setCommandOrUrl('')
    setKind('cli')
  }

  return (
    <div
      className="coco-v2-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="添加自定义代理"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          setOpen(false)
        }
      }}
    >
      <form className="coco-v2-modal" onSubmit={handleSubmit}>
        <h2 className="coco-v2-modal-title">添加自定义代理</h2>
        <p className="coco-v2-modal-desc">
          仅支持原样拉起本机官方 CLI、配置官方 API Key 或内置浏览器访问，不提取/转发第三方消费订阅
          OAuth。
        </p>

        <div className="coco-v2-field">
          <label className="coco-v2-field-label" htmlFor="coco-agent-name">
            代理名称
          </label>
          <input
            id="coco-agent-name"
            className="coco-v2-input"
            placeholder="例如：Kimi CLI / DeepSeek API"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            required
          />
        </div>

        <div className="coco-v2-field">
          <label className="coco-v2-field-label" htmlFor="coco-agent-badge">
            图标徽章（可选，1~2 字；留空自动取首字）
          </label>
          <input
            id="coco-agent-badge"
            className="coco-v2-input"
            placeholder="例如：KM 或 D"
            maxLength={2}
            value={badgeText}
            onChange={(e) => setBadgeText(e.target.value)}
          />
        </div>

        <div className="coco-v2-field">
          <span className="coco-v2-field-label">接入方式</span>
          <div className="coco-v2-canvas-actions">
            <button
              type="button"
              className="coco-v2-pill-btn"
              data-active={kind === 'cli' ? 'true' : 'false'}
              onClick={() => setKind('cli')}
            >
              本机官方 CLI
            </button>
            <button
              type="button"
              className="coco-v2-pill-btn"
              data-active={kind === 'api' ? 'true' : 'false'}
              onClick={() => setKind('api')}
            >
              官方 API Key
            </button>
            <button
              type="button"
              className="coco-v2-pill-btn"
              data-active={kind === 'web' ? 'true' : 'false'}
              onClick={() => setKind('web')}
            >
              内置浏览器网页端
            </button>
          </div>
        </div>

        <div className="coco-v2-field">
          <label className="coco-v2-field-label" htmlFor="coco-agent-target">
            {kind === 'web'
              ? '网页地址'
              : kind === 'api'
                ? '官方 API Base URL（可选）'
                : '本机 CLI 命令'}
          </label>
          <input
            id="coco-agent-target"
            className="coco-v2-input"
            placeholder={
              kind === 'web'
                ? 'https://chat.deepseek.com'
                : kind === 'api'
                  ? 'https://api.deepseek.com/v1'
                  : '例如：aider / gemini'
            }
            value={commandOrUrl}
            onChange={(e) => setCommandOrUrl(e.target.value)}
          />
        </div>

        <div className="coco-v2-modal-footer">
          <button type="button" className="coco-v2-btn-secondary" onClick={() => setOpen(false)}>
            取消
          </button>
          <button type="submit" className="coco-v2-btn-primary">
            添加到代理列表
          </button>
        </div>
      </form>
    </div>
  )
}
