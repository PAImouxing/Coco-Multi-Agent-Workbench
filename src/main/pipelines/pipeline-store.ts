import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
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

  private ensureDirs(): void {
    mkdirSync(this.rootDir, { recursive: true })
    mkdirSync(this.runsArtifactsRoot, { recursive: true })
    mkdirSync(this.sandboxRoot, { recursive: true })
  }

  listDefinitions(): BotPipelineDefinition[] {
    try {
      if (!existsSync(this.definitionsPath)) {
        return []
      }
      const parsed = JSON.parse(
        readFileSync(this.definitionsPath, 'utf8')
      ) as PersistedPipelinesFile
      if (parsed?.version === 1 && Array.isArray(parsed.pipelines)) {
        return parsed.pipelines
      }
    } catch {
      // Corrupt definitions fall back to empty list
    }
    return []
  }

  saveDefinition(definition: BotPipelineDefinition): BotPipelineDefinition[] {
    this.ensureDirs()
    const current = this.listDefinitions()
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
    writeFileSync(this.definitionsPath, JSON.stringify(payload, null, 2), 'utf8')
    return current
  }

  deleteDefinition(id: string): BotPipelineDefinition[] {
    this.ensureDirs()
    const next = this.listDefinitions().filter((item) => item.id !== id)
    const payload: PersistedPipelinesFile = { version: 1, pipelines: next }
    writeFileSync(this.definitionsPath, JSON.stringify(payload, null, 2), 'utf8')
    return next
  }

  listRuns(pipelineId?: string): PipelineRunRecord[] {
    try {
      if (!existsSync(this.runsPath)) {
        return []
      }
      const parsed = JSON.parse(readFileSync(this.runsPath, 'utf8')) as PersistedRunsFile
      if (parsed?.version === 1 && Array.isArray(parsed.runs)) {
        return pipelineId ? parsed.runs.filter((run) => run.pipelineId === pipelineId) : parsed.runs
      }
    } catch {
      // Ignore corrupt runs file
    }
    return []
  }

  getRun(runId: string): PipelineRunRecord | null {
    return this.listRuns().find((run) => run.id === runId) ?? null
  }

  saveRun(run: PipelineRunRecord): void {
    this.ensureDirs()
    const current = this.listRuns()
    const idx = current.findIndex((item) => item.id === run.id)
    if (idx !== -1) {
      current[idx] = run
    } else {
      current.unshift(run)
    }
    const trimmed = current.slice(0, MAX_STORED_RUNS)
    const payload: PersistedRunsFile = { version: 1, runs: trimmed }
    writeFileSync(this.runsPath, JSON.stringify(payload, null, 2), 'utf8')
  }
}
