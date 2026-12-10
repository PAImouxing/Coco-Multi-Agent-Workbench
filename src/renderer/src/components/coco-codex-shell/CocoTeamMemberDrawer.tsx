import React, { useEffect, useState } from 'react'
import { Check, RefreshCw, ShieldAlert, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import type {
  MultiModelTeamGroup,
  TeamBotAvatar,
  TeamBotEmployee
} from '../../../../shared/orchestration/multi-model-team-groups'
import { BOT_ROLE_PRESETS, getBotRolePreset } from './bot-role-presets'
import { CocoBotAvatar } from './CocoBotAvatar'
import { CocoAvatarPickerSection } from './CocoAvatarPickerSection'

const CUSTOM_TAG_SENTINEL = '__custom__'

function resolveInitialAvatar(
  member: TeamBotEmployee | null,
  fallbackAgentId: string
): TeamBotAvatar {
  if (member?.avatar) {
    return { ...member.avatar }
  }
  return { kind: 'ai', value: member?.agentId || fallbackAgentId || 'claude' }
}

function resolveInitialTagPreset(roleTag?: string): { preset: string; custom: string } {
  const clean = roleTag?.trim() || ''
  if (!clean) {
    return { preset: CUSTOM_TAG_SENTINEL, custom: '' }
  }
  const hit = BOT_ROLE_PRESETS.find((item) => item.id === clean)
  if (hit) {
    return { preset: hit.id, custom: '' }
  }
  return { preset: CUSTOM_TAG_SENTINEL, custom: clean }
}

export function CocoTeamMemberDrawer(props: {
  group: MultiModelTeamGroup
  member: TeamBotEmployee | null
  isCommanderFallback: boolean
  agentOptions: readonly { id: string; label: string }[]
  isDirty: boolean
  busy: boolean
  onClose: () => void
  onSave: (payload: Omit<TeamBotEmployee, 'id'> & { id?: string }) => void
  onRemoveFromGroup: (employeeId: string) => void
  onSyncGroup: () => void
}): React.JSX.Element {
  const {
    group,
    member,
    isCommanderFallback,
    agentOptions,
    isDirty,
    busy,
    onClose,
    onSave,
    onRemoveFromGroup,
    onSyncGroup
  } = props

  const isCommander = isCommanderFallback || member?.coreRole === 'commander'
  const initialAgentId = member?.agentId || group.commanderAgent || agentOptions[0]?.id || 'claude'
  const initialTagState = resolveInitialTagPreset(
    member?.roleTag || (isCommander ? '总管' : member?.roleTitle)
  )

  const [name, setName] = useState(
    member?.name || (isCommander ? `${group.commanderAgent} · 总指挥` : '')
  )
  const [agentId, setAgentId] = useState(initialAgentId)
  const [modelId, setModelId] = useState(
    member?.modelId || (isCommander ? group.commanderModelId || '' : '')
  )
  const [tagPreset, setTagPreset] = useState(initialTagState.preset)
  const [customTag, setCustomTag] = useState(initialTagState.custom)
  const [readOnly, setReadOnly] = useState(member ? member.readOnly : false)
  const [duties, setDuties] = useState(
    member?.duties ||
      (isCommander ? '总协调主管：负责全局拆解任务、审核风险与调度群内成员协同落地。' : '')
  )
  const [customRules, setCustomRules] = useState(member?.customRules || '')
  const [selectedAvatar, setSelectedAvatar] = useState<TeamBotAvatar>(() =>
    resolveInitialAvatar(member, initialAgentId)
  )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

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
    if (!duties.trim()) {
      setDuties(preset.prompt)
    }
  }

  const handleApplyPresetPrompt = (): void => {
    const preset = getBotRolePreset(tagPreset)
    if (!preset) {
      return
    }
    setReadOnly(preset.defaultReadOnly)
    setDuties(preset.prompt)
    toast.success(`已填入「${preset.label}」岗位预设模板`)
  }

  const handleSubmit = (event: React.FormEvent): void => {
    event.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) {
      toast.error('请先填写群员名称')
      return
    }
    const resolvedTag =
      tagPreset === CUSTOM_TAG_SENTINEL ? customTag.trim().slice(0, 12) : tagPreset
    const finalTag = resolvedTag || (isCommander ? '总管' : member?.roleTitle || '协同成员')

    onSave({
      ...(member ? { id: member.id } : {}),
      name: trimmedName,
      roleTitle: finalTag,
      roleTag: finalTag,
      agentId,
      ...(modelId.trim() ? { modelId: modelId.trim() } : { modelId: undefined }),
      effort: member?.effort,
      readOnly,
      duties: duties.trim() || '自定义协同岗位',
      customRules: customRules.trim(),
      source: member?.source ?? 'custom',
      avatar: { ...selectedAvatar },
      nativeBotId: member?.nativeBotId,
      managedNativeBotId: member?.managedNativeBotId,
      ownerGroupId: member?.ownerGroupId ?? group.id,
      coreRole: isCommander ? 'commander' : member?.coreRole
    })
  }

  const roleBadgeLabel = isCommander
    ? '总管'
    : member?.coreRole === 'advisor'
      ? '军师'
      : member?.coreRole === 'executor'
        ? '执行'
        : member?.roleTag || member?.roleTitle || '成员'

  return (
    <aside className="coco-v2-member-drawer" aria-label="群员设置">
      <div className="coco-v2-member-drawer-head">
        <div className="coco-v2-member-drawer-identity">
          <CocoBotAvatar avatar={selectedAvatar} agentId={agentId} name={name} size={24} />
          <div className="coco-v2-member-drawer-titles">
            <div className="coco-v2-member-drawer-name">
              <span>{name.trim() || '未命名群员'}</span>
              <span className="coco-v2-tag">{roleBadgeLabel}</span>
            </div>
            <div className="coco-v2-member-drawer-sub">{group.name} · 群员设置</div>
          </div>
        </div>
        <button
          type="button"
          className="coco-v2-icon-btn"
          aria-label="关闭群员设置"
          onClick={onClose}
        >
          <X size={15} />
        </button>
      </div>

      {isDirty ? (
        <div className="coco-v2-member-drawer-sync-bar">
          <span>配置已修改，尚未同步至本机技能</span>
          <button type="button" className="coco-v2-pill-btn" disabled={busy} onClick={onSyncGroup}>
            <RefreshCw size={11} />
            <span>立即同步</span>
          </button>
        </div>
      ) : null}

      <form className="coco-v2-member-drawer-form" onSubmit={handleSubmit}>
        <div className="coco-v2-member-drawer-body">
          <CocoAvatarPickerSection
            selectedAvatar={selectedAvatar}
            agentId={agentId}
            name={name}
            onChange={setSelectedAvatar}
          />

          <div className="coco-v2-add-bot-field">
            <label className="coco-v2-add-bot-label" htmlFor="coco-member-name">
              群员名称
            </label>
            <input
              id="coco-member-name"
              type="text"
              className="coco-v2-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：军师顾问 / 前端主程"
              required
            />
          </div>

          <div className="coco-v2-add-bot-field">
            <div className="coco-v2-member-drawer-label-row">
              <label className="coco-v2-add-bot-label" htmlFor="coco-member-tag">
                岗位预设 / 短签
              </label>
              {tagPreset !== CUSTOM_TAG_SENTINEL ? (
                <button
                  type="button"
                  className="coco-v2-link-btn"
                  onClick={handleApplyPresetPrompt}
                >
                  填入岗位模板
                </button>
              ) : null}
            </div>
            <select
              id="coco-member-tag"
              className="coco-v2-input"
              value={tagPreset}
              onChange={(event) => handleTagPresetChange(event.target.value)}
            >
              {BOT_ROLE_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}（{preset.defaultReadOnly ? '只读' : '可写'}）
                </option>
              ))}
              <option value={CUSTOM_TAG_SENTINEL}>自定义短签…</option>
            </select>
            {tagPreset === CUSTOM_TAG_SENTINEL ? (
              <input
                type="text"
                className="coco-v2-input"
                maxLength={12}
                placeholder="输入自定义短签（如：总管 / 审查 / 文案）"
                value={customTag}
                onChange={(event) => setCustomTag(event.target.value)}
              />
            ) : null}
          </div>

          <div className="coco-v2-add-bot-field">
            <label className="coco-v2-add-bot-label" htmlFor="coco-member-agent">
              底层真实代理
            </label>
            <select
              id="coco-member-agent"
              className="coco-v2-input"
              value={agentId}
              onChange={(event) => setAgentId(event.target.value)}
            >
              {agentOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="coco-v2-add-bot-field">
            <label className="coco-v2-add-bot-label" htmlFor="coco-member-model">
              指定模型（可选，留空遵循本机默认）
            </label>
            <input
              id="coco-member-model"
              type="text"
              className="coco-v2-input"
              placeholder="例如：claude-sonnet-4 / gpt-5.4 / gemini-2.5-pro"
              value={modelId}
              onChange={(event) => setModelId(event.target.value)}
            />
          </div>

          <label className="coco-v2-member-drawer-check">
            <input
              type="checkbox"
              checked={readOnly}
              onChange={(event) => setReadOnly(event.target.checked)}
            />
            <span>只读权限（仅审查、拆解与建议，不直接改动源码）</span>
          </label>

          <div className="coco-v2-add-bot-field">
            <label className="coco-v2-add-bot-label" htmlFor="coco-member-duties">
              岗位职责与系统提示词
            </label>
            <textarea
              id="coco-member-duties"
              className="coco-v2-textarea"
              rows={5}
              value={duties}
              onChange={(event) => setDuties(event.target.value)}
              placeholder="明确该群员的职责边界、协作方式与输出规范"
            />
          </div>

          <div className="coco-v2-add-bot-field">
            <label className="coco-v2-add-bot-label" htmlFor="coco-member-rules">
              红线与输出约束（可选）
            </label>
            <textarea
              id="coco-member-rules"
              className="coco-v2-textarea"
              rows={3}
              value={customRules}
              onChange={(event) => setCustomRules(event.target.value)}
              placeholder="例如：【红线】禁越权改代码/禁发真实对话测试；【输出】先给结论再列变更清单"
            />
          </div>

          {isCommander ? (
            <div className="coco-v2-member-drawer-guard">
              <ShieldAlert size={13} />
              <span>总指挥为本群唯一调度入口，不可移出群组；可随时切换底层代理或调整提示词。</span>
            </div>
          ) : null}
        </div>

        <div className="coco-v2-member-drawer-foot">
          {!isCommander && member ? (
            <button
              type="button"
              className="coco-v2-btn-danger-ghost"
              onClick={() => onRemoveFromGroup(member.id)}
            >
              <Trash2 size={13} />
              <span>移出本群</span>
            </button>
          ) : (
            <span />
          )}
          <div className="coco-v2-canvas-actions">
            <button type="button" className="coco-v2-btn-secondary" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="coco-v2-btn-primary">
              <Check size={13} />
              <span>保存修改</span>
            </button>
          </div>
        </div>
      </form>
    </aside>
  )
}
