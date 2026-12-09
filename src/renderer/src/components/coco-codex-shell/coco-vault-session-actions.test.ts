import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { CocoChatMessage, CocoRecentSession } from './coco-codex-shell-types'
import {
  applyOpenVaultSession,
  canDeleteVaultDiskHistory,
  dedupeAndFilterVaultSessions,
  deleteVaultHistoryIfSupported,
  formatVaultSessionDisplayTitle,
  formatVaultSessionTooltip,
  getRecentSessionVaultKeys,
  getVaultSessionIdentity,
  getVaultSessionKey,
  isSyntheticVaultFilePath,
  pruneOrphanVaultMessages,
  sanitizePersistedSessions
} from './coco-vault-session-actions'

function makeVaultSession(overrides: Partial<AiVaultSession> = {}): AiVaultSession {
  return {
    id: overrides.id ?? 'local:codex:01a245e7:rollout.jsonl',
    sessionId: overrides.sessionId ?? '01a245e7-cabc-7590-a781-c7a5312b0eee',
    agent: overrides.agent ?? 'codex',
    title: overrides.title ?? 'Home',
    filePath:
      overrides.filePath ??
      'C:\\Users\\amd\\.codex\\sessions\\2026\\12\\05\\rollout-2026-12-05-01a245e7-cabc-7590-a781-c7a5312b0eee.jsonl',
    cwd: overrides.cwd,
    branch: overrides.branch,
    updatedAt: overrides.updatedAt ?? '2026-12-05T11:25:17.744Z',
    modifiedAt: overrides.modifiedAt ?? '2026-12-05T11:25:17.744Z',
    messageCount: overrides.messageCount ?? 2,
    totalTokens: overrides.totalTokens ?? 0,
    previewMessages: overrides.previewMessages ?? [],
    ...overrides
  } as AiVaultSession
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('coco-vault-session-actions', () => {
  it('switches to read-only preview without inflating recentSessions when opening a vault item', () => {
    const vs = makeVaultSession()
    const next = applyOpenVaultSession(vs, 'codex')
    expect(next).toEqual({
      activeSessionId: getVaultSessionKey(vs),
      activeAgentId: 'codex',
      activeSection: 'chat',
      activeDrawer: null
    })
  })

  it('dedupes synthetic #orca-journal duplicates in favor of real disk rollout files and respects hidden keys', () => {
    const synthetic = makeVaultSession({
      id: 'local:codex:01a245e7:journal',
      sessionId: '01a245e7-cabc-7590-a781-c7a5312b0eee',
      filePath:
        'C:\\Users\\amd\\AppData\\Roaming\\Coco\\agent-session-domain.db#orca-journal:542422b8-617e-42aa-9727-4218eb664b82',
      updatedAt: '2026-12-05T11:25:18.180Z'
    })
    const realFile = makeVaultSession({
      id: 'local:codex:01a245e7:rollout',
      sessionId: '01a245e7-cabc-7590-a781-c7a5312b0eee',
      filePath:
        'C:\\Users\\amd\\.codex\\sessions\\2026\\12\\05\\rollout-2026-12-05-01a245e7-cabc-7590-a781-c7a5312b0eee.jsonl',
      updatedAt: '2026-12-05T11:25:17.744Z'
    })
    const hiddenItem = makeVaultSession({
      id: 'local:codex:hidden-1',
      sessionId: '11111111-1111-1111-1111-111111111111',
      title: '隐藏会话'
    })
    const archivedInRecent: CocoRecentSession = {
      id: 'vault:local:codex:archived-1',
      title: '已归档会话',
      agentId: 'codex',
      vaultAgent: 'codex',
      vaultSessionId: '22222222-2222-2222-2222-222222222222',
      archived: true,
      updatedAt: 1
    }
    const archivedVault = makeVaultSession({
      id: 'local:codex:archived-1-alt',
      sessionId: '22222222-2222-2222-2222-222222222222',
      title: '已归档会话'
    })

    const filtered = dedupeAndFilterVaultSessions(
      [synthetic, realFile, hiddenItem, archivedVault],
      [archivedInRecent],
      [getVaultSessionIdentity(hiddenItem)],
      8
    )

    expect(filtered).toHaveLength(1)
    expect(filtered[0].id).toBe(realFile.id)
  })

  it('cleans legacy preview-only vault copies from persisted recentSessions while keeping real or archived ones', () => {
    const legacyPreview: CocoRecentSession = {
      id: 'vault:old-home-1',
      title: 'Home',
      agentId: 'codex',
      updatedAt: 1
    }
    const archivedVault: CocoRecentSession = {
      id: 'vault:archived-1',
      title: '归档的 Home',
      agentId: 'codex',
      archived: true,
      updatedAt: 2
    }
    const realChatted: CocoRecentSession = {
      id: 'vault:chatted-1',
      title: '继续聊过的历史',
      agentId: 'codex',
      updatedAt: 3
    }
    const messagesBySession: Record<string, CocoChatMessage[]> = {
      'vault:old-home-1': [
        {
          id: 'vault-summary-old-home-1',
          role: 'assistant',
          content: '只读预览',
          agentId: 'codex',
          model: 'codex',
          createdAt: 1
        }
      ],
      'vault:chatted-1': [
        {
          id: 'msg-u-1',
          role: 'user',
          content: '帮我重构',
          agentId: 'codex',
          model: 'codex',
          createdAt: 3
        }
      ]
    }

    const cleaned = sanitizePersistedSessions(
      [legacyPreview, archivedVault, realChatted],
      messagesBySession
    )
    expect(cleaned.map((s) => s.id)).toEqual(['vault:archived-1', 'vault:chatted-1'])

    const prunedMsgs = pruneOrphanVaultMessages(cleaned, messagesBySession)
    expect(Object.keys(prunedMsgs)).toEqual(['vault:chatted-1'])
  })

  it('improves readability of duplicate Home and Orca bootstrap titles without touching real titles', () => {
    const realTitled = makeVaultSession({ title: '新增主题媒体存储与轮廓引擎' })
    expect(formatVaultSessionDisplayTitle(realTitled, 'Codex')).toBe('新增主题媒体存储与轮廓引擎')

    const homeWithPrompt = makeVaultSession({
      title: 'Home',
      previewMessages: [
        {
          role: 'user',
          text: '修复侧栏点击多出一条历史会话的问题',
          timestamp: '2026-12-05T11:25:17.744Z'
        }
      ]
    })
    expect(formatVaultSessionDisplayTitle(homeWithPrompt, 'Codex')).toBe(
      '修复侧栏点击多出一条历史会话的问题'
    )

    const botHome = makeVaultSession({
      title: 'Home',
      cwd: 'C:\\Users\\amd\\AppData\\Roaming\\Coco\\bots\\codex-gpt-2',
      previewMessages: [
        {
          role: 'user',
          text: "[Orca: you are in your first run until your owner's first message]",
          timestamp: '2026-12-05T11:25:17.744Z'
        }
      ],
      updatedAt: '2026-12-05T11:25:17.744Z'
    })
    const botLabel = formatVaultSessionDisplayTitle(botHome, 'Codex')
    expect(botLabel).toMatch(/^gpt-2 · \d{2}-\d{2}$/)
    expect(formatVaultSessionTooltip(botHome, 'Codex', botLabel)).toContain(
      '目录：C:\\Users\\amd\\AppData\\Roaming\\Coco\\bots\\codex-gpt-2'
    )

    const bootstrapNoCwd = makeVaultSession({
      title:
        "[Orca: you are in your first run until your owner's first message here is handled...]",
      cwd: undefined,
      updatedAt: '2026-12-05T11:25:18.180Z'
    })
    expect(formatVaultSessionDisplayTitle(bootstrapNoCwd, 'Antigravity')).toMatch(
      /^Antigravity 初始化 · \d{2}-\d{2} \d{2}:\d{2}$/
    )
  })

  it('routes synthetic #orca-journal sessions to coco-only removal and explains Codex CLI failures clearly', async () => {
    const syntheticPath =
      'C:\\Users\\amd\\AppData\\Roaming\\Coco\\agent-session-domain.db#orca-journal:542422b8'
    expect(isSyntheticVaultFilePath(syntheticPath, 'codex')).toBe(true)
    expect(canDeleteVaultDiskHistory({ vaultAgent: 'codex', vaultFilePath: syntheticPath })).toBe(
      false
    )

    const deleteSessionMock = vi.fn()
    vi.stubGlobal('window', { api: { aiVault: { deleteSession: deleteSessionMock } } })

    const syntheticRes = await deleteVaultHistoryIfSupported({
      vaultAgent: 'codex',
      vaultSessionId: '01a245e7-cabc-7590-a781-c7a5312b0eee',
      vaultFilePath: syntheticPath
    })
    expect(syntheticRes).toEqual({ ok: true, mode: 'coco-only' })
    expect(deleteSessionMock).not.toHaveBeenCalled()

    const realPath =
      'C:\\Users\\amd\\.codex\\sessions\\2026\\12\\05\\rollout-2026-12-05-01a245e7-cabc-7590-a781-c7a5312b0eee.jsonl'
    deleteSessionMock.mockResolvedValueOnce({
      outcome: 'failed',
      agent: 'codex',
      error: 'Error: failed to delete session'
    })
    const failedRes = await deleteVaultHistoryIfSupported({
      vaultAgent: 'codex',
      vaultSessionId: '01a245e7-cabc-7590-a781-c7a5312b0eee',
      vaultFilePath: realPath
    })
    expect(failedRes.ok).toBe(false)
    expect(failedRes.error).toContain('仅从 Coco 移除')

    deleteSessionMock.mockResolvedValueOnce({ outcome: 'deleted' })
    const okRes = await deleteVaultHistoryIfSupported({
      vaultAgent: 'codex',
      vaultSessionId: '01a245e7-cabc-7590-a781-c7a5312b0eee',
      vaultFilePath: realPath
    })
    expect(okRes).toEqual({ ok: true, mode: 'disk-and-coco' })

    expect(
      getRecentSessionVaultKeys({
        id: 'vault:raw-1',
        vaultAgent: 'codex',
        vaultSessionId: '01A245E7-CABC-7590-A781-C7A5312B0EEE'
      })
    ).toEqual([
      'vault:raw-1',
      'vault:01A245E7-CABC-7590-A781-C7A5312B0EEE',
      'codex:01a245e7-cabc-7590-a781-c7a5312b0eee'
    ])
  })
})
