import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathExists } from '../storage/coco-async-file-io'
import { resolveExecutableCommand } from '../../shared/shell/command-resolution/node-cli-command-resolution'
import {
  CUSTOM_API_TOKEN_PROVIDER_LABELS,
  type CustomApiTokenSummary
} from '../../shared/api-tokens/custom-api-tokens'
import type {
  PipelineCatalogSnapshot,
  PipelineModelOption
} from '../../shared/pipelines/pipeline-types'
import { BUILTIN_PIPELINE_CLIS } from './pipeline-cli-registry'

export type CustomCliAgentHint = {
  id: string
  name: string
  kind: 'cli' | 'web'
  commandOrUrl?: string
}

function isCommandAvailable(
  command: string,
  detector: (cmd: string) => string | null = (cmd) => resolveExecutableCommand(cmd)
): boolean {
  const token = command.trim().split(/\s+/)[0]
  if (!token) {
    return false
  }
  try {
    return Boolean(detector(token))
  } catch {
    return false
  }
}

export function buildPipelineModelCatalog(params: {
  tokens: readonly CustomApiTokenSummary[]
  customAgents?: readonly CustomCliAgentHint[]
  detectCli?: (command: string) => string | null
}): PipelineCatalogSnapshot {
  const models: PipelineModelOption[] = []
  const seenCliCommands = new Set<string>()

  // 1. 本机内建可无头/ACP 执行的官方与开源 CLI（仅展示当前电脑已安装的，零假设新用户装齐）
  for (const spec of BUILTIN_PIPELINE_CLIS) {
    for (const cmd of spec.commands) {
      seenCliCommands.add(cmd.toLowerCase())
    }
    const detectedCommand = spec.commands.find((cmd) => isCommandAvailable(cmd, params.detectCli))
    if (detectedCommand) {
      models.push({
        id: `cli:${spec.cliId}:default`,
        label: spec.label,
        channel: 'cli',
        provider: spec.cliId,
        cliId: spec.cliId,
        cliCommand: detectedCommand,
        cliProtocol: spec.protocol,
        ...(spec.acpArgs ? { acpArgs: [...spec.acpArgs] } : {}),
        available: true,
        supportsWrite: true,
        modeNote: spec.modeNote
      })
    }
  }

  // 2. 用户自定义 CLI 与网页端代理（网页端显式标灰禁用，严守 2026 防封红线）
  for (const custom of params.customAgents ?? []) {
    if (custom.kind === 'web') {
      models.push({
        id: `web:${custom.id}`,
        label: `网页端 · ${custom.name}`,
        channel: 'web',
        provider: 'web',
        available: false,
        supportsWrite: false,
        disabledReason: '2026 防封红线：网页端仅限内置浏览器人工访问，禁止流水线自动调用',
        modeNote: '防封红线：仅内置浏览器人工访问'
      })
      continue
    }
    const rawCmd = custom.commandOrUrl?.trim() ?? ''
    const baseToken = rawCmd.split(/\s+/)[0]?.toLowerCase() ?? ''
    if (!baseToken || seenCliCommands.has(baseToken)) {
      continue
    }
    seenCliCommands.add(baseToken)
    const ok = isCommandAvailable(rawCmd, params.detectCli)
    models.push({
      id: `cli:custom:${custom.id}`,
      label: `自定义 CLI · ${custom.name}`,
      channel: 'cli',
      provider: 'custom-cli',
      cliId: 'custom-cli',
      cliCommand: rawCmd,
      available: ok,
      supportsWrite: ok,
      ...(ok ? {} : { disabledReason: `未在 PATH 中找到命令「${baseToken}」` }),
      modeNote: ok ? `自定义 CLI（${baseToken}）· 无头标准输入` : `未检测到命令 ${baseToken}`
    })
  }

  // 3. 用户自定义 API 令牌（全部启用的令牌与多模型一等平权，零 CLI 也能跑通含写码全流程）
  for (const token of params.tokens) {
    if (!token.enabled) {
      continue
    }
    const modelList =
      token.models.length > 0
        ? token.models
        : token.defaultModel
          ? [token.defaultModel]
          : ['default']
    const providerLabel = CUSTOM_API_TOKEN_PROVIDER_LABELS[token.provider]
    for (const modelName of modelList) {
      const displayModel = modelName === 'default' ? '默认模型' : modelName
      models.push({
        id: `api:${token.id}:${modelName}`,
        label: `API 令牌 · ${token.name}（${displayModel}）`,
        channel: 'api-token',
        provider: token.provider,
        tokenId: token.id,
        tokenProvider: token.provider,
        modelName: modelName === 'default' ? token.defaultModel : modelName,
        available: true,
        supportsWrite: true,
        modeNote: `${providerLabel} · 隔离沙箱受限文件工具 ≤12 轮`
      })
    }
  }

  const cliCount = models.filter((item) => item.channel === 'cli' && item.available).length
  const apiTokenModelCount = models.filter(
    (item) => item.channel === 'api-token' && item.available
  ).length

  return {
    models,
    cliCount,
    apiTokenModelCount
  }
}

export async function detectProjectGateRecommendation(projectDir: string): Promise<{
  stackLabel: string | null
  command: string | null
}> {
  if (!projectDir || !(await pathExists(projectDir))) {
    return { stackLabel: null, command: null }
  }

  const pkgPath = join(projectDir, 'package.json')
  if (await pathExists(pkgPath)) {
    try {
      const pkg: { scripts?: Record<string, unknown> } = JSON.parse(await readFile(pkgPath, 'utf8'))
      if (pkg.scripts && typeof pkg.scripts.test === 'string' && pkg.scripts.test.trim()) {
        return { stackLabel: 'Node.js 项目', command: 'npm test' }
      }
      if (pkg.scripts && typeof pkg.scripts.typecheck === 'string') {
        return { stackLabel: 'Node.js / TS 项目', command: 'npm run typecheck' }
      }
      return { stackLabel: 'Node.js 项目（未配 test 脚本）', command: null }
    } catch {
      return { stackLabel: 'Node.js 项目', command: null }
    }
  }

  if (
    (await pathExists(join(projectDir, 'pyproject.toml'))) ||
    (await pathExists(join(projectDir, 'pytest.ini')))
  ) {
    return { stackLabel: 'Python 项目', command: 'pytest' }
  }
  if (await pathExists(join(projectDir, 'Cargo.toml'))) {
    return { stackLabel: 'Rust 项目', command: 'cargo test' }
  }
  if (await pathExists(join(projectDir, 'go.mod'))) {
    return { stackLabel: 'Go 项目', command: 'go test ./...' }
  }

  return { stackLabel: null, command: null }
}
