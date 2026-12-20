import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { CustomApiTokenSummary } from '../../../../shared/api-tokens/custom-api-tokens'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import {
  API_MODEL_CATALOG_MAX_AGE_MS,
  refreshCustomApiTokenModels,
  refreshCustomApiTokenModelsSilently
} from './coco-api-direct-dispatch'
import { runApiTokenModelRefresh } from './coco-composer-option-sync'
import type { ComposerDropdownKind } from './CocoComposerMenus'

export function useCocoComposerModelRefresh(params: {
  openMenu: ComposerDropdownKind
  isApiAgent: boolean
  apiToken: CustomApiTokenSummary | null
  isStructuredAgent: boolean
  currentTuiAgent: TuiAgent | null
  loadingCatalogModels: boolean
  refreshCatalogAgents: (
    agents: TuiAgent[],
    options?: { forceRelist?: boolean }
  ) => Promise<{ ok: boolean }>
}) {
  const {
    openMenu,
    isApiAgent,
    apiToken,
    isStructuredAgent,
    currentTuiAgent,
    loadingCatalogModels,
    refreshCatalogAgents
  } = params
  const [refreshingApiModels, setRefreshingApiModels] = useState(false)
  const prevOpenMenuRef = useRef<ComposerDropdownKind>(null)

  useEffect(() => {
    const opened = openMenu === 'model' && prevOpenMenuRef.current !== 'model'
    prevOpenMenuRef.current = openMenu
    if (!opened) {
      return
    }
    if (isApiAgent) {
      if (
        apiToken &&
        apiToken.enabled &&
        !refreshingApiModels &&
        (apiToken.models.length === 0 ||
          Date.now() - apiToken.updatedAt >= API_MODEL_CATALOG_MAX_AGE_MS)
      ) {
        void refreshCustomApiTokenModelsSilently(apiToken)
      }
      return
    }
    if (isStructuredAgent && currentTuiAgent && !loadingCatalogModels) {
      // Why: display cached models immediately while asking main-process store to silently
      // refresh only when stale (>=24h), account-expired, or empty.
      void refreshCatalogAgents([currentTuiAgent], { forceRelist: false })
    }
  }, [
    apiToken,
    currentTuiAgent,
    isApiAgent,
    isStructuredAgent,
    loadingCatalogModels,
    openMenu,
    refreshCatalogAgents,
    refreshingApiModels
  ])

  const refreshModels = useCallback((): void => {
    if (isApiAgent) {
      runApiTokenModelRefresh({
        apiToken,
        refreshing: refreshingApiModels,
        setRefreshing: setRefreshingApiModels,
        refresh: () => (apiToken ? refreshCustomApiTokenModels(apiToken) : Promise.resolve())
      })
      return
    }
    if (!currentTuiAgent || !isStructuredAgent) {
      return
    }
    void refreshCatalogAgents([currentTuiAgent]).then((res) => {
      if (!res.ok) {
        toast.error('刷新模型目录失败，已保留当前列表')
      }
    })
  }, [
    apiToken,
    currentTuiAgent,
    isApiAgent,
    isStructuredAgent,
    refreshCatalogAgents,
    refreshingApiModels
  ])

  return { refreshingApiModels, refreshModels }
}
