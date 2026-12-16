import { dialog, ipcMain } from 'electron'
import { getCrossModelReviewService } from '../../pipelines/cross-model-review-service'
import { getBotPipelineService } from '../../pipelines/pipeline-service'
import { getTaskCenterStore } from '../../task-center/task-center-store'
import {
  clearStructuredAgentStandby,
  prewarmStructuredAgentStandby,
  type StandbyPrewarmHostContext,
  type StandbyPrewarmRequest
} from '../../runtime/agent-session/prewarm/structured-agent-standby-prewarm'
import type { CustomCliAgentHint } from '../../pipelines/pipeline-model-catalog'
import type { CrossModelReviewRequest } from '../../../shared/pipelines/cross-model-review-types'
import type { BotPipelineDefinition } from '../../../shared/pipelines/pipeline-types'
import type {
  TaskManualLinkRequest,
  TaskManualUnlinkRequest,
  TaskRecordEventInput
} from '../../../shared/task-center/task-center-types'

export function registerBotPipelineHandlers(standbyContext?: StandbyPrewarmHostContext): void {
  ipcMain.handle('pipelines:list', () => getBotPipelineService().listDefinitions())
  ipcMain.handle('pipelines:save', (_event, definition: BotPipelineDefinition) =>
    getBotPipelineService().saveDefinition(definition)
  )
  ipcMain.handle('pipelines:delete', (_event, id: string) =>
    getBotPipelineService().deleteDefinition(id)
  )
  ipcMain.handle('pipelines:listRuns', (_event, pipelineId?: string) =>
    getBotPipelineService().listRuns(pipelineId)
  )
  ipcMain.handle('pipelines:catalog', (_event, customAgents?: readonly CustomCliAgentHint[]) =>
    getBotPipelineService().getCatalog(customAgents)
  )
  ipcMain.handle(
    'pipelines:preflight',
    (
      _event,
      args: { definition: BotPipelineDefinition; customAgents?: readonly CustomCliAgentHint[] }
    ) => getBotPipelineService().preflight(args.definition, args.customAgents)
  )
  ipcMain.handle(
    'pipelines:startRun',
    (
      _event,
      args: { definition: BotPipelineDefinition; customAgents?: readonly CustomCliAgentHint[] }
    ) => getBotPipelineService().startRun(args.definition, args.customAgents)
  )
  ipcMain.handle(
    'pipelines:resumeRun',
    (
      _event,
      args: {
        runId: string
        definition: BotPipelineDefinition
        customAgents?: readonly CustomCliAgentHint[]
      }
    ) => getBotPipelineService().resumeRun(args.runId, args.definition, args.customAgents)
  )
  ipcMain.handle(
    'pipelines:rejectAndRerun',
    (
      _event,
      args: {
        runId: string
        definition: BotPipelineDefinition
        feedback: string
        customAgents?: readonly CustomCliAgentHint[]
      }
    ) =>
      getBotPipelineService().rejectAndRerun(
        args.runId,
        args.definition,
        args.feedback,
        args.customAgents
      )
  )
  ipcMain.handle('pipelines:stopRun', (_event, runId: string) =>
    getBotPipelineService().stopRun(runId)
  )
  ipcMain.handle('pipelines:approveDiff', (_event, runId: string) =>
    getBotPipelineService().approveAndApplyDiff(runId)
  )
  ipcMain.handle('pipelines:keepBranch', (_event, runId: string) =>
    getBotPipelineService().keepRunBranch(runId)
  )
  ipcMain.handle('pipelines:discardDiff', (_event, runId: string) =>
    getBotPipelineService().discardRunDiff(runId)
  )
  ipcMain.handle('pipelines:readArtifact', (_event, args: { runId: string; fileName: string }) =>
    getBotPipelineService().readArtifact(args.runId, args.fileName)
  )
  ipcMain.handle('pipelines:pickProjectDir', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      title: '选择 Bot 团队目标工作目录'
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })
  ipcMain.handle('pipelines:startCrossModelReview', (_event, request: CrossModelReviewRequest) =>
    getCrossModelReviewService().startReview(request)
  )
  ipcMain.handle('pipelines:cancelCrossModelReview', (_event, reviewId: string) =>
    getCrossModelReviewService().cancelReview(reviewId)
  )
  ipcMain.handle(
    'pipelines:cancelCrossModelReviewByScope',
    (_event, scope: { workDir: string; sessionKey: string }) =>
      getCrossModelReviewService().cancelByScope(scope)
  )
  ipcMain.handle('pipelines:listCrossModelReviews', (_event, sessionKey?: string) =>
    getCrossModelReviewService().listReviews(sessionKey)
  )
  ipcMain.handle('pipelines:beginReviewTurn', (_event, workDir: string) =>
    getCrossModelReviewService().beginReviewTurn(workDir)
  )
  ipcMain.handle('pipelines:hasWorkspaceGitDiff', (_event, workDir: string, baselineId?: string) =>
    getCrossModelReviewService().hasWorkspaceGitDiff(workDir, baselineId)
  )
  ipcMain.handle('pipelines:listTaskCenter', (_event, options?: { checkLiveVersions?: boolean }) =>
    getTaskCenterStore().listSnapshot(options)
  )
  ipcMain.handle('pipelines:recordTaskEvidence', (_event, input: TaskRecordEventInput) =>
    getTaskCenterStore().recordEvent(input)
  )
  ipcMain.handle('pipelines:linkTaskSession', (_event, request: TaskManualLinkRequest) =>
    getTaskCenterStore().linkSessionManually(request)
  )
  ipcMain.handle('pipelines:unlinkTaskSession', (_event, request: TaskManualUnlinkRequest) =>
    getTaskCenterStore().unlinkSessionManually(request)
  )
  ipcMain.handle('pipelines:prewarmStandby', (_event, request: StandbyPrewarmRequest) =>
    standbyContext
      ? prewarmStructuredAgentStandby(request, standbyContext)
      : Promise.resolve({ started: false, reason: 'unavailable' })
  )
  ipcMain.handle('pipelines:clearStandby', (_event, reason?: string) =>
    clearStructuredAgentStandby(reason)
  )
}
