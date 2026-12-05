import { BOT_AGENTS } from '../bots/bot-record-schemas'
import type { BotLaunch } from '../bots/bot-launch'
import type { BotProposalSeed } from '../bots/bot-proposal'
import type {
  MultiModelTeamGroup,
  MultiModelTeamWorkspaceState,
  TeamBotEmployee,
  TeamGroupChatReplyMode
} from './multi-model-team-groups'

export type SupportedNativeBotAgent = (typeof BOT_AGENTS)[number]

export type NativeBotReplyMode =
  | { kind: 'bot'; botId: string }
  | { kind: 'all' }
  | { kind: 'mentions' }

export type NativeBotSummary = {
  id: string
  name: string
  agent: string
}

export type NativeBotGroupSummary = {
  id: string
  name: string
  revision: number
  botIds: readonly string[]
}

export type NativeBotRoomSyncDeps = {
  existingBots: readonly NativeBotSummary[]
  existingGroups: readonly NativeBotGroupSummary[]
  createBot: (params: {
    name: string
    agent: SupportedNativeBotAgent
    launch?: BotLaunch
    seed?: BotProposalSeed
  }) => Promise<NativeBotSummary>
  updateBot: (
    botId: string,
    updates: {
      name?: string
      agent?: SupportedNativeBotAgent
      launch?: BotLaunch | null
      skillProjects?: string[]
    }
  ) => Promise<NativeBotSummary>
  deleteBot: (botId: string) => Promise<void>
  createBotGroup: (params: { name: string; botIds: string[] }) => Promise<NativeBotGroupSummary>
  updateBotGroup: (
    groupId: string,
    params: {
      revision: number
      name?: string
      botIds?: string[]
      replyMode?: NativeBotReplyMode
    }
  ) => Promise<NativeBotGroupSummary>
  deleteBotGroup: (groupId: string) => Promise<void>
}

export type NativeBotRoomSyncResult =
  | {
      ok: true
      workspace: MultiModelTeamWorkspaceState
      nativeBotGroupId: string
      botIds: string[]
      commanderBotId: string | null
    }
  | {
      ok: false
      reason: 'group-not-found' | 'no-members' | 'unsupported-bot-agent' | 'rpc-error'
      message: string
    }

const BOT_AGENT_MAP: ReadonlyMap<string, SupportedNativeBotAgent> = new Map(
  BOT_AGENTS.map((agent) => [agent, agent])
)

export function toSupportedNativeBotAgent(agentId: string): SupportedNativeBotAgent | null {
  return BOT_AGENT_MAP.get(agentId) ?? null
}

function truncateLine(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1)}…`
}

export function sanitizeBotName(raw: string, maxLen = 48): string {
  const clean = raw.replace(/\s+/g, ' ').trim()
  return clean.length <= maxLen ? clean : clean.slice(0, maxLen).trim()
}

export function buildManagedBotSeed(
  group: MultiModelTeamGroup,
  emp: TeamBotEmployee,
  memoryDir?: string
): BotProposalSeed {
  const writeBoundary = emp.readOnly
    ? '严格只读：仅负责架构评审、方案拆解、验收把关，严禁直接修改业务代码文件。'
    : emp.coreRole === 'commander'
      ? '总指挥岗位：负责需求对齐、任务拆解与汇总验收，涉及代码改动优先 @执行员工 落地，避免同目录并发写冲突。'
      : '代码执行岗位：负责按方案与 TDD 红绿循环落地代码修改并跑测试验证。'
  const purpose = truncateLine(`${group.name} · ${emp.roleTitle}（${emp.name}）`, 140)
  const watchesParts = [
    group.projectDir ? `项目目录：${group.projectDir}` : '全局工作区',
    memoryDir ? `群记忆库：${memoryDir}` : ''
  ].filter(Boolean)
  const doesParts = [writeBoundary, emp.duties, emp.customRules, group.rules.customBehaviorRules]
    .map((s) => s.trim())
    .filter(Boolean)
  return {
    purpose,
    watches: truncateLine(watchesParts.join('；'), 280),
    does: truncateLine(doesParts.join(' '), 480),
    reports: truncateLine(`在「${group.name}」群内直接汇报，需要交接时用 @成员名 接力。`, 180)
  }
}

export function resolveNativeBotReplyMode(
  mode: TeamGroupChatReplyMode | undefined,
  commanderBotId: string | null
): NativeBotReplyMode {
  if (mode === 'mentions') {
    return { kind: 'mentions' }
  }
  if (mode === 'all') {
    return { kind: 'all' }
  }
  if (commanderBotId) {
    return { kind: 'bot', botId: commanderBotId }
  }
  return { kind: 'mentions' }
}
