import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { toast } from 'sonner'
import { isTuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import { useDetectedAgents } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { prewarmVisibleAgentCatalogs } from '@/components/team-preset/team-agent-model-catalog-store'
import { useAppStore } from '@/store/index'
import { isStructuredChatCapableAgent } from './coco-agent-capability-routing'
import { GEMINI_DESKTOP_AGENT_ID, listSupportedBuiltinCatalogAgents } from './coco-agent-catalog'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { restoreBuiltinAgentsToSidebar } from './CocoEmptyAgentStage'
import { notifyAddedBuiltinAgents } from './coco-gemini-desktop-remediation'
import { CocoOnboardingDetectBody } from './CocoOnboardingDetectBody'
import {
  CLI_DETECT_TIMEOUT_MS,
  buildOnboardingCatalogRows,
  hasGeminiDesktopDetector,
  probeGeminiDesktopInstalled,
  racePromiseWithTimeout,
  type GeminiDesktopProbeStatus
} from './coco-onboarding-detect-probe'
import { FOCUSABLE_SELECTOR, useCocoModalFocusTrap } from './use-coco-modal-focus-trap'

export { buildOnboardingCatalogRows }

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

  const [geminiDesktopStatus, setGeminiDesktopStatus] = useState<GeminiDesktopProbeStatus>(() =>
    hasGeminiDesktopDetector() ? 'idle' : 'not-installed'
  )
  const [cliTimedOut, setCliTimedOut] = useState(false)
  const [rescanningCli, setRescanningCli] = useState(false)
  const rescanRunIdRef = useRef(0)
  const geminiDesktopInstalled = geminiDesktopStatus === 'installed'

  useEffect(() => {
    if (!open) {
      return
    }
    if (!hasGeminiDesktopDetector()) {
      setGeminiDesktopStatus('not-installed')
      return
    }
    let cancelled = false
    setGeminiDesktopStatus('pending')
    void probeGeminiDesktopInstalled().then((status) => {
      if (!cancelled) {
        setGeminiDesktopStatus(status)
      }
    })
    return () => {
      cancelled = true
    }
  }, [open])

  const cliRawPending = isLoading || isRefreshing || detectedIds === null
  useEffect(() => {
    if (!open || !cliRawPending || detectionFailed) {
      setCliTimedOut(false)
      return
    }
    const timer = window.setTimeout(() => {
      setCliTimedOut(true)
    }, CLI_DETECT_TIMEOUT_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [open, cliRawPending, detectionFailed])

  const effectiveDetectedIds = useMemo<readonly string[] | null>(() => {
    if (detectedIds === null) {
      return geminiDesktopInstalled ? [GEMINI_DESKTOP_AGENT_ID] : null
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
  const userUncheckedRef = useRef<Set<string>>(new Set())
  const wasOpenRef = useRef(false)
  const modalRef = useRef<HTMLDivElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      seenInstalledRef.current = new Set()
      userUncheckedRef.current = new Set()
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
      .filter(
        (row) =>
          !row.alreadyVisible &&
          !seenInstalledRef.current.has(row.id) &&
          !userUncheckedRef.current.has(row.id)
      )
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

  useCocoModalFocusTrap(open, modalRef, handleDismiss)

  if (!open) {
    return null
  }

  const cliFailed = detectionFailed || cliTimedOut
  const cliPending = !cliFailed && (cliRawPending || rescanningCli)
  const geminiPending =
    hasGeminiDesktopDetector() &&
    (geminiDesktopStatus === 'idle' || geminiDesktopStatus === 'pending')
  const geminiFailed = geminiDesktopStatus === 'failed'
  const cliSettled = !cliPending
  const geminiSettled = !geminiPending
  const anyPending = cliPending || geminiPending
  const initialScanning = installedRows.length === 0 && anyPending
  const scanning = anyPending
  const partialDetectWarning: string | null =
    cliFailed && geminiDesktopInstalled
      ? detectionFailed
        ? '命令行工具检测失败，以下仅展示已检测到的 Gemini 桌面端（可稍后重试命令行检测）'
        : '命令行工具检测超时，以下仅展示已检测到的 Gemini 桌面端（可稍后重试命令行检测）'
      : cliSettled && !cliFailed && geminiFailed
        ? 'Gemini 桌面端安装状态检测超时或失败，不影响下方命令行代理勾选'
        : cliPending && geminiDesktopInstalled
          ? '已检测到 Gemini 桌面端，可直接勾选添加；命令行代理仍在后台检测中…'
          : geminiPending && installedRows.length > 0
            ? '已检测到命令行代理，可直接勾选添加；Gemini 桌面端仍在后台检测中…'
            : null
  const effectiveDetectionFailed = cliFailed && !geminiDesktopInstalled && geminiSettled
  const isZeroCli =
    cliSettled && geminiSettled && !effectiveDetectionFailed && installedRows.length === 0
  const selectableInstalledRows = installedRows.filter((row) => !row.alreadyVisible)
  const selectedSet = new Set(selectedIds)

  const handleToggleRow = (id: string): void => {
    const currentlySelected = selectedIds.includes(id)
    if (currentlySelected) {
      userUncheckedRef.current.add(id)
      setSelectedIds((prev) => prev.filter((item) => item !== id))
      return
    }
    userUncheckedRef.current.delete(id)
    setSelectedIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
  }

  const handleRescan = (): void => {
    if (cliPending && geminiPending) {
      return
    }
    const runId = ++rescanRunIdRef.current
    setCliTimedOut(false)
    setRescanningCli(true)
    const hasDetector = hasGeminiDesktopDetector()
    setGeminiDesktopStatus(hasDetector ? 'pending' : 'not-installed')

    const emptyIds: readonly string[] = []
    const cliPromise = racePromiseWithTimeout(refresh(), CLI_DETECT_TIMEOUT_MS).then(
      (outcome): { ids: readonly string[]; failed: boolean } => {
        if (rescanRunIdRef.current !== runId) {
          return { ids: emptyIds, failed: false }
        }
        setRescanningCli(false)
        if (outcome.timedOut || 'failed' in outcome) {
          setCliTimedOut(true)
          return { ids: emptyIds, failed: true }
        }
        const invOutcome = useAppStore.getState().readLocalAgentInventory?.(undefined, true)
        return { ids: outcome.value, failed: invOutcome?.state === 'failed' }
      }
    )

    const geminiPromise = hasDetector
      ? probeGeminiDesktopInstalled().then((desktopStatus) => {
          if (rescanRunIdRef.current === runId) {
            setGeminiDesktopStatus(desktopStatus)
          }
          return desktopStatus
        })
      : Promise.resolve<'not-installed'>('not-installed')

    void Promise.all([cliPromise, geminiPromise]).then(([cliRes, desktopStatus]) => {
      if (rescanRunIdRef.current !== runId) {
        return
      }
      const desktopInstalled = desktopStatus === 'installed'
      if (cliRes.failed && !desktopInstalled) {
        toast.error('重新检测本机代理失败或超时，请检查系统环境后重试')
        return
      }
      const mergedIds =
        desktopInstalled && !cliRes.ids.includes(GEMINI_DESKTOP_AGENT_ID)
          ? [...cliRes.ids, GEMINI_DESKTOP_AGENT_ID]
          : cliRes.ids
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
      const isSingleGeminiDesktop =
        orderedPicked.length === 1 && orderedPicked[0] === GEMINI_DESKTOP_AGENT_ID
      const result = await restoreBuiltinAgentsToSidebar(
        orderedPicked,
        isSingleGeminiDesktop ? { activateFirst: true } : undefined
      )
      if (result.ok) {
        const visibleSet = new Set(result.visibleIds)
        const addedStructured = orderedPicked
          .filter(isTuiAgent)
          .filter((id) => visibleSet.has(id) && isStructuredChatCapableAgent(id))
        if (addedStructured.length > 0) {
          void prewarmVisibleAgentCatalogs(addedStructured)
        }
        notifyAddedBuiltinAgents({
          addedIds: result.visibleIds,
          message: `已添加 ${result.visibleIds.length} 个本机代理到侧边栏`,
          onActivateGeminiDesktop: () => {
            useCocoCodexShellStore.getState().setActiveAgentId(GEMINI_DESKTOP_AGENT_ID)
          }
        })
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
          detectionFailed={effectiveDetectionFailed}
          partialDetectWarning={partialDetectWarning}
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
            {initialScanning ? (
              <button type="button" className="coco-v2-btn-primary" disabled>
                扫描中…
              </button>
            ) : effectiveDetectionFailed && installedRows.length === 0 ? (
              <button type="button" className="coco-v2-btn-primary" onClick={handleRescan}>
                重新检测
              </button>
            ) : isZeroCli || (selectableInstalledRows.length === 0 && !anyPending) ? (
              <button
                type="button"
                className="coco-v2-btn-primary"
                onClick={isZeroCli ? handleGoApiTokens : () => setOnboardingDetectModalOpen(false)}
              >
                {isZeroCli ? '配置 API 令牌' : '完成'}
              </button>
            ) : selectableInstalledRows.length === 0 ? (
              <button type="button" className="coco-v2-btn-primary" disabled>
                扫描中…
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
