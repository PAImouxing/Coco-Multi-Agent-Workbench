import React, { useState } from 'react'
import { FolderOpen, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import {
  autoBindPipelineModels,
  createStepsFromTemplate
} from '../../../../shared/pipelines/pipeline-templates'
import { PIPELINE_MAX_STEPS } from '../../../../shared/pipelines/pipeline-types'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { createAppendedPipelineStep, describeIsolationKind } from './coco-bot-team-helper'
import { CocoBotTeamDeliveryPanel } from './CocoBotTeamDeliveryPanel'
import {
  CocoBotTeamDeleteDialog,
  CocoBotTeamRunsList,
  CocoBotTeamTemplateEmptyState,
  CocoBotTeamTemplateGrid,
  CocoBotTeamTopbar,
  CocoBotTeamZeroModelState
} from './CocoBotTeamStates'
import { CocoBotTeamStepCard } from './CocoBotTeamStepCard'
import { CocoNewBotTeamModal } from './CocoNewBotTeamModal'
import { useCocoBotTeam } from './use-coco-bot-team'

export function CocoBotTeamView(): React.JSX.Element {
  const bt = useCocoBotTeam()
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const setActiveSettingsTab = useCocoCodexShellStore((s) => s.setActiveSettingsTab)
  const [activeTab, setActiveTab] = useState<'builder' | 'runs'>('builder')
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)

  const totalUsableModels = bt.catalog.cliCount + bt.catalog.apiTokenModelCount
  const isRunning = bt.activeRun?.status === 'running'
  const activePipeline = bt.activePipeline
  const activeRun = bt.activeRun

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

      <div className="coco-v2-page-scroll">
        <div className="coco-v2-bt-shell">
          {totalUsableModels === 0 ? (
            <CocoBotTeamZeroModelState
              onOpenApiTokens={() => {
                setActiveSettingsTab('agents')
                setActiveSection('settings')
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
              <div className="coco-v2-bt-preflight">
                <div className="coco-v2-bt-preflight-item">
                  <span
                    className="coco-v2-bt-badge"
                    data-tone={bt.preflight?.ready ? 'ok' : 'warn'}
                  >
                    {bt.preflight
                      ? `就绪 ${bt.preflight.readyAgentSteps}/${bt.preflight.totalAgentSteps}`
                      : '检测中'}
                  </span>
                  <span>
                    本机 CLI {bt.catalog.cliCount} · 自定义 API 令牌 {bt.catalog.apiTokenModelCount}
                  </span>
                </div>
                <div className="coco-v2-bt-preflight-item">
                  <span
                    className="coco-v2-bt-badge"
                    data-tone={
                      bt.preflight?.isolationKind === 'git-worktree'
                        ? 'write'
                        : bt.preflight?.isolationKind === 'snapshot-sandbox'
                          ? 'warn'
                          : 'ok'
                    }
                  >
                    {describeIsolationKind(bt.preflight?.isolationKind ?? 'git-worktree')}
                  </span>
                  <button
                    type="button"
                    className="coco-v2-bt-dir-btn"
                    title="点击切换目标工作目录"
                    onClick={() => {
                      void window.api?.pipelines?.pickProjectDir().then((dir) => {
                        if (dir) {
                          void bt.persistPipeline(
                            { ...activePipeline, projectDir: dir },
                            { immediate: true }
                          )
                        }
                      })
                    }}
                  >
                    <FolderOpen size={12} />
                    <span>{activePipeline.projectDir || '点击选择目标目录…'}</span>
                  </button>
                </div>
                <div className="coco-v2-bt-preflight-right">
                  <span className="coco-v2-bt-badge" data-tone="neutral">
                    手动触发 · 防封合规
                  </span>
                  <button
                    type="button"
                    className="coco-v2-icon-btn"
                    disabled={isRunning || bt.busy}
                    title={isRunning ? '运行中无法删除，请先停止流水线' : '删除此流水线'}
                    aria-label="删除此流水线"
                    onClick={() => setDeleteDialogOpen(true)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {bt.preflight && bt.preflight.issues.length > 0 ? (
                <div className="coco-v2-bt-issues">
                  {bt.preflight.issues.map((issue, idx) => (
                    <div
                      key={`${issue.code}-${idx}`}
                      className="coco-v2-bt-issue-row"
                      data-level={issue.level}
                    >
                      {issue.message}
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="coco-v2-bt-goal-box">
                <div className="coco-v2-bt-goal-label">
                  <span>本次机械流水线任务目标（第 1 步唯一初始输入，无聊天室历史杂音）</span>
                  <span className="coco-v2-bt-goal-hint">
                    上限 {PIPELINE_MAX_STEPS} 步 · 修复回路 ≤2 次 · API 工具 ≤12 轮
                  </span>
                </div>
                <textarea
                  className="coco-v2-bt-goal-input"
                  rows={2}
                  disabled={isRunning}
                  placeholder="描述清晰的任务目标、边界条件与验收要求…"
                  value={activePipeline.goal}
                  onChange={(event) =>
                    void bt.persistPipeline({ ...activePipeline, goal: event.target.value })
                  }
                />
              </div>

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

              <div className="coco-v2-bt-add-row">
                <div className="coco-v2-bt-add-group">
                  {(
                    [
                      ['read', '+ AI 只读分析步'],
                      ['write', '+ AI 隔离写码步'],
                      ['shell', '+ Shell 质检门禁'],
                      ['approval', '+ 人工审批门']
                    ] as const
                  ).map(([preset, label]) => (
                    <button
                      key={preset}
                      type="button"
                      className="coco-v2-btn-secondary"
                      disabled={isRunning || activePipeline.steps.length >= PIPELINE_MAX_STEPS}
                      onClick={() =>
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
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="coco-v2-bt-link-btn"
                  disabled={isRunning}
                  onClick={() => {
                    const rebound = autoBindPipelineModels(activePipeline.steps, bt.catalog.models)
                    void bt.persistPipeline(
                      { ...activePipeline, steps: rebound },
                      { immediate: true }
                    )
                    toast.success('已按当前电脑就绪模型重新装配各步骤槽位')
                  }}
                >
                  按当前环境自动重配模型槽位
                </button>
              </div>

              {activeRun ? (
                <CocoBotTeamDeliveryPanel
                  run={activeRun}
                  busy={bt.busy}
                  onApproveApply={() =>
                    void bt.runAction(async () => {
                      await window.api?.pipelines?.approveDiff(activeRun.id)
                      toast.success('已审核通过并将隔离变更应用回目标目录')
                    }, '应用变更失败')
                  }
                  onKeepBranch={() =>
                    void bt.runAction(async () => {
                      await window.api?.pipelines?.keepBranch(activeRun.id)
                      toast.success('已保留隔离分支并清理工作树目录')
                    }, '保留分支失败')
                  }
                  onDiscard={() =>
                    void bt.runAction(async () => {
                      await window.api?.pipelines?.discardDiff(activeRun.id)
                      toast.success('已丢弃隔离改动并清理临时目录')
                    }, '清理失败')
                  }
                  onRejectRerun={(feedback) =>
                    void bt.runAction(async () => {
                      await window.api?.pipelines?.rejectAndRerun({
                        runId: activeRun.id,
                        definition: activePipeline,
                        feedback,
                        customAgents: bt.customAgentHints
                      })
                      toast.success('已带修改意见回退至隔离写码步骤重跑')
                    }, '打回重跑失败')
                  }
                />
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
