import React, { useState } from 'react'
import { useCocoCodexShellStore, type CocoAgentKind } from './coco-codex-shell-store'
import { normalizeValidHttpUrl } from './coco-native-chat-launcher'

export function CocoCustomAgentDialog(): React.JSX.Element | null {
  const open = useCocoCodexShellStore((s) => s.customAgentModalOpen)
  const setOpen = useCocoCodexShellStore((s) => s.setCustomAgentModalOpen)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const addCustomAgent = useCocoCodexShellStore((s) => s.addCustomAgent)

  const [name, setName] = useState('')
  const [badgeText, setBadgeText] = useState('')
  const [kind, setKind] = useState<CocoAgentKind>('cli')
  const [commandOrUrl, setCommandOrUrl] = useState('')
  const [errorText, setErrorText] = useState<string | null>(null)

  if (!open) {
    return null
  }

  const handleSubmit = (event: React.FormEvent): void => {
    event.preventDefault()
    const cleanName = name.trim()
    if (!cleanName) {
      setErrorText('请输入代理名称。')
      return
    }
    const cleanTarget = commandOrUrl.trim()
    if (kind === 'web') {
      const normalizedUrl = normalizeValidHttpUrl(cleanTarget)
      if (!normalizedUrl) {
        setErrorText('请输入合法的 http:// 或 https:// 网页地址。')
        return
      }
      addCustomAgent({ name: cleanName, badgeText, kind: 'web', commandOrUrl: normalizedUrl })
    } else {
      if (!cleanTarget) {
        setErrorText('请输入可在本机终端直接执行的 CLI 命令（例如 kimi、aider、opencode）。')
        return
      }
      addCustomAgent({ name: cleanName, badgeText, kind: 'cli', commandOrUrl: cleanTarget })
    }
    setName('')
    setBadgeText('')
    setCommandOrUrl('')
    setKind('cli')
    setErrorText(null)
  }

  return (
    <div
      className="coco-v2-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="添加自定义代理"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          setErrorText(null)
          setOpen(false)
        }
      }}
    >
      <form className="coco-v2-modal" onSubmit={handleSubmit}>
        <h2 className="coco-v2-modal-title">添加自定义代理</h2>
        <p className="coco-v2-modal-desc">
          仅接入真实可用入口：本机已安装的官方 CLI（自动匹配原生结构化对话或独立
          PTY），或通过内置浏览器人工访问的网页端。
        </p>

        <div className="coco-v2-field">
          <label className="coco-v2-field-label" htmlFor="coco-agent-name">
            代理名称
          </label>
          <input
            id="coco-agent-name"
            className="coco-v2-input"
            placeholder="例如：Kimi CLI / DeepSeek 网页端"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setErrorText(null)
            }}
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
            placeholder="例如：KM 或 DS"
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
              onClick={() => {
                setKind('cli')
                setErrorText(null)
              }}
            >
              本机官方 CLI
            </button>
            <button
              type="button"
              className="coco-v2-pill-btn"
              data-active={kind === 'web' ? 'true' : 'false'}
              onClick={() => {
                setKind('web')
                setErrorText(null)
              }}
            >
              内置浏览器网页端
            </button>
          </div>
        </div>

        <div className="coco-v2-field">
          <label className="coco-v2-field-label" htmlFor="coco-agent-target">
            {kind === 'web' ? '网页地址（https://）' : '本机可执行 CLI 命令'}
          </label>
          <input
            id="coco-agent-target"
            className="coco-v2-input"
            placeholder={
              kind === 'web'
                ? 'https://chat.deepseek.com'
                : '例如：kimi / aider / opencode / qwen-code'
            }
            value={commandOrUrl}
            onChange={(e) => {
              setCommandOrUrl(e.target.value)
              setErrorText(null)
            }}
            required
          />
        </div>

        {errorText ? <div className="coco-v2-dialog-error">{errorText}</div> : null}

        <div className="coco-v2-modal-footer">
          <button
            type="button"
            className="coco-v2-btn-secondary"
            onClick={() => {
              setOpen(false)
              setActiveSection('settings')
            }}
          >
            前往设置配 API Key
          </button>
          <button
            type="button"
            className="coco-v2-btn-secondary"
            onClick={() => {
              setErrorText(null)
              setOpen(false)
            }}
          >
            取消
          </button>
          <button type="submit" className="coco-v2-btn-primary">
            添加代理
          </button>
        </div>
      </form>
    </div>
  )
}
