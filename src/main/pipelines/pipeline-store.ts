import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicWriteFile, enqueuePathWrite, pathExists } from '../storage/coco-async-file-io'
import type {
  BotPipelineDefinition,
  PipelineRunRecord
} from '../../shared/pipelines/pipeline-types'

const MAX_STORED_RUNS = 40

type PersistedPipelinesFile = {
  version: 1
  pipelines: BotPipelineDefinition[]
}

type PersistedRunsFile = {
  version: 1
  runs: PipelineRunRecord[]
}

export class BotPipelineStore {
  readonly rootDir: string
  readonly runsArtifactsRoot: string
  readonly sandboxRoot: string
  private readonly definitionsPath: string
  private readonly runsPath: string

  constructor(baseDataDir: string) {
    this.rootDir = join(baseDataDir, 'bot-pipelines')
    this.runsArtifactsRoot = join(this.rootDir, 'artifacts')
    this.sandboxRoot = join(this.rootDir, 'sandboxes')
    this.definitionsPath = join(this.rootDir, 'pipelines.json')
    this.runsPath = join(this.rootDir, 'runs.json')
  }

  private async ensureDirs(): Promise<void> {
    await Promise.all([
      mkdir(this.rootDir, { recursive: true }),
      mkdir(this.runsArtifactsRoot, { recursive: true }),
      mkdir(this.sandboxRoot, { recursive: true })
    ])
  }

  async listDefinitions(): Promise<BotPipelineDefinition[]> {
    try {
      if (!(await pathExists(this.definitionsPath))) {
        return []
      }
      const parsed: PersistedPipelinesFile = JSON.parse(
        await readFile(this.definitionsPath, 'utf8')
      )
      if (parsed?.version === 1 && Array.isArray(parsed.pipelines)) {
        return parsed.pipelines
      }
    } catch {
      // Corrupt definitions fall back to empty list
    }
    return []
  }

  async saveDefinition(definition: BotPipelineDefinition): Promise<BotPipelineDefinition[]> {
    return enqueuePathWrite(this.definitionsPath, async () => {
      await this.ensureDirs()
      const current = await this.listDefinitions()
      const idx = current.findIndex((item) => item.id === definition.id)
      const stamped: BotPipelineDefinition = {
        ...definition,
        updatedAt: Date.now()
      }
      if (idx !== -1) {
        current[idx] = stamped
      } else {
        current.unshift(stamped)
      }
      const payload: PersistedPipelinesFile = { version: 1, pipelines: current }
      await atomicWriteFile(this.definitionsPath, JSON.stringify(payload, null, 2))
      return current
    })
  }

  async deleteDefinition(id: string): Promise<BotPipelineDefinition[]> {
    return enqueuePathWrite(this.definitionsPath, async () => {
      await this.ensureDirs()
      const next = (await this.listDefinitions()).filter((item) => item.id !== id)
      const payload: PersistedPipelinesFile = { version: 1, pipelines: next }
      await atomicWriteFile(this.definitionsPath, JSON.stringify(payload, null, 2))
      return next
    })
  }

  async listRuns(pipelineId?: string): Promise<PipelineRunRecord[]> {
    try {
      if (!(await pathExists(this.runsPath))) {
        return []
      }
      const parsed: PersistedRunsFile = JSON.parse(await readFile(this.runsPath, 'utf8'))
      if (parsed?.version === 1 && Array.isArray(parsed.runs)) {
        return pipelineId ? parsed.runs.filter((run) => run.pipelineId === pipelineId) : parsed.runs
      }
    } catch {
      // Ignore corrupt runs file
    }
    return []
  }

  async getRun(runId: string): Promise<PipelineRunRecord | null> {
    return (await this.listRuns()).find((run) => run.id === runId) ?? null
  }

  async saveRun(run: PipelineRunRecord): Promise<void> {
    await enqueuePathWrite(this.runsPath, async () => {
      await this.ensureDirs()
      const current = await this.listRuns()
      const idx = current.findIndex((item) => item.id === run.id)
      if (idx !== -1) {
        current[idx] = run
      } else {
        current.unshift(run)
      }
      const trimmed = current.slice(0, MAX_STORED_RUNS)
      const payload: PersistedRunsFile = { version: 1, runs: trimmed }
      await atomicWriteFile(this.runsPath, JSON.stringify(payload, null, 2))
    })
  }
}
