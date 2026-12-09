import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { CocoChatMessage, CocoRecentSession } from './coco-codex-shell-types'
import {
  applyHideVaultSessions,
  applyOpenVaultSession,
  canDeleteVaultDiskHistory,
  dedupeAndFilterVaultSessions,
  deleteVaultHistoryIfSupported,
  filterAvailableVaultSessions,
  formatVaultSessionDisplayTitle,
  formatVaultSessionTooltip,
  getRecentSessionVaultKeys,
  getVaultSessionIdentity,
  getVaultSessionKey,
  isProtectedExternalIdeVaultPath,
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

    // 默认安全模式：未显式勾选删盘时仅从 Coco 移除，不触碰磁盘
    const defaultSafeRes = await deleteVaultHistoryIfSupported({
      vaultAgent: 'codex',
      vaultSessionId: '01a245e7-cabc-7590-a781-c7a5312b0eee',
      vaultFilePath: realPath
    })
    expect(defaultSafeRes).toEqual({ ok: true, mode: 'coco-only' })
    expect(deleteSessionMock).not.toHaveBeenCalled()

    deleteSessionMock.mockResolvedValueOnce({
      outcome: 'failed',
      agent: 'codex',
      error: 'Error: failed to delete session'
    })
    const failedRes = await deleteVaultHistoryIfSupported(
      {
        vaultAgent: 'codex',
        vaultSessionId: '01a245e7-cabc-7590-a781-c7a5312b0eee',
        vaultFilePath: realPath
      },
      { deleteDisk: true }
    )
    expect(failedRes.ok).toBe(false)
    expect(failedRes.error).toContain('仅从 Coco 移除')

    deleteSessionMock.mockResolvedValueOnce({ outcome: 'deleted' })
    const okRes = await deleteVaultHistoryIfSupported(
      {
        vaultAgent: 'codex',
        vaultSessionId: '01a245e7-cabc-7590-a781-c7a5312b0eee',
        vaultFilePath: realPath
      },
      { deleteDisk: true }
    )
    expect(okRes).toEqual({ ok: true, mode: 'disk-and-coco' })

    expect(
      getRecentSessionVaultKeys({
        id: 'vault:raw-1',
        vaultAgent: 'codex',
        vaultSessionId: '01A245E7-CABC-7590-A781-C7A5312B0EEE',
        vaultStructuredSessionId: '6A793690-CE06-4D00-87EC-2109CE076DCB',
        vaultFilePath: syntheticPath
      })
    ).toEqual([
      'vault:raw-1',
      'vault:01A245E7-CABC-7590-A781-C7A5312B0EEE',
      'codex:01a245e7-cabc-7590-a781-c7a5312b0eee',
      'vault:6A793690-CE06-4D00-87EC-2109CE076DCB',
      'journal:6a793690-ce06-4d00-87ec-2109ce076dcb',
      'codex:6a793690-ce06-4d00-87ec-2109ce076dcb',
      'journal:542422b8',
      'vault:542422b8',
      'codex:542422b8'
    ])
  })

  it('protects external Antigravity IDE brain directories from disk deletion even when deleteDisk is enabled', async () => {
    const idePath =
      'C:\\Users\\amd\\.gemini\\antigravity\\brain\\18344c0c-3ea5-44fe-bb2e-82f9af5d9a3b\\.system_generated\\logs\\transcript_full.jsonl'
    const ideAltPath =
      'C:\\Users\\amd\\.gemini\\antigravity-ide\\brain\\18344c0c-3ea5-44fe-bb2e-82f9af5d9a3b\\.system_generated\\logs\\transcript.jsonl'
    const cliPath =
      'C:\\Users\\amd\\.gemini\\antigravity-cli\\brain\\f8b32d22-dbec-494a-a2a1-2ad434c9a364\\.system_generated\\logs\\transcript_full.jsonl'

    expect(isProtectedExternalIdeVaultPath(idePath, 'antigravity')).toBe(true)
    expect(isProtectedExternalIdeVaultPath(ideAltPath, 'antigravity')).toBe(true)
    expect(isProtectedExternalIdeVaultPath(cliPath, 'antigravity')).toBe(false)
    expect(canDeleteVaultDiskHistory({ vaultAgent: 'antigravity', vaultFilePath: idePath })).toBe(
      false
    )
    expect(canDeleteVaultDiskHistory({ vaultAgent: 'antigravity', vaultFilePath: cliPath })).toBe(
      true
    )

    const deleteSessionMock = vi.fn()
    vi.stubGlobal('window', { api: { aiVault: { deleteSession: deleteSessionMock } } })

    const ideRes = await deleteVaultHistoryIfSupported(
      {
        vaultAgent: 'antigravity',
        vaultSessionId: '18344c0c-3ea5-44fe-bb2e-82f9af5d9a3b',
        vaultFilePath: idePath
      },
      { deleteDisk: true }
    )
    expect(ideRes).toEqual({ ok: true, mode: 'coco-only' })
    expect(deleteSessionMock).not.toHaveBeenCalled()
  })

  it('dedupes and jointly hides #orca-journal records paired with different native session IDs via structuredSession', () => {
    const journalRow = makeVaultSession({
      id: 'local:antigravity:49c8402b:journal',
      agent: 'antigravity',
      sessionId: '49c8402b-982c-405a-abaf-12172f42bf43',
      filePath:
        'C:\\Users\\amd\\AppData\\Roaming\\Coco\\agent-session-domain.db#orca-journal:49c8402b-982c-405a-abaf-12172f42bf43',
      cwd: 'C:\\Users\\amd\\AppData\\Roaming\\Coco\\bots\\replies-you-owe'
    })
    const nativeRow = makeVaultSession({
      id: 'local:antigravity:01b5a685:cli',
      agent: 'antigravity',
      sessionId: '01b5a685-26a3-4c81-8628-282a86e2f366',
      filePath:
        'C:\\Users\\amd\\.gemini\\antigravity-cli\\brain\\01b5a685-26a3-4c81-8628-282a86e2f366\\.system_generated\\logs\\transcript_full.jsonl',
      structuredSession: {
        sessionId: '49c8402b-982c-405a-abaf-12172f42bf43',
        workspaceId: 'folder:33e9b043'
      }
    })

    // 跨 ID 去重时优先保留真实磁盘记录
    const deduped = filterAvailableVaultSessions([journalRow, nativeRow], [], [])
    expect(deduped).toHaveLength(1)
    expect(deduped[0].id).toBe(nativeRow.id)

    // 隐藏其中一侧后，另一侧同步从列表彻底消失不复生
    const hideKeys = getRecentSessionVaultKeys({
      id: getVaultSessionKey(nativeRow),
      vaultAgent: 'antigravity',
      vaultSessionId: nativeRow.sessionId,
      vaultStructuredSessionId: nativeRow.structuredSession?.sessionId,
      vaultFilePath: nativeRow.filePath
    })
    const hiddenState = applyHideVaultSessions([], [journalRow, nativeRow], null, null, hideKeys)
    expect(hiddenState?.vaultSessions).toEqual([])
    expect(
      filterAvailableVaultSessions([journalRow, nativeRow], [], hiddenState?.hiddenVaultKeys ?? [])
    ).toEqual([])
  })
})
