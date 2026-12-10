import React, { useMemo, useRef, useState } from 'react'
import { Upload, X } from 'lucide-react'
import { toast } from 'sonner'
import { MULTI_MODEL_AGENT_OPTIONS } from '../../../../shared/orchestration/multi-model-team-preset'
import type {
  MultiModelTeamGroup,
  TeamBotAvatar,
  TeamBotEmployee
} from '../../../../shared/orchestration/multi-model-team-groups'
import {
  BOT_ROLE_PRESETS,
  BOT_UPLOAD_AVATAR_SIZE_PX,
  PIXEL_BOT_PRESETS,
  getBotRolePreset,
  validateUploadedAvatarDataUrl
} from './bot-role-presets'
import { COCO_AI_AVATAR_CATALOG, CocoBotAvatar } from './CocoBotAvatar'

type AvatarTab = 'pixel' | 'ai' | 'upload'

const CUSTOM_TAG_SENTINEL = '__custom__'

export async function cropImageFileToWebpDataUrl(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('无法解析所选图片'))
    el.src = rawDataUrl
  })
  const canvas = document.createElement('canvas')
  canvas.width = BOT_UPLOAD_AVATAR_SIZE_PX
  canvas.height = BOT_UPLOAD_AVATAR_SIZE_PX
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('当前环境不支持头像裁剪')
  }
  const side = Math.min(img.width, img.height)
  const sx = Math.floor((img.width - side) / 2)
  const sy = Math.floor((img.height - side) / 2)
  ctx.drawImage(img, sx, sy, side, side, 0, 0, BOT_UPLOAD_AVATAR_SIZE_PX, BOT_UPLOAD_AVATAR_SIZE_PX)
  const webpHi = canvas.toDataURL('image/webp', 0.82)
  if (validateUploadedAvatarDataUrl(webpHi).ok) {
    return webpHi
  }
  const webpLo = canvas.toDataURL('image/webp', 0.58)
  if (validateUploadedAvatarDataUrl(webpLo).ok) {
    return webpLo
  }
  return canvas.toDataURL('image/png')
}

export function CocoAddTeamBotModal(props: {
  group: MultiModelTeamGroup
  existingCount: number
  onClose: () => void
  onSubmit: (employee: TeamBotEmployee) => void
}): React.JSX.Element {
  const { group, existingCount, onClose, onSubmit } = props
  const defaultPreset = BOT_ROLE_PRESETS[0]
  const defaultPixel = PIXEL_BOT_PRESETS[existingCount % PIXEL_BOT_PRESETS.length]

  const [name, setName] = useState('')
  const [tagPreset, setTagPreset] = useState<string>(defaultPreset.id)
  const [customTag, setCustomTag] = useState('')
  const [agentId, setAgentId] = useState('codex')
  const [modelId, setModelId] = useState('')
  const [readOnly, setReadOnly] = useState<boolean>(defaultPreset.defaultReadOnly)
  const [prompt, setPrompt] = useState<string>(defaultPreset.prompt)
  const [lastAutoPrompt, setLastAutoPrompt] = useState<string>(defaultPreset.prompt)

  const [avatarTab, setAvatarTab] = useState<AvatarTab>('pixel')
  const [selectedAvatar, setSelectedAvatar] = useState<TeamBotAvatar>({
    kind: 'pixel',
    value: defaultPixel.id
  })
  const [aiSearch, setAiSearch] = useState('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const filteredAiIcons = useMemo(() => {
    const kw = aiSearch.trim().toLowerCase()
    if (!kw) {
      return COCO_AI_AVATAR_CATALOG
    }
    return COCO_AI_AVATAR_CATALOG.filter(
      (item) => item.id.toLowerCase().includes(kw) || item.label.toLowerCase().includes(kw)
    )
  }, [aiSearch])

  const avatarSummaryLabel = useMemo(() => {
    if (selectedAvatar.kind === 'pixel') {
      const hit = PIXEL_BOT_PRESETS.find((p) => p.id === selectedAvatar.value)
      return hit ? `像素 Bot · ${hit.name}` : '像素 Bot'
    }
    if (selectedAvatar.kind === 'ai') {
      const hit = COCO_AI_AVATAR_CATALOG.find((a) => a.id === selectedAvatar.value)
      return hit ? `AI 图标 · ${hit.label}` : `AI 图标 · ${selectedAvatar.value}`
    }
    return '自定义上传头像（128×128 WebP）'
  }, [selectedAvatar])

  const handleTagPresetChange = (nextVal: string): void => {
    setTagPreset(nextVal)
    if (nextVal === CUSTOM_TAG_SENTINEL) {
      return
    }
    const preset = getBotRolePreset(nextVal)
    if (!preset) {
      return
    }
    setReadOnly(preset.defaultReadOnly)
    const trimmed = prompt.trim()
    if (!trimmed || trimmed === lastAutoPrompt.trim()) {
      setPrompt(preset.prompt)
      setLastAutoPrompt(preset.prompt)
    }
  }

  const handleUploadFile = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }
    try {
      const dataUrl = await cropImageFileToWebpDataUrl(file)
      const check = validateUploadedAvatarDataUrl(dataUrl)
      if (!check.ok) {
        toast.error(check.error)
        return
      }
      setSelectedAvatar({ kind: 'upload', value: dataUrl })
      toast.success('头像已自动居中裁剪至 128×128')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '裁剪上传头像失败')
    }
  }

  const handleConfirm = (): void => {
    const trimmedName = name.trim()
    if (!trimmedName) {
      toast.error('请先填写 Bot 名称')
      return
    }
    const resolvedTag =
      tagPreset === CUSTOM_TAG_SENTINEL ? customTag.trim().slice(0, 12) : tagPreset
    if (tagPreset === CUSTOM_TAG_SENTINEL && !resolvedTag) {
      toast.error('请输入自定义岗位短签')
      return
    }
    const employee: TeamBotEmployee = {
      id: `emp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmedName,
      roleTitle: resolvedTag || '协同成员',
      roleTag: resolvedTag || undefined,
      agentId,
      ...(modelId.trim() ? { modelId: modelId.trim() } : {}),
      readOnly,
      duties: prompt.trim() || '自定义协同岗位',
      customRules: '',
      source: 'custom',
      avatar: { ...selectedAvatar },
      ownerGroupId: group.id
    }
    onSubmit(employee)
  }

  return (
    <div
      className="coco-v2-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`添加群内 Bot · ${group.name}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div className="coco-v2-add-bot-modal">
        <div className="coco-v2-add-bot-header">
          <div className="coco-v2-add-bot-title">添加群内 Bot · {group.name}</div>
          <button
            type="button"
            className="coco-v2-icon-btn"
            aria-label="关闭添加 Bot 弹窗"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>

        <div className="coco-v2-add-bot-body">
          <div className="coco-v2-add-bot-field">
            <span className="coco-v2-add-bot-label">
              头像（像素 Bot / 仓库内置 AI 图标 / 128px 裁剪上传）
            </span>
            <div className="coco-v2-avatar-preview-bar">
              <div className="coco-v2-avatar-preview-left">
                <CocoBotAvatar avatar={selectedAvatar} agentId={agentId} size={26} />
                <span>{avatarSummaryLabel}</span>
              </div>
              <div className="coco-v2-avatar-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  className="coco-v2-avatar-tab"
                  data-active={avatarTab === 'pixel' ? 'true' : 'false'}
                  onClick={() => setAvatarTab('pixel')}
                >
                  像素 Bot
                </button>
                <button
                  type="button"
                  role="tab"
                  className="coco-v2-avatar-tab"
                  data-active={avatarTab === 'ai' ? 'true' : 'false'}
                  onClick={() => setAvatarTab('ai')}
                >
                  AI 图标 ({COCO_AI_AVATAR_CATALOG.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  className="coco-v2-avatar-tab"
                  data-active={avatarTab === 'upload' ? 'true' : 'false'}
                  onClick={() => setAvatarTab('upload')}
                >
                  上传
                </button>
              </div>
            </div>

            {avatarTab === 'pixel' ? (
              <div className="coco-v2-avatar-grid">
                {PIXEL_BOT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="coco-v2-avatar-opt-btn"
                    title={preset.name}
                    data-selected={
                      selectedAvatar.kind === 'pixel' && selectedAvatar.value === preset.id
                        ? 'true'
                        : 'false'
                    }
                    onClick={() => setSelectedAvatar({ kind: 'pixel', value: preset.id })}
                  >
                    <CocoBotAvatar avatar={{ kind: 'pixel', value: preset.id }} size={26} />
                  </button>
                ))}
              </div>
            ) : null}

            {avatarTab === 'ai' ? (
              <>
                <input
                  className="coco-v2-input"
                  value={aiSearch}
                  onChange={(event) => setAiSearch(event.target.value)}
                  placeholder="搜索仓库内置 AI 图标（如 claude / cursor / kimi / qwen）..."
                  aria-label="搜索内置 AI 图标"
                />
                <div className="coco-v2-avatar-grid">
                  {filteredAiIcons.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="coco-v2-avatar-opt-btn"
                      title={item.label}
                      data-selected={
                        selectedAvatar.kind === 'ai' && selectedAvatar.value === item.id
                          ? 'true'
                          : 'false'
                      }
                      onClick={() => setSelectedAvatar({ kind: 'ai', value: item.id })}
                    >
                      <CocoBotAvatar avatar={{ kind: 'ai', value: item.id }} size={20} />
                    </button>
                  ))}
                </div>
              </>
            ) : null}

            {avatarTab === 'upload' ? (
              <div className="coco-v2-avatar-upload-zone">
                <span>支持 PNG / JPG / WebP，自动居中裁剪并压缩至 128×128（≤12 KB）</span>
                <button
                  type="button"
                  className="coco-v2-btn-secondary coco-v2-btn-compact"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={13} />
                  <span>选择图片</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(event) => void handleUploadFile(event)}
                />
              </div>
            ) : null}
          </div>

          <div className="coco-v2-add-bot-row-2">
            <label className="coco-v2-add-bot-field">
              <span className="coco-v2-add-bot-label">Bot 名称</span>
              <input
                className="coco-v2-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="例如：代码审查官"
                autoFocus
              />
            </label>

            <label className="coco-v2-add-bot-field">
              <span className="coco-v2-add-bot-label">岗位标签（13 岗位预设含红线）</span>
              <select
                className="coco-v2-input"
                value={tagPreset}
                onChange={(event) => handleTagPresetChange(event.target.value)}
              >
                {BOT_ROLE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                    {preset.defaultReadOnly ? '（只读）' : ''}
                  </option>
                ))}
                <option value={CUSTOM_TAG_SENTINEL}>自定义标签…</option>
              </select>
            </label>
          </div>

          {tagPreset === CUSTOM_TAG_SENTINEL ? (
            <label className="coco-v2-add-bot-field">
              <span className="coco-v2-add-bot-label">自定义岗位短签（≤ 12 字）</span>
              <input
                className="coco-v2-input"
                value={customTag}
                onChange={(event) => setCustomTag(event.target.value)}
                placeholder="例如：性能剖析"
                maxLength={12}
              />
            </label>
          ) : null}

          <div className="coco-v2-add-bot-row-2">
            <label className="coco-v2-add-bot-field">
              <span className="coco-v2-add-bot-label">底层代理</span>
              <select
                className="coco-v2-input"
                value={agentId}
                onChange={(event) => setAgentId(event.target.value)}
              >
                {MULTI_MODEL_AGENT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="coco-v2-add-bot-field">
              <span className="coco-v2-add-bot-label">指定模型（可选，留空走默认）</span>
              <input
                className="coco-v2-input"
                value={modelId}
                onChange={(event) => setModelId(event.target.value)}
                placeholder="例如：gpt-5.3-codex / sonnet"
              />
            </label>
          </div>

          <label className="coco-v2-add-bot-field">
            <span className="coco-v2-add-bot-label">
              岗位职责与红线指令（自动带【红线】【输出】与防死循环）
            </span>
            <textarea
              className="coco-v2-add-bot-textarea"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
            />
          </label>
        </div>

        <div className="coco-v2-add-bot-footer">
          <label className="coco-v2-add-bot-readonly-check">
            <input
              type="checkbox"
              checked={readOnly}
              onChange={(event) => setReadOnly(event.target.checked)}
            />
            <span>严格只读（禁止修改业务文件）</span>
          </label>
          <div className="coco-v2-canvas-actions">
            <button type="button" className="coco-v2-btn-secondary" onClick={onClose}>
              取消
            </button>
            <button type="button" className="coco-v2-btn-primary" onClick={handleConfirm}>
              加入协同群
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
