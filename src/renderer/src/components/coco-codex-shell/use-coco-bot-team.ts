import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { runWithFinally } from './coco-async-finally'
import {
  createPipelineFromTemplate,
  type PipelineTemplateId
} from '../../../../shared/pipelines/pipeline-templates'
import type {
  BotPipelineDefinition,
  PipelineCatalogSnapshot,
  PipelinePreflightReport,
  PipelineRunRecord
} from '../../../../shared/pipelines/pipeline-types'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { buildPipelinePreflightSignature, toPipelineCustomAgentHints } from './coco-bot-team-helper'

const PIPELINE_SAVE_DEBOUNCE_MS = 260

export function useCocoBotTeam() {
  const pipelines = useCocoCodexShellStore((s) => s.botPipelines)
  const setPipelines = useCocoCodexShellStore((s) => s.setBotPipelines)
  const activePipelineId = useCocoCodexShellStore((s) => s.activePipelineId)
  const setActivePipelineId = useCocoCodexShellStore((s) => s.setActivePipelineId)
  const newModalOpen = useCocoCodexShellStore((s) => s.newBotTeamModalOpen)
  const setNewModalOpen = useCocoCodexShellStore((s) => s.setNewBotTeamModalOpen)
  const customAgents = useCocoCodexShellStore((s) => s.customAgents)
  const repos = useAppStore((s) => s.repos)

  const [catalog, setCatalog] = useState<PipelineCatalogSnapshot>({
    models: [],
    cliCount: 0,
    apiTokenModelCount: 0
  })
  const [preflight, setPreflight] = useState<PipelinePreflightReport | null>(null)
  const [runs, setRuns] = useState<PipelineRunRecord[]>([])
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [pipelinesLoadState, setPipelinesLoadState] = useState<'loading' | 'ready' | 'error'>(
    pipelines.length > 0 ? 'ready' : 'loading'
  )

  const customAgentHints = useMemo(() => toPipelineCustomAgentHints(customAgents), [customAgents])
  const defaultProjectDir = repos[0]?.path ?? ''
  const activePipeline = useMemo(
    () => pipelines.find((item) => item.id === activePipelineId) ?? pipelines[0] ?? null,
    [pipelines, activePipelineId]
  )
  const pipelineRuns = useMemo(
    () => (activePipeline ? runs.filter((item) => item.pipelineId === activePipeline.id) : []),
    [activePipeline, runs]
  )
  const activeRun = useMemo(() => {
    if (selectedRunId) {
      const hit = pipelineRuns.find((item) => item.id === selectedRunId)
      if (hit) {
        return hit
      }
    }
    return pipelineRuns[0] ?? null
  }, [pipelineRuns, selectedRunId])

  const refreshPipelines = useCallback(async () => {
    const api = window.api?.pipelines
    if (!api) {
      setPipelinesLoadState('ready')
      return
    }
    setPipelinesLoadState((prev) => (prev === 'ready' ? 'ready' : 'loading'))
    try {
      const loaded = await api.list()
      setPipelines(loaded)
      const currentId = useCocoCodexShellStore.getState().activePipelineId
      if (loaded.length > 0 && (!currentId || !loaded.some((item) => item.id === currentId))) {
        setActivePipelineId(loaded[0].id)
      }
      setPipelinesLoadState('ready')
    } catch {
      setPipelinesLoadState('error')
    }
  }, [setActivePipelineId, setPipelines])

  useEffect(() => {
    void refreshPipelines()
  }, [refreshPipelines])

  const refreshCatalog = useCallback(async () => {
    const api = window.api?.pipelines
    if (!api) {
      return
    }
    try {
      setCatalog(await api.catalog(customAgentHints))
    } catch {
      // Ignore transient catalog read errors
    }
  }, [customAgentHints])

  useEffect(() => {
    void refreshCatalog()
  }, [refreshCatalog])

  useEffect(() => {
    const api = window.api?.pipelines
    if (!api) {
      return
    }
    void api
      .listRuns(activePipeline?.id)
      .then((loaded) => setRuns(loaded))
      .catch(() => {})
    return api.onEvent((event) => {
      if (event.type !== 'run-updated') {
        return
      }
      setRuns((prev) =>
        prev.some((i) => i.id === event.run.id)
          ? prev.map((i) => (i.id === event.run.id ? event.run : i))
          : [event.run, ...prev]
      )
      setSelectedRunId(event.run.id)
    })
  }, [activePipeline?.id])

  const activePipelineRef = useRef<BotPipelineDefinition | null>(activePipeline)
  useLayoutEffect(() => {
    activePipelineRef.current = activePipeline
  }, [activePipeline])
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingSaveRef = useRef<BotPipelineDefinition | null>(null)
  const saveSeqRef = useRef(0)

  const preflightSignature = useMemo(
    () => buildPipelinePreflightSignature(activePipeline),
    [activePipeline]
  )

  useEffect(() => {
    const api = window.api?.pipelines
    const current = activePipelineRef.current
    if (!api || !current || !preflightSignature) {
      setPreflight(null)
      return
    }
    let cancelled = false
    void api
      .preflight({ definition: current, customAgents: customAgentHints })
      .then((report) => {
        if (!cancelled) {
          setPreflight(report)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [preflightSignature, catalog, customAgentHints])

  const commitPipelineSave = useCallback(
    async (target: BotPipelineDefinition) => {
      const api = window.api?.pipelines
      if (!api) {
        return
      }
      const seq = ++saveSeqRef.current
      try {
        const saved = await api.save(target)
        if (seq === saveSeqRef.current) {
          setPipelines(saved)
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : '保存流水线失败')
      }
    },
    [setPipelines]
  )

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
    const pending = pendingSaveRef.current
    pendingSaveRef.current = null
    if (pending) {
      await commitPipelineSave(pending)
    }
  }, [commitPipelineSave])

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current)
        saveTimerRef.current = null
      }
      const pending = pendingSaveRef.current
      pendingSaveRef.current = null
      if (pending && window.api?.pipelines) {
        void window.api.pipelines.save(pending).catch(() => {})
      }
    }
  }, [])

  const persistPipeline = useCallback(
    async (updated: BotPipelineDefinition, options?: { immediate?: boolean }) => {
      setPipelines(pipelines.map((item) => (item.id === updated.id ? updated : item)))
      if (!window.api?.pipelines) {
        return
      }
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current)
        saveTimerRef.current = null
      }
      if (options?.immediate) {
        pendingSaveRef.current = null
        await commitPipelineSave(updated)
        return
      }
      pendingSaveRef.current = updated
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null
        const target = pendingSaveRef.current
        pendingSaveRef.current = null
        if (target) {
          void commitPipelineSave(target)
        }
      }, PIPELINE_SAVE_DEBOUNCE_MS)
    },
    [commitPipelineSave, pipelines, setPipelines]
  )

  const createPipeline = useCallback(
    async (input: { name: string; templateId: PipelineTemplateId; projectDir: string }) => {
      const created = createPipelineFromTemplate({
        id: `bt-${Date.now().toString(36)}`,
        name: input.name,
        templateId: input.templateId,
        projectDir: input.projectDir || defaultProjectDir,
        models: catalog.models,
        recommendedGateCommand: preflight?.recommendedGateCommand
      })
      const api = window.api?.pipelines
      if (api) {
        try {
          setPipelines(await api.save(created))
          setActivePipelineId(created.id)
          toast.success(`已创建 Bot 团队「${created.name}」`)
          return
        } catch (error) {
          toast.error(error instanceof Error ? error.message : '创建 Bot 团队失败')
          return
        }
      }
      setPipelines([created, ...pipelines])
      setActivePipelineId(created.id)
    },
    [
      catalog.models,
      defaultProjectDir,
      pipelines,
      preflight?.recommendedGateCommand,
      setActivePipelineId,
      setPipelines
    ]
  )

  const runAction = useCallback(async (action: () => Promise<void>, fallbackErr: string) => {
    setBusy(true)
    await runWithFinally(
      async () => {
        try {
          await action()
        } catch (error) {
          toast.error(error instanceof Error ? error.message : fallbackErr)
        }
      },
      () => setBusy(false)
    )
  }, [])

  return {
    pipelines,
    pipelinesLoadState,
    refreshPipelines,
    activePipeline,
    activeRun,
    pipelineRuns,
    catalog,
    preflight,
    busy,
    defaultProjectDir,
    customAgentHints,
    newModalOpen,
    setNewModalOpen,
    setSelectedRunId,
    setPipelines,
    setActivePipelineId,
    refreshCatalog,
    persistPipeline,
    flushPendingSave,
    createPipeline,
    runAction
  }
}
