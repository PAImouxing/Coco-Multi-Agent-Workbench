import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  CustomApiTokenStore,
  type CustomApiTokenCrypto
} from '../api-tokens/custom-api-token-store'
import { createPipelineFromTemplate } from '../../shared/pipelines/pipeline-templates'
import type { PipelineRunRecord } from '../../shared/pipelines/pipeline-types'
import { BotPipelineService } from './pipeline-service'
import { BotPipelineStore } from './pipeline-store'

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

const mockCrypto: CustomApiTokenCrypto = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(plain, 'utf8'),
  decryptString: (buf) => buf.toString('utf8')
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

async function waitForRunStatus(
  service: BotPipelineService,
  runId: string,
  predicate: (run: PipelineRunRecord) => boolean
): Promise<PipelineRunRecord> {
  const deadline = Date.now() + 8000
  while (Date.now() < deadline) {
    const found = (await service.listRuns()).find((item) => item.id === runId)
    if (found && predicate(found)) {
      return found
    }
    if (found && (found.status === 'failed' || found.status === 'cancelled')) {
      throw new Error(
        `Pipeline run ${runId} ended unexpectedly with status=${found.status}: ${found.errorMessage ?? ''}`
      )
    }
    await new Promise((r) => setTimeout(r, 40))
  }
  throw new Error(`Timed out waiting for pipeline run ${runId}`)
}

describe('BotPipelineService (end-to-end with Fake Runner + Snapshot Sandbox)', () => {
  it('runs plan -> isolated write -> gate fail auto-retry -> pass -> awaiting approval -> apply', async () => {
    const dataDir = makeTempDir('coco-pipe-data-')
    const projectDir = makeTempDir('coco-pipe-project-')
    writeFileSync(join(projectDir, 'flag.txt'), 'broken', 'utf8')

    const tokenStore = new CustomApiTokenStore(dataDir, mockCrypto)
    await tokenStore.save({
      name: 'DeepSeek',
      provider: 'openai-compatible',
      baseUrl: 'https://api.example.test/v1',
      apiKey: 'sk-fake-token-123456',
      models: ['deepseek-chat']
    })

    let writeAttempts = 0
    const service = new BotPipelineService({
      store: new BotPipelineStore(dataDir),
      tokenStore,
      detectCli: () => null, // 模拟一台零 CLI 的干净 Windows 电脑
      emitEvent: () => {},
      agentRunner: async ({ step, workDir, prompt }) => {
        if (step.permission === 'read-only') {
          return {
            ok: true,
            outputText: '# Plan\n把 flag.txt 改为 fixed',
            logTail: 'plan ok',
            durationMs: 12,
            failureClass: null,
            errorMessage: null
          }
        }
        writeAttempts += 1
        // 第 1 次故意写错让 Shell 门禁失败，验证自动修复回路把门禁报错喂回第 2 次写码
        if (writeAttempts === 1) {
          writeFileSync(join(workDir, 'flag.txt'), 'still-broken', 'utf8')
        } else {
          expect(prompt).toContain('上一轮门禁失败反馈')
          writeFileSync(join(workDir, 'flag.txt'), 'fixed', 'utf8')
        }
        return {
          ok: true,
          outputText: `write attempt #${writeAttempts}`,
          logTail: 'write ok',
          durationMs: 20,
          failureClass: null,
          errorMessage: null
        }
      }
    })

    const catalog = await service.getCatalog()
    expect(catalog.cliCount).toBe(0)
    expect(catalog.apiTokenModelCount).toBe(1)

    const definition = createPipelineFromTemplate({
      id: 'pipe-e2e',
      templateId: 'plan-code-gate-review',
      projectDir,
      goal: '修复 flag.txt',
      models: catalog.models,
      recommendedGateCommand: `node -e "const fs=require('fs'); if (fs.readFileSync('flag.txt','utf8')!=='fixed') process.exit(1)"`
    })

    const started = await service.startRun(definition)
    const awaiting = await waitForRunStatus(
      service,
      started.id,
      (run) => run.status === 'awaiting_approval'
    )

    expect(writeAttempts).toBe(2)
    expect(awaiting.isolation?.kind).toBe('snapshot-sandbox')
    expect(awaiting.retryCountsByGateStep['step-3']).toBe(1)
    expect(awaiting.diffs).toHaveLength(1)
    expect(awaiting.diffs[0].path).toBe('flag.txt')

    // 审核通过前原目录必须绝对零改动
    expect(readFileSync(join(projectDir, 'flag.txt'), 'utf8')).toBe('broken')

    const applied = await service.approveAndApplyDiff(started.id)
    expect(applied.status).toBe('applied')
    expect(readFileSync(join(projectDir, 'flag.txt'), 'utf8')).toBe('fixed')
  })

  it('normalizes abnormal step timeouts on saveDefinition without mutating input', async () => {
    const dataDir = makeTempDir('coco-pipe-timeout-data-')
    const projectDir = makeTempDir('coco-pipe-timeout-project-')
    const tokenStore = new CustomApiTokenStore(dataDir, mockCrypto)
    await tokenStore.save({
      name: 'DeepSeek',
      provider: 'openai-compatible',
      baseUrl: 'https://api.example.test/v1',
      apiKey: 'sk-fake-token-123456',
      models: ['deepseek-chat']
    })

    const service = new BotPipelineService({
      store: new BotPipelineStore(dataDir),
      tokenStore,
      detectCli: () => null,
      emitEvent: () => {}
    })
    const catalog = await service.getCatalog()
    const base = createPipelineFromTemplate({
      id: 'pipe-timeout-clamp',
      templateId: 'plan-code-gate-review',
      projectDir,
      goal: '校验超时规范化',
      models: catalog.models
    })

    const input = {
      ...base,
      steps: [
        { ...base.steps[0], timeoutSec: 99999 },
        {
          ...base.steps[0],
          id: 'step-agent-nan',
          outputArtifact: '01b-nan.md',
          timeoutSec: Number.NaN
        },
        { ...base.steps[1], timeoutSec: 3 },
        { ...base.steps[2], timeoutSec: 99999 },
        { ...base.steps[3], timeoutSec: 120 }
      ]
    }

    await service.saveDefinition(input)

    // 入参不得被原地修改
    expect(input.steps[0].timeoutSec).toBe(99999)
    expect(Number.isNaN(input.steps[1].timeoutSec)).toBe(true)
    expect(input.steps[2].timeoutSec).toBe(3)
    expect(input.steps[3].timeoutSec).toBe(99999)
    expect(input.steps[4].timeoutSec).toBe(120)

    const saved = (await service.listDefinitions()).find((item) => item.id === input.id)
    expect(saved?.steps.map((step) => step.timeoutSec)).toEqual([900, 300, 10, 600, 0])
  })
})
