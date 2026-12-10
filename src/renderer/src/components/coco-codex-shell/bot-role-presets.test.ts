import { describe, expect, it } from 'vitest'
import { normalizeMultiModelTeamWorkspace } from '../../../../shared/orchestration/multi-model-team-groups'
import {
  BOT_ROLE_PRESETS,
  MAX_BOT_UPLOAD_AVATAR_BYTES,
  PIXEL_BOT_PRESETS,
  getBotRolePreset,
  validateUploadedAvatarDataUrl
} from './bot-role-presets'

const EXPECTED_READONLY_ROLES = new Set(['审查', '架构', '安全', '设计', '产品', '调研'])

describe('bot-role-presets 岗位红线与像素头像门禁', () => {
  it('包含 13 个唯一岗位，每个岗位必须包含【红线】【输出】与防越权死循环约束', () => {
    expect(BOT_ROLE_PRESETS).toHaveLength(13)
    const ids = new Set(BOT_ROLE_PRESETS.map((p) => p.id))
    expect(ids.size).toBe(13)

    for (const preset of BOT_ROLE_PRESETS) {
      expect(preset.prompt.trim().length).toBeGreaterThan(60)
      expect(preset.prompt).toContain('【红线】')
      expect(preset.prompt).toContain('【输出】')
      expect(preset.prompt).toMatch(/不越权派活|轮数上限/)
      if (EXPECTED_READONLY_ROLES.has(preset.id)) {
        expect(preset.defaultReadOnly).toBe(true)
        expect(preset.prompt).toContain('只读')
      } else {
        expect(preset.defaultReadOnly).toBe(false)
      }
      expect(getBotRolePreset(preset.id)?.id).toBe(preset.id)
    }
  })

  it('内置 20 款唯一像素 Bot 头像预设', () => {
    expect(PIXEL_BOT_PRESETS).toHaveLength(20)
    const ids = new Set(PIXEL_BOT_PRESETS.map((p) => p.id))
    expect(ids.size).toBe(20)
  })

  it('自定义上传头像拦截非法格式与超过 12 KB 体积', () => {
    const tinyWebp = `data:image/webp;base64,${'A'.repeat(120)}`
    expect(validateUploadedAvatarDataUrl(tinyWebp)).toEqual({ ok: true })

    expect(validateUploadedAvatarDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toMatchObject({
      ok: false
    })

    const oversized = `data:image/webp;base64,${'A'.repeat(Math.ceil((MAX_BOT_UPLOAD_AVATAR_BYTES * 4) / 3) + 128)}`
    expect(validateUploadedAvatarDataUrl(oversized)).toMatchObject({ ok: false })
  })

  it('normalizeMultiModelTeamWorkspace 保留有效 avatar/roleTag 并过滤超限上传头像', () => {
    const ws = normalizeMultiModelTeamWorkspace({
      activeGroupId: 'grp-1',
      groups: [
        {
          id: 'grp-1',
          skillId: 'coco-team-demo',
          name: '演示群',
          memberEmployeeIds: ['emp-1', 'emp-2'],
          commanderAgent: 'claude',
          advisorAgent: 'antigravity',
          executorAgent: 'codex'
        }
      ],
      employees: [
        {
          id: 'emp-1',
          name: '审查官',
          roleTitle: '代码审查',
          roleTag: '审查',
          agentId: 'codex',
          readOnly: true,
          duties: '只读审查',
          customRules: '',
          source: 'custom',
          avatar: { kind: 'pixel', value: 'px-nibb' }
        },
        {
          id: 'emp-2',
          name: '超限图',
          roleTitle: '前端',
          agentId: 'claude',
          readOnly: false,
          duties: '前端',
          customRules: '',
          source: 'custom',
          avatar: { kind: 'upload', value: `data:image/png;base64,${'A'.repeat(25_000)}` }
        }
      ]
    })

    const emp1 = ws.employees.find((e) => e.id === 'emp-1')
    const emp2 = ws.employees.find((e) => e.id === 'emp-2')
    expect(emp1?.roleTag).toBe('审查')
    expect(emp1?.avatar).toEqual({ kind: 'pixel', value: 'px-nibb' })
    expect(emp2?.avatar).toBeUndefined()
  })
})
