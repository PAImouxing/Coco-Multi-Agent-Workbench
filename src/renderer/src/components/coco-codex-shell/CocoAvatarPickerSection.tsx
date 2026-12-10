import React, { useMemo, useRef, useState } from 'react'
import { Search, Upload } from 'lucide-react'
import { toast } from 'sonner'
import type { TeamBotAvatar } from '../../../../shared/orchestration/multi-model-team-groups'
import { PIXEL_BOT_PRESETS, validateUploadedAvatarDataUrl } from './bot-role-presets'
import { COCO_AI_AVATAR_CATALOG, CocoBotAvatar } from './CocoBotAvatar'
import { cropImageFileToWebpDataUrl } from './CocoAddTeamBotModal'

type AvatarTab = 'pixel' | 'ai' | 'upload'

export function CocoAvatarPickerSection(props: {
  selectedAvatar: TeamBotAvatar
  agentId: string
  name: string
  onChange: (avatar: TeamBotAvatar) => void
}): React.JSX.Element {
  const { selectedAvatar, agentId, name, onChange } = props
  const [avatarTab, setAvatarTab] = useState<AvatarTab>(() =>
    selectedAvatar.kind === 'pixel' ? 'pixel' : selectedAvatar.kind === 'upload' ? 'upload' : 'ai'
  )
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
      onChange({ kind: 'upload', value: dataUrl })
      toast.success('头像已自动居中裁剪至 128×128')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '裁剪上传头像失败')
    }
  }

  return (
    <div className="coco-v2-add-bot-field">
      <span className="coco-v2-add-bot-label">头像</span>
      <div className="coco-v2-avatar-preview-bar">
        <div className="coco-v2-avatar-preview-left">
          <CocoBotAvatar avatar={selectedAvatar} agentId={agentId} name={name} size={24} />
          <span>
            {selectedAvatar.kind === 'pixel'
              ? '像素 Bot'
              : selectedAvatar.kind === 'upload'
                ? '自定义上传'
                : 'AI 图标'}
          </span>
        </div>
        <div className="coco-v2-avatar-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            className="coco-v2-avatar-tab"
            data-active={avatarTab === 'pixel' ? 'true' : 'false'}
            onClick={() => setAvatarTab('pixel')}
          >
            像素
          </button>
          <button
            type="button"
            role="tab"
            className="coco-v2-avatar-tab"
            data-active={avatarTab === 'ai' ? 'true' : 'false'}
            onClick={() => setAvatarTab('ai')}
          >
            AI ({COCO_AI_AVATAR_CATALOG.length})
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
          {PIXEL_BOT_PRESETS.map((preset) => {
            const active = selectedAvatar.kind === 'pixel' && selectedAvatar.value === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                className="coco-v2-avatar-cell"
                data-active={active ? 'true' : 'false'}
                title={preset.name}
                onClick={() => onChange({ kind: 'pixel', value: preset.id })}
              >
                <CocoBotAvatar avatar={{ kind: 'pixel', value: preset.id }} size={24} />
              </button>
            )
          })}
        </div>
      ) : null}

      {avatarTab === 'ai' ? (
        <>
          <div className="coco-v2-avatar-search">
            <Search size={13} />
            <input
              type="text"
              className="coco-v2-avatar-search-input"
              placeholder="搜索 AI 图标（DeepSeek / Kimi / Claude…）"
              value={aiSearch}
              onChange={(event) => setAiSearch(event.target.value)}
            />
          </div>
          <div className="coco-v2-avatar-grid">
            {filteredAiIcons.map((item) => {
              const active = selectedAvatar.kind === 'ai' && selectedAvatar.value === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  className="coco-v2-avatar-cell"
                  data-active={active ? 'true' : 'false'}
                  title={item.label}
                  onClick={() => onChange({ kind: 'ai', value: item.id })}
                >
                  <CocoBotAvatar avatar={{ kind: 'ai', value: item.id }} size={18} />
                </button>
              )
            })}
          </div>
        </>
      ) : null}

      {avatarTab === 'upload' ? (
        <div className="coco-v2-avatar-upload-box">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="coco-v2-sr-only"
            onChange={(event) => void handleUploadFile(event)}
          />
          <button
            type="button"
            className="coco-v2-btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={13} />
            <span>选择图片并自动裁剪（128×128 WebP）</span>
          </button>
        </div>
      ) : null}
    </div>
  )
}
