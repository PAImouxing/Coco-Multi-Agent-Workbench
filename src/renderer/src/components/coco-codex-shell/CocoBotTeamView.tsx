import React, { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import {
  autoBindPipelineModels,
  createStepsFromTemplate
} from '../../../../shared/pipelines/pipeline-templates'
import type { TimelineNode } from '../../../../shared/timeline'
import { createAppendedPipelineStep } from './coco-bot-team-helper'
import { CocoBotTeamAddStepBar, CocoBotTeamPreflightBar } from './CocoBotTeamAddStepBar'
import { CocoBotTeamDeliveryPanel } from './CocoBotTeamDeliveryPanel'
import {
  CocoBotTeamDeleteDialog,
  CocoBotTeamGoalBox,
  CocoBotTeamRunsList,
  CocoBotTeamTemplateEmptyState,
  CocoBotTeamTemplateGrid,
  CocoBotTeamTopbar,
  CocoBotTeamZeroModelState
} from './CocoBotTeamStates'
import { CocoBotTeamStepCard } from './CocoBotTeamStepCard'
import { CocoNewBotTeamModal } from './CocoNewBotTeamModal'
import {
  CocoPipelineTimelineInspector,
  type PipelineInspectorTabKey
} from './CocoPipelineTimelineInspector'
import { focusTimelineAnchorInContainer } from './coco-timeline-svg-helper'
import { useCocoBotTeam } from './use-coco-bot-team'

export function CocoBotTeamView(): React.JSX.Element {
  const bt = useCocoBotTeam()
  const openSettingsPage = useAppStore((s) => s.openSettingsPage)
  const openSettingsTarget = useAppStore((s) => s.openSettingsTarget)
  const [activeTab, setActiveTab] = useState<'builder' | 'runs'>('builder')
  const [inspectorTab, setInspectorTab] = useState<PipelineInspectorTabKey>('timeline')
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const scrollHostRef = useRef<HTMLDivElement | null>(null)
  const pendingAnchorRef = useRef<{ target: string; fallback: string } | null>(null)

  const totalUsableModels = bt.catalog.cliCount + bt.catalog.apiTokenModelCount
  const isRunning = bt.activeRun?.status === 'running'
  const activePipeline = bt.activePipeline
  const activeRun = bt.activeRun
  const showInspector = totalUsableModels > 0 && Boolean(activePipeline)

  const runDeliveryAction = (
    task: () => Promise<unknown>,
    okMsg: string,
    failMsg: string
  ): void => {
    void bt.runAction(async () => {
      await task()
      toast.success(okMsg)
    }, failMsg)
  }

  useEffect(() => {
    if (activeTab !== 'builder' || !pendingAnchorRef.current) {
      return
    }
    const pending = pendingAnchorRef.current
    pendingAnchorRef.current = null
    if (
      !focusTimelineAnchorInContainer(scrollHostRef.current, pending.target) &&
      pending.fallback
    ) {
      focusTimelineAnchorInContainer(scrollHostRef.current, pending.fallback)
    }
  }, [activeTab])

  const handleJumpToAnchor = useCallback(
    (anchorId: string, node?: TimelineNode) => {
      const targetAnchor =
        node?.kind === 'approval' && node.jumpLabel === '直达 Diff 交付区'
          ? 'bt-delivery'
          : anchorId
      if (activeTab !== 'builder') {
        pendingAnchorRef.current = { target: targetAnchor, fallback: anchorId }
        setActiveTab('builder')
        return
      }
      if (!focusTimelineAnchorInContainer(scrollHostRef.current, targetAnchor) && anchorId) {
        focusTimelineAnchorInContainer(scrollHostRef.current, anchorId)
      }
    },
    [activeTab]
  )

  const handleStart = (): void => {
    if (!activePipeline || !window.api?.pipelines || bt.busy) {
      return
    }
    void bt.runAction(async () => {
      const api = window.api.pipelines!
      await bt.flushPendingSave()
      bt.setPipelines(await api.save(activePipeline))
      const started = await api.startRun({
        definition: activePipeline,
        customAgents: bt.customAgentHints
      })
      bt.setSelectedRunId(started.id)
      toast.success(
        started.isolation?.kind === 'git-worktree'
          ? '已自动创建隔离 Git Worktree，开始无状态顺序执行'
          : started.isolation?.kind === 'snapshot-sandbox'
            ? '非 Git 目录：已创建隔离快照沙箱，开始顺序执行'
            : '已启动只读机械流水线'
      )
    }, '启动流水线失败')
  }

  return (
    <div className="coco-v2-bt-root" data-coco-bot-team-view="true">
      <CocoBotTeamTopbar
        pipelines={bt.pipelines}
        onSelectPipeline={bt.setActivePipelineId}
        activePipeline={activePipeline}
        activeRun={activeRun}
        runCount={bt.pipelineRuns.length}
        totalUsableModels={totalUsableModels}
        activeTab={activeTab}
        busy={bt.busy}
        preflight={bt.preflight}
        onChangeTab={setActiveTab}
        onStart={handleStart}
        onStop={() => {
          if (activeRun && window.api?.pipelines) {
            void window.api.pipelines.stopRun(activeRun.id)
            toast.success('已发送强杀指令，正在清理子进程树')
          }
        }}
        onResume={() => {
          if (!activePipeline || !activeRun) {
            return
          }
          void bt.runAction(async () => {
            await window.api?.pipelines?.resumeRun({
              runId: activeRun.id,
              definition: activePipeline,
              customAgents: bt.customAgentHints
            })
            toast.success('已从失败步骤继续断点续跑')
          }, '断点续跑失败')
        }}
        onOpenNewModal={() => bt.setNewModalOpen(true)}
      />

      <div className="coco-tl-split-body">
        <div ref={scrollHostRef} className="coco-v2-page-scroll coco-tl-split-main">
          <div className="coco-v2-bt-shell">
            {bt.pipelinesLoadState === 'loading' && !activePipeline ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                正在读取已有 Bot 团队…
              </div>
            ) : bt.pipelinesLoadState === 'error' && !activePipeline ? (
              <div className="flex flex-col items-center gap-3 py-12 text-center text-sm text-muted-foreground">
                <span>加载历史 Bot 团队失败，本地配置未被删除。</span>
                <button
                  type="button"
                  className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
                  onClick={() => void bt.refreshPipelines()}
                >
                  重新加载
                </button>
              </div>
            ) : totalUsableModels === 0 ? (
              <CocoBotTeamZeroModelState
                onOpenApiTokens={() => {
                  openSettingsTarget({ pane: 'agents', repoId: null })
                  openSettingsPage()
                }}
                onOpenHealth={() => useAppStore.getState().openHealthPage()}
                onRefresh={() => void bt.refreshCatalog()}
              />
            ) : !activePipeline ? (
              <CocoBotTeamTemplateEmptyState
                catalog={bt.catalog}
                onSelectTemplate={(templateId, name) =>
                  void bt.createPipeline({ name, templateId, projectDir: bt.defaultProjectDir })
                }
              />
            ) : activeTab === 'runs' ? (
              <CocoBotTeamRunsList
                runs={bt.pipelineRuns}
                onInspectRun={(runId) => {
                  bt.setSelectedRunId(runId)
                  setActiveTab('builder')
                }}
              />
            ) : (
              <>
                <CocoBotTeamPreflightBar
                  preflight={bt.preflight}
                  catalog={bt.catalog}
                  projectDir={activePipeline.projectDir}
                  isRunning={isRunning}
                  busy={bt.busy}
                  onPickProjectDir={() => {
                    void window.api?.pipelines?.pickProjectDir().then((dir) => {
                      if (dir) {
                        void bt.persistPipeline(
                          { ...activePipeline, projectDir: dir },
                          { immediate: true }
                        )
                      }
                    })
                  }}
                  onRequestDelete={() => setDeleteDialogOpen(true)}
                />

                <CocoBotTeamGoalBox
                  goal={activePipeline.goal}
                  disabled={isRunning}
                  onChangeGoal={(goal) => void bt.persistPipeline({ ...activePipeline, goal })}
                />

                <div className="coco-v2-bt-steps-list">
                  {activePipeline.steps.map((step, idx) => (
                    <CocoBotTeamStepCard
                      key={step.id}
                      step={step}
                      index={idx}
                      execution={activeRun?.steps.find((item) => item.stepId === step.id) ?? null}
                      models={bt.catalog.models}
                      canDelete={activePipeline.steps.length > 1}
                      disabled={isRunning}
                      onChangeModel={(stepId, modelId) =>
                        void bt.persistPipeline(
                          {
                            ...activePipeline,
                            steps: activePipeline.steps.map((s) =>
                              s.id === stepId ? { ...s, modelId } : s
                            )
                          },
                          { immediate: true }
                        )
                      }
                      onChangeCommand={(stepId, command) =>
                        void bt.persistPipeline({
                          ...activePipeline,
                          steps: activePipeline.steps.map((s) =>
                            s.id === stepId ? { ...s, command } : s
                          )
                        })
                      }
                      onDelete={(stepId) =>
                        void bt.persistPipeline(
                          {
                            ...activePipeline,
                            steps: activePipeline.steps.filter((s) => s.id !== stepId)
                          },
                          { immediate: true }
                        )
                      }
                    />
                  ))}
                </div>

                <CocoBotTeamAddStepBar
                  stepCount={activePipeline.steps.length}
                  disabled={isRunning}
                  onAddStep={(preset) =>
                    void bt.persistPipeline(
                      {
                        ...activePipeline,
                        steps: [
                          ...activePipeline.steps,
                          createAppendedPipelineStep({
                            preset,
                            existingSteps: activePipeline.steps,
                            models: bt.catalog.models,
                            recommendedGateCommand: bt.preflight?.recommendedGateCommand
                          })
                        ]
                      },
                      { immediate: true }
                    )
                  }
                  onRebindModels={() => {
                    const rebound = autoBindPipelineModels(activePipeline.steps, bt.catalog.models)
                    void bt.persistPipeline(
                      { ...activePipeline, steps: rebound },
                      { immediate: true }
                    )
                    toast.success('已按当前电脑就绪模型重新装配各步骤槽位')
                  }}
                />

                {activeRun ? (
                  <div data-tl-anchor="bt-delivery">
                    <CocoBotTeamDeliveryPanel
                      run={activeRun}
                      busy={bt.busy}
                      onApproveApply={() =>
                        runDeliveryAction(
                          () => Promise.resolve(window.api?.pipelines?.approveDiff(activeRun.id)),
                          '已审核通过并将隔离变更应用回目标目录',
                          '应用变更失败'
                        )
                      }
                      onKeepBranch={() =>
                        runDeliveryAction(
                          () => Promise.resolve(window.api?.pipelines?.keepBranch(activeRun.id)),
                          '已保留隔离分支并清理工作树目录',
                          '保留分支失败'
                        )
                      }
                      onDiscard={() =>
                        runDeliveryAction(
                          () => Promise.resolve(window.api?.pipelines?.discardDiff(activeRun.id)),
                          '已丢弃隔离改动并清理临时目录',
                          '清理失败'
                        )
                      }
                      onRejectRerun={(feedback) =>
                        runDeliveryAction(
                          () =>
                            Promise.resolve(
                              window.api?.pipelines?.rejectAndRerun({
                                runId: activeRun.id,
                                definition: activePipeline,
                                feedback,
                                customAgents: bt.customAgentHints
                              })
                            ),
                          '已带修改意见回退至隔离写码步骤重跑',
                          '打回重跑失败'
                        )
                      }
                    />
                  </div>
                ) : null}

                <CocoBotTeamTemplateGrid
                  disabled={isRunning}
                  onApplyTemplate={(templateId, name) => {
                    const steps = createStepsFromTemplate(
                      templateId,
                      bt.catalog.models,
                      bt.preflight?.recommendedGateCommand
                    )
                    void bt.persistPipeline({ ...activePipeline, steps }, { immediate: true })
                    toast.success(`已套用模板「${name}」并自动装配可用模型`)
                  }}
                />
              </>
            )}
          </div>
        </div>

        {showInspector && activePipeline ? (
          <CocoPipelineTimelineInspector
            pipeline={activePipeline}
            run={activeRun}
            preflight={bt.preflight}
            models={bt.catalog.models}
            activeTab={inspectorTab}
            onSelectTab={setInspectorTab}
            onJumpToAnchor={handleJumpToAnchor}
          />
        ) : null}
      </div>

      <CocoNewBotTeamModal
        open={bt.newModalOpen}
        defaultProjectDir={bt.defaultProjectDir}
        onClose={() => bt.setNewModalOpen(false)}
        onCreate={(input) => void bt.createPipeline(input)}
      />

      {deleteDialogOpen && activePipeline ? (
        <CocoBotTeamDeleteDialog
          name={activePipeline.name}
          busy={bt.busy}
          onCancel={() => setDeleteDialogOpen(false)}
          onConfirm={() => {
            const target = activePipeline
            void bt.runAction(async () => {
              const api = window.api?.pipelines
              if (!api) {
                return
              }
              await bt.flushPendingSave()
              const next = await api.delete(target.id)
              bt.setPipelines(next)
              bt.setActivePipelineId(next[0]?.id ?? null)
              setDeleteDialogOpen(false)
              toast.success(`已删除「${target.name}」`)
            }, '删除流水线失败')
          }}
        />
      ) : null}
    </div>
  )
}
