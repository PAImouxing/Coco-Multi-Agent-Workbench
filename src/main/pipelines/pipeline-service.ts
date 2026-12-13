import { randomUUID } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, BrowserWindow } from 'electron'
import { pathExists } from '../storage/coco-async-file-io'
import {
  getCustomApiTokenStore,
  type CustomApiTokenStore
} from '../api-tokens/custom-api-token-store'
import {
  createInitialPipelineRun,
  prepareRejectBackToWriteStep,
  prepareResumeFromFailedStep,
  validatePipelineDefinition
} from '../../shared/pipelines/pipeline-state-machine'
import {
  clampPipelineTimeout,
  type BotPipelineDefinition,
  type PipelineCatalogSnapshot,
  type PipelinePreflightReport,
  type PipelineRunEvent,
  type PipelineRunRecord
} from '../../shared/pipelines/pipeline-types'
import type { PipelineFetchImpl } from './pipeline-api-executor'
import {
  applyIsolationChanges,
  cleanupPipelineIsolation,
  createPipelineIsolation,
  keepIsolationBranch
} from './pipeline-isolation'
import { buildPipelineModelCatalog, type CustomCliAgentHint } from './pipeline-model-catalog'
import { runPipelinePreflight } from './pipeline-preflight'
import { drivePipelineRunLoop } from './pipeline-run-driver'
import type { PipelineAgentStepRunner } from './pipeline-step-runner'
import { BotPipelineStore } from './pipeline-store'
import { projectPipelineRunToTaskCenter } from '../task-center/task-center-projectors'

export type { PipelineAgentStepRunner }

export type BotPipelineServiceDeps = {
  store: BotPipelineStore
  tokenStore: CustomApiTokenStore
  detectCli?: (command: string) => string | null
  fetchImpl?: PipelineFetchImpl
  agentRunner?: PipelineAgentStepRunner
  emitEvent?: (event: PipelineRunEvent) => void
}

function broadcastPipelineEvent(event: PipelineRunEvent): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('pipelines:event', event)
    }
  }
}

export class BotPipelineService {
  private readonly store: BotPipelineStore
  private readonly tokenStore: CustomApiTokenStore
  private readonly detectCli?: (command: string) => string | null
  private readonly fetchImpl?: PipelineFetchImpl
  private readonly customAgentRunner?: PipelineAgentStepRunner
  private readonly emitEvent: (event: PipelineRunEvent) => void
  private readonly activeControllers = new Map<string, AbortController>()

  constructor(deps: BotPipelineServiceDeps) {
    this.store = deps.store
    this.tokenStore = deps.tokenStore
    this.detectCli = deps.detectCli
    this.fetchImpl = deps.fetchImpl
    this.customAgentRunner = deps.agentRunner
    this.emitEvent = deps.emitEvent ?? broadcastPipelineEvent
  }

  async listDefinitions(): Promise<BotPipelineDefinition[]> {
    return this.store.listDefinitions()
  }

  async saveDefinition(definition: BotPipelineDefinition): Promise<BotPipelineDefinition[]> {
    const errors = validatePipelineDefinition(definition)
    if (errors.length > 0) {
      throw new Error(errors[0])
    }
    // 落盘前统一收口超时上下限与 NaN 兜底，避免原地修改入参
    const normalized: BotPipelineDefinition = {
      ...definition,
      steps: definition.steps.map((step) => ({
        ...step,
        timeoutSec: clampPipelineTimeout(step.kind, step.timeoutSec)
      }))
    }
    return this.store.saveDefinition(normalized)
  }

  async deleteDefinition(id: string): Promise<BotPipelineDefinition[]> {
    return this.store.deleteDefinition(id)
  }

  async listRuns(pipelineId?: string): Promise<PipelineRunRecord[]> {
    return this.store.listRuns(pipelineId)
  }

  async getCatalog(customAgents?: readonly CustomCliAgentHint[]): Promise<PipelineCatalogSnapshot> {
    return buildPipelineModelCatalog({
      tokens: await this.tokenStore.listSummaries(),
      customAgents,
      detectCli: this.detectCli
    })
  }

  async preflight(
    definition: BotPipelineDefinition,
    customAgents?: readonly CustomCliAgentHint[]
  ): Promise<PipelinePreflightReport> {
    return await runPipelinePreflight(definition, await this.getCatalog(customAgents))
  }

  private async emitAndPersist(run: PipelineRunRecord): Promise<void> {
    await this.store.saveRun(run)
    this.emitEvent({ type: 'run-updated', run })
    if (!process.env.VITEST) {
      void projectPipelineRunToTaskCenter(run).catch(() => {})
    }
  }

  private async launchDriver(
    initialRun: PipelineRunRecord,
    definition: BotPipelineDefinition,
    startIndex: number,
    customAgents?: readonly CustomCliAgentHint[]
  ): Promise<void> {
    const catalog = await this.getCatalog(customAgents)
    void drivePipelineRunLoop({
      initialRun,
      definition,
      startIndex,
      models: catalog.models,
      activeControllers: this.activeControllers,
      tokenStore: this.tokenStore,
      fetchImpl: this.fetchImpl,
      customAgentRunner: this.customAgentRunner,
      onRunUpdate: (run) => this.emitAndPersist(run)
    })
  }

  async startRun(
    definition: BotPipelineDefinition,
    customAgents?: readonly CustomCliAgentHint[]
  ): Promise<PipelineRunRecord> {
    const errors = validatePipelineDefinition(definition)
    if (errors.length > 0) {
      throw new Error(errors[0])
    }
    const check = await this.preflight(definition, customAgents)
    if (!check.ready) {
      throw new Error(check.issues.find((i) => i.level === 'error')?.message || '运行前预检未通过')
    }
    const runId = `run-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`
    const artifactsDir = join(this.store.runsArtifactsRoot, runId)
    await mkdir(artifactsDir, { recursive: true })
    const isolation = await createPipelineIsolation({
      sourceDir: definition.projectDir,
      sandboxRootDir: this.store.sandboxRoot,
      runId,
      needsWrite: check.hasWriteStep
    })
    const initialRun = createInitialPipelineRun({ runId, definition, artifactsDir, isolation })
    await this.emitAndPersist(initialRun)
    await this.launchDriver(initialRun, definition, 0, customAgents)
    return initialRun
  }

  async resumeRun(
    runId: string,
    definition: BotPipelineDefinition,
    customAgents?: readonly CustomCliAgentHint[]
  ): Promise<PipelineRunRecord> {
    const existing = await this.store.getRun(runId)
    const prepared = existing ? prepareResumeFromFailedStep(existing) : null
    if (!prepared) {
      throw new Error('当前运行记录无法断点续跑')
    }
    await this.emitAndPersist(prepared.run)
    await this.launchDriver(prepared.run, definition, prepared.stepIndex, customAgents)
    return prepared.run
  }

  async rejectAndRerun(
    runId: string,
    definition: BotPipelineDefinition,
    feedback: string,
    customAgents?: readonly CustomCliAgentHint[]
  ): Promise<PipelineRunRecord> {
    const existing = await this.store.getRun(runId)
    const prepared = existing ? prepareRejectBackToWriteStep(existing, definition, feedback) : null
    if (!prepared) {
      throw new Error('无法回退至写码步骤')
    }
    await this.emitAndPersist(prepared.run)
    await this.launchDriver(prepared.run, definition, prepared.stepIndex, customAgents)
    return prepared.run
  }

  stopRun(runId: string): boolean {
    const controller = this.activeControllers.get(runId)
    if (!controller) {
      return false
    }
    controller.abort()
    return true
  }

  async approveAndApplyDiff(runId: string): Promise<PipelineRunRecord> {
    const run = await this.store.getRun(runId)
    if (!run) {
      throw new Error('找不到指定的流水线运行记录')
    }
    if (run.isolation && run.isolation.kind !== 'read-only' && !run.isolation.cleanedUp) {
      await applyIsolationChanges(run.isolation)
    }
    const now = Date.now()
    const updated: PipelineRunRecord = {
      ...run,
      status: 'applied',
      finishedAt: now,
      updatedAt: now,
      isolation: run.isolation ? { ...run.isolation, cleanedUp: true } : null,
      steps: run.steps.map((s) =>
        s.kind === 'approval' && s.status === 'awaiting'
          ? { ...s, status: 'done', finishedAt: now }
          : s
      )
    }
    await this.emitAndPersist(updated)
    return updated
  }

  async keepRunBranch(runId: string): Promise<PipelineRunRecord> {
    const run = await this.store.getRun(runId)
    if (!run) {
      throw new Error('找不到指定的流水线运行记录')
    }
    if (run.isolation && run.isolation.kind === 'git-worktree' && !run.isolation.cleanedUp) {
      await keepIsolationBranch(run.isolation)
    }
    const now = Date.now()
    const updated: PipelineRunRecord = {
      ...run,
      status: 'kept_branch',
      finishedAt: now,
      updatedAt: now,
      isolation: run.isolation ? { ...run.isolation, cleanedUp: true } : null
    }
    await this.emitAndPersist(updated)
    return updated
  }

  async discardRunDiff(runId: string): Promise<PipelineRunRecord> {
    const run = await this.store.getRun(runId)
    if (!run) {
      throw new Error('找不到指定的流水线运行记录')
    }
    if (run.isolation && run.isolation.kind !== 'read-only' && !run.isolation.cleanedUp) {
      await cleanupPipelineIsolation(run.isolation, { deleteBranch: true })
    }
    const now = Date.now()
    const updated: PipelineRunRecord = {
      ...run,
      status: 'discarded',
      finishedAt: now,
      updatedAt: now,
      isolation: run.isolation ? { ...run.isolation, cleanedUp: true } : null
    }
    await this.emitAndPersist(updated)
    return updated
  }

  async readArtifact(runId: string, fileName: string): Promise<string> {
    const run = await this.store.getRun(runId)
    if (
      !run ||
      !fileName.trim() ||
      fileName.includes('..') ||
      fileName.includes('/') ||
      fileName.includes('\\')
    ) {
      return ''
    }
    const target = join(run.artifactsDir, fileName)
    return (await pathExists(target)) ? (await readFile(target, 'utf8')).slice(0, 64_000) : ''
  }
}

let sharedPipelineService: BotPipelineService | null = null

export function getBotPipelineService(): BotPipelineService {
  sharedPipelineService ??= new BotPipelineService({
    store: new BotPipelineStore(app.getPath('userData')),
    tokenStore: getCustomApiTokenStore()
  })
  return sharedPipelineService
}
