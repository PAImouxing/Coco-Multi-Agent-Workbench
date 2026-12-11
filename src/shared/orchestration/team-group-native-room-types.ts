import type { AgentChatPermissionMode } from '../agent-launch/permissions/agent-chat-permission-mode'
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
  | { kind: 'last' }
  | { kind: 'sequential' }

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
    permissionMode?: AgentChatPermissionMode
    seed?: BotProposalSeed
  }) => Promise<NativeBotSummary>
  updateBot: (
    botId: string,
    updates: {
      name?: string
      agent?: SupportedNativeBotAgent
      launch?: BotLaunch | null
      permissionMode?: AgentChatPermissionMode | null
      seed?: BotProposalSeed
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
      maxAutoHops?: number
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

/** Prefer clean short member names for natural @mentions instead of long "<group>·<member>" prefixes. */
export function resolveManagedBotShortName(employeeName: string, fallbackAgent: string): string {
  const primary = employeeName.split(' · ')[0]?.trim() || employeeName.trim()
  return sanitizeBotName(primary || fallbackAgent, 36)
}

export function buildManagedBotSeed(
  group: MultiModelTeamGroup,
  emp: TeamBotEmployee,
  memoryDir?: string
): BotProposalSeed {
  const reviewLimit = Math.max(1, Math.min(3, group.rules.maxReviewRounds || 2))
  const writeBoundary = emp.readOnly
    ? '物理只读受审（permissionMode=ask）：严禁直接修改业务代码文件，专注独立架构盲审、挑刺与文案把关；发言简明直爽、标清实证与推测，完成后 @总指挥 交差，不越级抢报喜。'
    : emp.coreRole === 'commander'
      ? `总指挥岗位：你是人类唯一主对接人，语气自然靠谱、说人话；复杂大方案先独立请军师出稿（只传原话和背景，不喂自己草稿），核实整合后给人类一份精简拍板方案；方案确认后在群里自然 @执行成员 派活，避免同目录并发写冲突，验收通过后再向人类做最终汇总。`
      : `硬核执行岗位：言简意赅、用实测结果说话；优先在独立 Worktree 按接口与 TDD 落地并跑完单测；代码审查执行两级标准（仅算错钱/丢数据/越权/事故级缺陷阻断，其余列建议）且最多审 ${reviewLimit} 轮；完成后用 2-3 句自然人话 @总指挥 交差。`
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
    does: truncateLine(doesParts.join(' '), 560),
    reports: truncateLine(
      `在「${group.name}」群内用简洁自然的人话汇报，需要交接时 @成员短名；与你无关或无新补充时仅回复 NO_REPLY。`,
      200
    )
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
  if (mode === 'last') {
    return { kind: 'last' }
  }
  if (mode === 'sequential') {
    return { kind: 'sequential' }
  }
  if (commanderBotId) {
    return { kind: 'bot', botId: commanderBotId }
  }
  return { kind: 'mentions' }
}
