import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { toast } from 'sonner'
import { isTuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import { useDetectedAgents } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { prewarmVisibleAgentCatalogs } from '@/components/team-preset/team-agent-model-catalog-store'
import { useAppStore } from '@/store/index'
import { isStructuredChatCapableAgent } from './coco-agent-capability-routing'
import {
  GEMINI_DESKTOP_AGENT_ID,
  buildBuiltinCocoAgentEntry,
  describeBuiltinCocoAgentProtocol,
  listSupportedBuiltinCatalogAgents,
  type CocoBuiltinAgentId
} from './coco-agent-catalog'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { restoreBuiltinAgentsToSidebar } from './CocoEmptyAgentStage'
import { CocoOnboardingDetectBody, type OnboardingCatalogRow } from './CocoOnboardingDetectBody'

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function buildOnboardingCatalogRows(params: {
  supportedIds: readonly CocoBuiltinAgentId[]
  detectedIds: readonly string[] | null
  addedBuiltinAgentIds: readonly string[]
  disabledTuiAgents?: readonly string[] | null
}): {
  installedRows: OnboardingCatalogRow[]
  uninstalledRows: OnboardingCatalogRow[]
} {
  const installedSet = new Set<string>(params.detectedIds ?? [])
  const addedSet = new Set<string>(params.addedBuiltinAgentIds)
  const disabledSet = new Set<string>(params.disabledTuiAgents ?? [])
  const installedRows: OnboardingCatalogRow[] = []
  const uninstalledRows: OnboardingCatalogRow[] = []

  for (const id of params.supportedIds) {
    const entry = buildBuiltinCocoAgentEntry(id)
    const alreadyAdded = addedSet.has(id)
    const disabled = disabledSet.has(id)
    const row: OnboardingCatalogRow = {
      id,
      entry,
      protocol: describeBuiltinCocoAgentProtocol(id, isStructuredChatCapableAgent(id)),
      installed: installedSet.has(id),
      alreadyAdded,
      disabled,
      alreadyVisible: alreadyAdded && !disabled
    }
    if (row.installed) {
      installedRows.push(row)
    } else {
      uninstalledRows.push(row)
    }
  }

  return { installedRows, uninstalledRows }
}

export function CocoOnboardingDetectModal(): React.JSX.Element | null {
  const open = useCocoCodexShellStore((s) => s.onboardingDetectModalOpen)
  const onboardingDone = useCocoCodexShellStore((s) => s.onboardingAgentDetectDone)
  const addedBuiltinAgentIds = useCocoCodexShellStore((s) => s.addedBuiltinAgentIds)
  const completeOnboardingDetect = useCocoCodexShellStore((s) => s.completeOnboardingDetect)
  const setOnboardingDetectModalOpen = useCocoCodexShellStore((s) => s.setOnboardingDetectModalOpen)

  const disabledTuiAgents = useAppStore((s) => s.settings?.disabledTuiAgents)

  const { detectedIds, isLoading, isRefreshing, detectionFailed, refresh } = useDetectedAgents(
    open ? { kind: 'local' } : undefined,
    'all'
  )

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
    if (!open) {
      return
    }
    let cancelled = false
    void probeGeminiDesktopInstalled().then((installed) => {
      if (!cancelled) {
        setGeminiDesktopInstalled(installed)
      }
    })
    return () => {
      cancelled = true
    }
  }, [open, probeGeminiDesktopInstalled])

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
  const { installedRows, uninstalledRows } = useMemo(
    () =>
      buildOnboardingCatalogRows({
        supportedIds,
        detectedIds: effectiveDetectedIds,
        addedBuiltinAgentIds,
        disabledTuiAgents
      }),
    [supportedIds, effectiveDetectedIds, addedBuiltinAgentIds, disabledTuiAgents]
  )

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [showMore, setShowMore] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const seenInstalledRef = useRef<Set<string>>(new Set())
  const wasOpenRef = useRef(false)
  const modalRef = useRef<HTMLDivElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      seenInstalledRef.current = new Set()
      setSelectedIds([])
      setShowMore(false)
      setSubmitting(false)
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
      requestAnimationFrame(() => {
        const firstFocusable = modalRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)
        ;(firstFocusable ?? modalRef.current)?.focus()
      })
    } else if (!open && wasOpenRef.current) {
      const target = previousFocusRef.current
      previousFocusRef.current = null
      if (target && target.isConnected) {
        requestAnimationFrame(() => target.focus())
      }
    }
    wasOpenRef.current = open
  }, [open])

  useEffect(() => {
    if (!open || effectiveDetectedIds === null) {
      return
    }
    const selectableSet = new Set<string>(
      installedRows.filter((row) => !row.alreadyVisible).map((row) => row.id)
    )
    const newlyInstalled = installedRows
      .filter((row) => !row.alreadyVisible && !seenInstalledRef.current.has(row.id))
      .map((row) => row.id)

    for (const row of installedRows) {
      seenInstalledRef.current.add(row.id)
    }

    const structuredInstalled = installedRows
      .map((row) => row.id)
      .filter(isTuiAgent)
      .filter((id) => isStructuredChatCapableAgent(id))
    if (structuredInstalled.length > 0) {
      void prewarmVisibleAgentCatalogs(structuredInstalled)
    }

    setSelectedIds((prev) => {
      const kept = prev.filter((id) => selectableSet.has(id))
      const next = [...kept]
      for (const id of newlyInstalled) {
        if (!next.includes(id)) {
          next.push(id)
        }
      }
      return next
    })
  }, [open, effectiveDetectedIds, installedRows])

  const handleDismiss = useCallback((): void => {
    const isFirstTime = !onboardingDone
    setOnboardingDetectModalOpen(false)
    if (isFirstTime) {
      toast.info('已跳过首启检测，随时可点击侧栏「检测本机代理」或「+ 添加代理」添加')
    }
  }, [onboardingDone, setOnboardingDetectModalOpen])

  useEffect(() => {
    if (!open) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        handleDismiss()
        return
      }
      if (event.key !== 'Tab' || !modalRef.current) {
        return
      }
      const focusables = Array.from(
        modalRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      )
      if (focusables.length === 0) {
        event.preventDefault()
        modalRef.current.focus()
        return
      }
      const first = focusables[0]
      const last = focusables.at(-1) ?? first
      const active = document.activeElement
      if (event.shiftKey) {
        if (active === first || !modalRef.current.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last || !modalRef.current.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, handleDismiss])

  if (!open) {
    return null
  }

  const initialScanning = detectedIds === null
  const scanning = isLoading || isRefreshing || detectedIds === null
  const isZeroCli = !scanning && !detectionFailed && installedRows.length === 0
  const selectableInstalledRows = installedRows.filter((row) => !row.alreadyVisible)
  const selectedSet = new Set(selectedIds)

  const handleToggleRow = (id: string): void => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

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
      if (count === 0) {
        toast.info('重新检测完成：本机暂未检测到已安装的 AI 命令行工具，建议改用 API 令牌')
      } else {
        toast.success(`重新检测完成：共发现 ${count} 个本机已安装代理`)
      }
    })
  }

  const handleGoApiTokens = (): void => {
    completeOnboardingDetect()
    useCocoCodexShellStore.getState().openAddAgentModal('api')
  }

  const handleConfirmAdd = async (): Promise<void> => {
    const orderedPicked = selectableInstalledRows
      .filter((row) => selectedSet.has(row.id))
      .map((row) => row.id)
    if (orderedPicked.length === 0 || submitting) {
      return
    }
    setSubmitting(true)
    try {
      const result = await restoreBuiltinAgentsToSidebar(orderedPicked)
      if (result.ok) {
        const visibleSet = new Set(result.visibleIds)
        const addedStructured = orderedPicked
          .filter(isTuiAgent)
          .filter((id) => visibleSet.has(id) && isStructuredChatCapableAgent(id))
        if (addedStructured.length > 0) {
          void prewarmVisibleAgentCatalogs(addedStructured)
        }
        toast.success(`已添加 ${result.visibleIds.length} 个本机代理到侧边栏`)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="coco-v2-modal-backdrop coco-onboard-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="coco-onboard-detect-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          handleDismiss()
        }
      }}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="coco-onboard-modal"
        data-coco-onboarding-modal="detect"
      >
        <div className="coco-onboard-head">
          <div className="coco-onboard-head-text">
            <h2 id="coco-onboard-detect-title" className="coco-onboard-title">
              检测本机 AI 代理
            </h2>
            <p className="coco-onboard-sub">
              {onboardingDone
                ? '扫描本机已安装的官方 AI 工具，勾选即可添加到侧边栏，不强塞未安装项。'
                : '首次打开自动扫描本机已安装工具，侧栏只保留你选中的代理，不强塞未安装项。'}
            </p>
          </div>
          <button
            type="button"
            className="coco-v2-icon-btn"
            title="关闭 (Esc)"
            aria-label="关闭检测弹窗"
            onClick={handleDismiss}
          >
            <X size={15} />
          </button>
        </div>

        <CocoOnboardingDetectBody
          totalSupported={supportedIds.length}
          initialScanning={initialScanning}
          scanning={scanning}
          detectionFailed={detectionFailed}
          isZeroCli={isZeroCli}
          installedRows={installedRows}
          uninstalledRows={uninstalledRows}
          selectedSet={selectedSet}
          showMore={showMore}
          onToggleRow={handleToggleRow}
          onToggleShowMore={() => setShowMore((prev) => !prev)}
          onRescan={handleRescan}
        />

        <div className="coco-onboard-foot">
          <button type="button" className="coco-onboard-link-btn" onClick={handleGoApiTokens}>
            + 改用 API 令牌
          </button>
          <div className="coco-onboard-foot-right">
            <button type="button" className="coco-v2-btn-secondary" onClick={handleDismiss}>
              稍后设置
            </button>
            {scanning ? (
              <button type="button" className="coco-v2-btn-primary" disabled>
                扫描中…
              </button>
            ) : detectionFailed && installedRows.length === 0 ? (
              <button type="button" className="coco-v2-btn-primary" onClick={handleRescan}>
                重新检测
              </button>
            ) : isZeroCli || selectableInstalledRows.length === 0 ? (
              <button
                type="button"
                className="coco-v2-btn-primary"
                onClick={isZeroCli ? handleGoApiTokens : () => setOnboardingDetectModalOpen(false)}
              >
                {isZeroCli ? '配置 API 令牌' : '完成'}
              </button>
            ) : (
              <button
                type="button"
                className="coco-v2-btn-primary"
                disabled={selectedIds.length === 0 || submitting}
                onClick={() => void handleConfirmAdd()}
              >
                {submitting ? '添加中…' : `添加所选代理（${selectedIds.length}）`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
