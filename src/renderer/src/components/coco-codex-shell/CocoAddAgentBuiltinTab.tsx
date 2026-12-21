import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, RefreshCw, RotateCcw, Search } from 'lucide-react'
import { toast } from 'sonner'
import { useDetectedAgents } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { useAppStore } from '@/store/index'
import { isStructuredChatCapableAgent } from './coco-agent-capability-routing'
import {
  GEMINI_DESKTOP_AGENT_ID,
  buildBuiltinCocoAgentEntry,
  describeBuiltinCocoAgentProtocol,
  listSupportedBuiltinCatalogAgents,
  type CocoBuiltinAgentId
} from './coco-agent-catalog'
import { CocoAgentIcon } from './CocoAgentIcons'
import { useCocoCodexShellStore, type CocoAgentEntry } from './coco-codex-shell-store'
import { restoreBuiltinAgentsToSidebar } from './CocoEmptyAgentStage'
import { hydrateGeminiDesktopEnvironment } from './coco-gemini-desktop-remediation'

type BuiltinRow = {
  id: CocoBuiltinAgentId
  entry: CocoAgentEntry
  protocol: string
  installed: boolean
  alreadyAdded: boolean
  disabled: boolean
  alreadyVisible: boolean
}

export function CocoAddAgentBuiltinTab(props: { onClose: () => void }): React.JSX.Element {
  const addedBuiltinAgentIds = useCocoCodexShellStore((s) => s.addedBuiltinAgentIds)
  const disabledTuiAgents = useAppStore((s) => s.settings?.disabledTuiAgents)
  const { detectedIds, isLoading, isRefreshing, detectionFailed, refresh } = useDetectedAgents(
    { kind: 'local' },
    'all'
  )

  const [query, setQuery] = useState('')
  const [addingId, setAddingId] = useState<string | null>(null)
  const [geminiDesktopInstalled, setGeminiDesktopInstalled] = useState(false)
  const probeGeminiDesktopInstalled = useCallback(async (): Promise<boolean> => {
    const detect =
      typeof window !== 'undefined' ? window.api?.geminiDesktop?.detectInstalled : undefined
    if (typeof detect !== 'function') {
      return false
    }
    try {
      const result = await detect()
      return Boolean(result?.installed)
    } catch {
      return false
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void probeGeminiDesktopInstalled().then((installed) => {
      if (!cancelled) {
        setGeminiDesktopInstalled(installed)
      }
    })
    return () => {
      cancelled = true
    }
  }, [probeGeminiDesktopInstalled])

  const effectiveDetectedIds = useMemo<readonly string[] | null>(() => {
    if (detectedIds === null) {
      return null
    }
    const baseIds: readonly string[] = detectedIds
    if (!geminiDesktopInstalled || baseIds.includes(GEMINI_DESKTOP_AGENT_ID)) {
      return baseIds
    }
    return [...baseIds, GEMINI_DESKTOP_AGENT_ID]
  }, [detectedIds, geminiDesktopInstalled])

  const supportedIds = useMemo(() => listSupportedBuiltinCatalogAgents(), [])

  const { hiddenCount, addableRows } = useMemo(() => {
    const installedSet = new Set<string>(effectiveDetectedIds ?? [])
    const addedSet = new Set<string>(addedBuiltinAgentIds)
    const disabledSet = new Set<string>(disabledTuiAgents ?? [])
    let hidden = 0
    const addable: BuiltinRow[] = []

    for (const id of supportedIds) {
      const alreadyAdded = addedSet.has(id)
      const disabled = disabledSet.has(id)
      const alreadyVisible = alreadyAdded && !disabled
      if (alreadyVisible) {
        hidden += 1
        continue
      }
      addable.push({
        id,
        entry: buildBuiltinCocoAgentEntry(id),
        protocol: describeBuiltinCocoAgentProtocol(id, isStructuredChatCapableAgent(id)),
        installed: installedSet.has(id),
        alreadyAdded,
        disabled,
        alreadyVisible
      })
    }
    return { hiddenCount: hidden, addableRows: addable }
  }, [supportedIds, effectiveDetectedIds, addedBuiltinAgentIds, disabledTuiAgents])

  const trimmedQuery = query.trim().toLowerCase()
  const filteredRows = useMemo(() => {
    if (!trimmedQuery) {
      return addableRows
    }
    return addableRows.filter((row) => {
      const hay =
        `${row.entry.name} ${row.id} ${row.entry.commandOrUrl ?? ''} ${row.protocol}`.toLowerCase()
      return hay.includes(trimmedQuery)
    })
  }, [addableRows, trimmedQuery])

  const actionableRows = useMemo(
    () => filteredRows.filter((row) => row.installed || (row.alreadyAdded && row.disabled)),
    [filteredRows]
  )
  const uninstalledRows = useMemo(
    () => filteredRows.filter((row) => !row.installed && !(row.alreadyAdded && row.disabled)),
    [filteredRows]
  )

  const initialScanning = detectedIds === null
  const scanning = isLoading || isRefreshing || detectedIds === null

  const handleRescan = (): void => {
    if (scanning) {
      return
    }
    void Promise.all([refresh(), probeGeminiDesktopInstalled()]).then(([ids, desktopInstalled]) => {
      setGeminiDesktopInstalled(desktopInstalled)
      const outcome = useAppStore.getState().readLocalAgentInventory?.(undefined, true)
      if (outcome?.state === 'failed') {
        toast.error('重新检测本机代理失败，请检查系统环境后重试')
        return
      }
      const baseIds: readonly string[] = ids
      const mergedIds =
        desktopInstalled && !baseIds.includes(GEMINI_DESKTOP_AGENT_ID)
          ? [...baseIds, GEMINI_DESKTOP_AGENT_ID]
          : baseIds
      const supportedSet = new Set<string>(supportedIds)
      const count = mergedIds.filter((id) => supportedSet.has(id)).length
      toast.success(`重新检测完成：本机共检测到 ${count} 个已安装内置代理`)
    })
  }

  const handleAddOrRestore = async (row: BuiltinRow): Promise<void> => {
    if (addingId) {
      return
    }
    setAddingId(row.id)
    try {
      const res = await restoreBuiltinAgentsToSidebar([row.id], { activateFirst: true })
      if (res.ok) {
        toast.success(
          row.disabled
            ? `已恢复「${row.entry.name}」到侧边栏`
            : `已添加「${row.entry.name}」到侧边栏`
        )
        if (row.id === GEMINI_DESKTOP_AGENT_ID) {
          void hydrateGeminiDesktopEnvironment()
          props.onClose()
        }
      }
    } finally {
      setAddingId(null)
    }
  }

  return (
    <>
      <div className="coco-add-agent-body">
        <div className="coco-add-agent-toolbar">
          <div className="coco-add-agent-search-wrap">
            <Search size={13} className="coco-add-agent-search-icon" aria-hidden="true" />
            <input
              type="text"
              className="coco-add-agent-search"
              placeholder="搜索内置代理名称或 CLI 命令…"
              aria-label="搜索内置代理"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !isImeOwnedKeyboardEvent(event)) {
                  event.preventDefault()
                }
              }}
            />
          </div>
          <button
            type="button"
            className="coco-onboard-rescan-btn"
            disabled={scanning}
            onClick={handleRescan}
          >
            <RefreshCw size={12} className={scanning ? 'coco-v2-quota-spin' : undefined} />
            <span>{scanning ? '检测中…' : '重新检测本机'}</span>
          </button>
        </div>

        {initialScanning ? (
          <div className="coco-onboard-empty" role="status" aria-live="polite">
            <div className="coco-onboard-empty-title">正在检测本机已安装的 AI 工具…</div>
            <div className="coco-onboard-empty-desc">
              纯只读检查本机可执行路径，不会发起网络请求或修改系统配置。
            </div>
          </div>
        ) : detectionFailed && actionableRows.length === 0 && !trimmedQuery ? (
          <div className="coco-onboard-empty" role="alert">
            <div className="coco-onboard-empty-title">本机代理检测失败</div>
            <div className="coco-onboard-empty-desc">
              未能读取本机命令环境，请点击右上角「重新检测本机」重试，或切换至「API 令牌 /
              中转站」。
            </div>
          </div>
        ) : addableRows.length === 0 ? (
          <div className="coco-onboard-empty">
            <div className="coco-onboard-empty-title">全部支持的本机代理均已在侧边栏</div>
            <div className="coco-onboard-empty-desc">
              如需接入更多模型，可切换至「API 令牌 / 中转站」配置直连对话。
            </div>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="coco-onboard-empty">
            <div className="coco-onboard-empty-title">未找到匹配的内置代理</div>
            <div className="coco-onboard-empty-desc">
              请尝试更换关键词，或清空搜索框查看全部代理。
            </div>
          </div>
        ) : (
          <div className="coco-add-agent-list" role="list" aria-label="可添加的本机内置代理">
            {actionableRows.map((row) => {
              const isRestorable = row.alreadyAdded && row.disabled
              const busy = addingId === row.id
              return (
                <div key={row.id} className="coco-add-agent-row" role="listitem">
                  <div className="coco-onboard-row-left">
                    <CocoAgentIcon agent={row.entry} size={20} animated={false} />
                    <div className="coco-onboard-row-info">
                      <span className="coco-onboard-row-name">{row.entry.name}</span>
                      <span className="coco-onboard-row-meta">
                        {row.protocol} · {row.entry.commandOrUrl || row.id}
                      </span>
                    </div>
                  </div>
                  <div className="coco-add-agent-row-right">
                    <span className="coco-onboard-tag" data-tone={isRestorable ? 'warn' : 'ok'}>
                      {isRestorable ? '已禁用 · 可恢复' : '已安装'}
                    </span>
                    <button
                      type="button"
                      className="coco-add-agent-action-btn"
                      disabled={Boolean(addingId)}
                      onClick={() => void handleAddOrRestore(row)}
                    >
                      {isRestorable ? <RotateCcw size={12} /> : <Plus size={12} />}
                      <span>{busy ? '处理中…' : isRestorable ? '恢复' : '添加'}</span>
                    </button>
                  </div>
                </div>
              )
            })}

            {uninstalledRows.map((row) => (
              <div key={row.id} className="coco-add-agent-row" data-disabled="true" role="listitem">
                <div className="coco-onboard-row-left">
                  <CocoAgentIcon agent={row.entry} size={20} animated={false} />
                  <div className="coco-onboard-row-info">
                    <span className="coco-onboard-row-name">{row.entry.name}</span>
                    <span className="coco-onboard-row-meta">
                      {row.protocol} · 命令：{row.entry.commandOrUrl || row.id}
                    </span>
                  </div>
                </div>
                <span className="coco-onboard-tag" data-tone="off">
                  未安装
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="coco-onboard-foot">
        <span className="coco-add-agent-foot-stat">
          已隐藏侧栏已有 {hiddenCount} 个 · 可添加 {addableRows.length} 个
        </span>
        <div className="coco-onboard-foot-right">
          <button type="button" className="coco-v2-btn-primary" onClick={props.onClose}>
            完成
          </button>
        </div>
      </div>
    </>
  )
}
