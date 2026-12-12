import { useCallback } from 'react'
import { toast } from 'sonner'
import { buildCrossModelRepairDraft } from '../../../../shared/pipelines/cross-model-review-rules'
import type {
  CrossModelReviewGuardMode,
  CrossModelReviewRecord
} from '../../../../shared/pipelines/cross-model-review-types'
import { formatGuardModeToast } from './coco-cross-review-helpers'
import { useCocoCodexShellStore } from './coco-codex-shell-store'

export function useReviewActions(
  activeRecord: CrossModelReviewRecord | null,
  scope: string,
  isHere: () => boolean
) {
  const setGuardMode = useCocoCodexShellStore((s) => s.setCrossReviewGuardMode)
  const setPendingComposerDraft = useCocoCodexShellStore((s) => s.setPendingComposerDraft)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const setActiveSettingsTab = useCocoCodexShellStore((s) => s.setActiveSettingsTab)
  const applyDraftToComposer = useCallback(() => {
    if (activeRecord && isHere()) {
      setPendingComposerDraft(buildCrossModelRepairDraft(activeRecord), scope)
      toast.success('已追加到草稿，请核对后发送')
    }
  }, [activeRecord, isHere, scope, setPendingComposerDraft])

  const copyReport = useCallback(async () => {
    if (activeRecord) {
      try {
        await navigator.clipboard.writeText(buildCrossModelRepairDraft(activeRecord))
      } catch {
        toast.error('复制失败，请手动复制评审内容')
        return
      }
      toast.success('已复制结构化跨模型评审报告')
    }
  }, [activeRecord])

  const openModelSettings = useCallback(() => {
    setActiveSection('settings')
    setActiveSettingsTab('agents')
  }, [setActiveSection, setActiveSettingsTab])

  const updateGuardMode = useCallback(
    (mode: CrossModelReviewGuardMode) => {
      setGuardMode(mode)
      toast.success(formatGuardModeToast(mode))
    },
    [setGuardMode]
  )

  return { applyDraftToComposer, copyReport, openModelSettings, updateGuardMode }
}
