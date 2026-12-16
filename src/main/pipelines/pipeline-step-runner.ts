import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathExists } from '../storage/coco-async-file-io'
import {
  resolveEffectiveBaseUrl,
  validateCustomApiBaseUrl
} from '../../shared/api-tokens/custom-api-tokens'
import type { CustomApiTokenStore } from '../api-tokens/custom-api-token-store'
import type { StepOutcomeInput } from '../../shared/pipelines/pipeline-state-machine'
import {
  clampPipelineTimeout,
  type BotPipelineDefinition,
  type BotPipelineStep,
  type PipelineFailureClass,
  type PipelineModelOption,
  type PipelineRunRecord
} from '../../shared/pipelines/pipeline-types'
import { runPipelineAcpStep } from './pipeline-acp-executor'
import { runPipelineApiTokenStep, type PipelineFetchImpl } from './pipeline-api-executor'
import { runPipelineCliStep } from './pipeline-cli-executor'
import {
  captureWorkspaceFingerprint,
  detectReadOnlyWorkspaceMutations
} from './pipeline-cli-guardrails'

export type PipelineAgentStepRunner = (params: {
  step: BotPipelineStep
  model: PipelineModelOption
  workDir: string
  artifactsDir: string
  prompt: string
  signal: AbortSignal
}) => Promise<{
  ok: boolean
  outputText: string
  logTail: string
  exitCode?: number | null
  durationMs: number
  failureClass: PipelineFailureClass | null
  errorMessage: string | null
}>

export async function buildPipelineStepPrompt(params: {
  definition: BotPipelineDefinition
  step: BotPipelineStep
  run: PipelineRunRecord
  artifactsDir: string
}): Promise<string> {
  const { definition, step, run, artifactsDir } = params
  const sections: string[] = [
    `# 本次任务目标\n${definition.goal.trim() || definition.name}`,
    `# 当前步骤：${step.name}（权限：${step.permission === 'workspace-write' ? '隔离沙箱写码' : '只读分析'}）\n${step.prompt.trim() || step.description}`
  ]

  for (const artifactName of step.inputArtifacts) {
    const filePath = join(artifactsDir, artifactName)
    if (await pathExists(filePath)) {
      try {
        sections.push(
          `# 输入契约文件：${artifactName}\n${(await readFile(filePath, 'utf8')).slice(0, 24_000)}`
        )
      } catch {
        // Skip unreadable artifact
      }
    }
  }

  const failedGate = run.steps
    .toReversed()
    .find((item) => item.kind === 'shell' && item.logTail && run.retryNotice)
  if (step.permission === 'workspace-write' && run.retryNotice && failedGate) {
    sections.push(
      `# 上一轮门禁失败反馈（请针对性修复，不要做无关改动）\n${run.retryNotice}\n\n\`\`\`\n${failedGate.logTail.slice(-6000)}\n\`\`\``
    )
  }

  if (step.permission === 'workspace-write' && run.rejectionFeedback) {
    sections.push(`# 人工审阅打回意见（请按以下要求调整实现）\n${run.rejectionFeedback}`)
  }

  return sections.join('\n\n')
}

export async function executePipelineAgentStep(params: {
  step: BotPipelineStep
  model: PipelineModelOption
  workDir: string
  artifactsDir: string
  prompt: string
  signal: AbortSignal
  tokenStore: Pick<CustomApiTokenStore, 'resolveById'>
  fetchImpl?: PipelineFetchImpl
  customAgentRunner?: PipelineAgentStepRunner
}): Promise<StepOutcomeInput> {
  if (params.customAgentRunner) {
    const res = await params.customAgentRunner({
      step: params.step,
      model: params.model,
      workDir: params.workDir,
      artifactsDir: params.artifactsDir,
      prompt: params.prompt,
      signal: params.signal
    })
    if (!res.ok) {
      return {
        ok: false,
        failureClass: res.failureClass ?? 'agent_error',
        errorMessage: res.errorMessage ?? '代理步骤执行失败',
        exitCode: res.exitCode ?? null,
        durationMs: res.durationMs,
        logTail: res.logTail
      }
    }
    const artifactPath = join(params.artifactsDir, params.step.outputArtifact)
    await writeFile(artifactPath, res.outputText, 'utf8')
    return {
      ok: true,
      exitCode: res.exitCode ?? 0,
      durationMs: res.durationMs,
      outputArtifactPath: artifactPath,
      outputPreview: res.outputText.slice(0, 2000),
      logTail: res.logTail
    }
  }

  const safeTimeoutSec = clampPipelineTimeout('agent', params.step.timeoutSec)

  if (params.model.channel === 'api-token') {
    const token = params.model.tokenId
      ? await params.tokenStore.resolveById(params.model.tokenId)
      : null
    if (!token || !token.enabled) {
      return {
        ok: false,
        failureClass: 'auth_blocked',
        errorMessage:
          '所选自定义 API 令牌已禁用、已删除或无法解密，请在「设置 → 代理与 API Key」检查令牌状态。',
        durationMs: 0
      }
    }
    const urlCheck = validateCustomApiBaseUrl(
      resolveEffectiveBaseUrl(token.provider, token.baseUrl)
    )
    if (!urlCheck.ok) {
      return {
        ok: false,
        failureClass: 'auth_blocked',
        errorMessage: urlCheck.error,
        durationMs: 0
      }
    }
    const res = await runPipelineApiTokenStep({
      token,
      modelOverride: params.step.modelOverride || params.model.modelName,
      permission: params.step.permission,
      workDir: params.workDir,
      prompt: params.prompt,
      timeoutSec: safeTimeoutSec,
      signal: params.signal,
      fetchImpl: params.fetchImpl
    })
    if (!res.ok) {
      return {
        ok: false,
        failureClass: res.failureClass ?? 'agent_error',
        errorMessage: res.errorMessage ?? 'API 令牌步骤执行失败',
        durationMs: res.durationMs,
        logTail: res.logTail
      }
    }
    const artifactPath = join(params.artifactsDir, params.step.outputArtifact)
    await writeFile(artifactPath, res.outputText, 'utf8')
    return {
      ok: true,
      exitCode: 0,
      durationMs: res.durationMs,
      outputArtifactPath: artifactPath,
      outputPreview: res.outputText.slice(0, 2000),
      logTail: res.logTail
    }
  }

  const readOnlyFingerprint =
    params.step.permission === 'read-only'
      ? await captureWorkspaceFingerprint(params.workDir)
      : null

  const res =
    params.model.cliProtocol === 'acp'
      ? await runPipelineAcpStep({
          cliId: params.model.cliId || 'custom-cli',
          cliCommand: params.model.cliCommand || params.model.provider,
          acpArgs: params.model.acpArgs ?? [],
          permission: params.step.permission,
          cwd: params.workDir,
          prompt: params.prompt,
          timeoutSec: safeTimeoutSec,
          signal: params.signal
        })
      : await runPipelineCliStep({
          cliId: params.model.cliId || 'custom-cli',
          cliCommand: params.model.cliCommand || params.model.provider,
          permission: params.step.permission,
          cwd: params.workDir,
          artifactsDir: params.artifactsDir,
          stepId: params.step.id,
          prompt: params.prompt,
          timeoutSec: safeTimeoutSec,
          signal: params.signal
        })
  if (!res.ok) {
    return {
      ok: false,
      failureClass: res.failureClass ?? 'agent_error',
      errorMessage: res.errorMessage ?? 'CLI 步骤执行失败',
      exitCode: res.exitCode,
      durationMs: res.durationMs,
      logTail: res.logTail
    }
  }
  if (readOnlyFingerprint) {
    const mutated = await detectReadOnlyWorkspaceMutations(params.workDir, readOnlyFingerprint)
    if (mutated.length > 0) {
      return {
        ok: false,
        failureClass: 'agent_error',
        errorMessage: `只读步骤越权改动了目标目录文件（${mutated.slice(0, 6).join('、')}${mutated.length > 6 ? ` 等 ${mutated.length} 个` : ''}），已按护栏拦截。`,
        exitCode: 0,
        durationMs: res.durationMs,
        logTail: res.logTail
      }
    }
  }
  const artifactPath = join(params.artifactsDir, params.step.outputArtifact)
  await writeFile(artifactPath, res.outputText, 'utf8')
  return {
    ok: true,
    exitCode: 0,
    durationMs: res.durationMs,
    outputArtifactPath: artifactPath,
    outputPreview: res.outputText.slice(0, 2000),
    logTail: res.logTail
  }
}
