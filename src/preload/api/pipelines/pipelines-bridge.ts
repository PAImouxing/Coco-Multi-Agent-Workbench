import { ipcRenderer } from 'electron'
import type { CrossModelReviewEvent } from '../../../shared/pipelines/cross-model-review-types'
import type { PipelineRunEvent } from '../../../shared/pipelines/pipeline-types'
import type { PipelinesApi } from './pipelines-api'

export const pipelinesApi: PipelinesApi = {
  list: () => ipcRenderer.invoke('pipelines:list'),
  save: (definition) => ipcRenderer.invoke('pipelines:save', definition),
  delete: (id) => ipcRenderer.invoke('pipelines:delete', id),
  listRuns: (pipelineId) => ipcRenderer.invoke('pipelines:listRuns', pipelineId),
  catalog: (customAgents) => ipcRenderer.invoke('pipelines:catalog', customAgents),
  preflight: (args) => ipcRenderer.invoke('pipelines:preflight', args),
  startRun: (args) => ipcRenderer.invoke('pipelines:startRun', args),
  resumeRun: (args) => ipcRenderer.invoke('pipelines:resumeRun', args),
  rejectAndRerun: (args) => ipcRenderer.invoke('pipelines:rejectAndRerun', args),
  stopRun: (runId) => ipcRenderer.invoke('pipelines:stopRun', runId),
  approveDiff: (runId) => ipcRenderer.invoke('pipelines:approveDiff', runId),
  keepBranch: (runId) => ipcRenderer.invoke('pipelines:keepBranch', runId),
  discardDiff: (runId) => ipcRenderer.invoke('pipelines:discardDiff', runId),
  readArtifact: (args) => ipcRenderer.invoke('pipelines:readArtifact', args),
  pickProjectDir: () => ipcRenderer.invoke('pipelines:pickProjectDir'),
  onEvent: (listener) => {
    const wrapped = (_event: Electron.IpcRendererEvent, payload: PipelineRunEvent): void => {
      listener(payload)
    }
    ipcRenderer.on('pipelines:event', wrapped)
    return () => {
      ipcRenderer.removeListener('pipelines:event', wrapped)
    }
  },
  startCrossModelReview: (request) =>
    ipcRenderer.invoke('pipelines:startCrossModelReview', request),
  cancelCrossModelReview: (reviewId) =>
    ipcRenderer.invoke('pipelines:cancelCrossModelReview', reviewId),
  cancelCrossModelReviewByScope: (scope) =>
    ipcRenderer.invoke('pipelines:cancelCrossModelReviewByScope', scope),
  listCrossModelReviews: (sessionKey) =>
    ipcRenderer.invoke('pipelines:listCrossModelReviews', sessionKey),
  beginReviewTurn: (workDir) => ipcRenderer.invoke('pipelines:beginReviewTurn', workDir),
  hasWorkspaceGitDiff: (workDir, baselineId) =>
    ipcRenderer.invoke('pipelines:hasWorkspaceGitDiff', workDir, baselineId),
  onCrossReviewEvent: (listener) => {
    const wrapped = (_event: Electron.IpcRendererEvent, payload: CrossModelReviewEvent): void => {
      listener(payload)
    }
    ipcRenderer.on('pipelines:crossReviewEvent', wrapped)
    return () => {
      ipcRenderer.removeListener('pipelines:crossReviewEvent', wrapped)
    }
  },
  listTaskCenter: (options) => ipcRenderer.invoke('pipelines:listTaskCenter', options),
  recordTaskEvidence: (input) => ipcRenderer.invoke('pipelines:recordTaskEvidence', input),
  linkTaskSession: (request) => ipcRenderer.invoke('pipelines:linkTaskSession', request),
  unlinkTaskSession: (request) => ipcRenderer.invoke('pipelines:unlinkTaskSession', request),
  prewarmStandby: (request) => ipcRenderer.invoke('pipelines:prewarmStandby', request),
  clearStandby: (reason) => ipcRenderer.invoke('pipelines:clearStandby', reason)
}
