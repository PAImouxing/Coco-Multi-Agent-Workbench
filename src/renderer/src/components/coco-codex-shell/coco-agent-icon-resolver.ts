import type { CocoAgentEntry } from './coco-codex-shell-types'

export const MONO_AGENT_ICON_KEYS: ReadonlySet<string> = new Set(['ollama', 'windsurf', 'manus'])

type AgentIconRule = {
  key: string
  /** 英文词边界/主机名关键词（大小写不敏感） */
  tokens: readonly string[]
  /** 中文或无歧义长子串（直接 includes） */
  substrings?: readonly string[]
}

const AGENT_ICON_RULES: readonly AgentIconRule[] = [
  // 四大内置高优品牌
  { key: 'claude', tokens: ['claude', 'anthropic', 'openclaude'] },
  { key: 'codex', tokens: ['codex', 'openai', 'chatgpt', 'gpt'] },
  { key: 'antigravity', tokens: ['antigravity', 'agy'] },
  { key: 'gemini', tokens: ['gemini', 'aistudio'] },

  // 高频主流国内外模型与网页/CLI 代理
  { key: 'deepseek', tokens: ['deepseek'], substrings: ['深度求索'] },
  { key: 'doubao', tokens: ['doubao'], substrings: ['豆包'] },
  {
    key: 'zhipu',
    tokens: ['zhipu', 'zhipuai', 'chatglm', 'bigmodel', 'glm'],
    substrings: ['智谱', '清言']
  },
  { key: 'yuanbao', tokens: ['yuanbao', 'hunyuan'], substrings: ['元宝', '混元'] },
  { key: 'minimax', tokens: ['minimax', 'minimaxi', 'hailuo', 'hailuoai'], substrings: ['海螺'] },
  { key: 'kimi', tokens: ['kimi', 'moonshot'], substrings: ['月之暗面'] },
  {
    key: 'qwen-code',
    tokens: ['qwen-code', 'qwen', 'tongyi', 'qianwen'],
    substrings: ['通义', '千问']
  },
  { key: 'grok', tokens: ['grok', 'x.ai', 'xai'] },
  { key: 'perplexity', tokens: ['perplexity', 'pplx'] },
  { key: 'ollama', tokens: ['ollama'] },
  { key: 'poe', tokens: ['poe'] },
  { key: 'manus', tokens: ['manus'] },
  { key: 'stepfun', tokens: ['stepfun', 'yuewen'], substrings: ['阶跃', '跃问'] },
  { key: 'wenxin', tokens: ['wenxin', 'yiyan', 'ernie', 'qianfan'], substrings: ['文心', '一言'] },
  { key: 'baichuan', tokens: ['baichuan'], substrings: ['百川'] },
  { key: 'aider', tokens: ['aider'] },
  { key: 'copilot', tokens: ['copilot'] },
  { key: 'opencode', tokens: ['opencode'] },
  { key: 'windsurf', tokens: ['windsurf', 'codeium'] },
  { key: 'cursor', tokens: ['cursor'] },
  { key: 'trae', tokens: ['trae'] },
  { key: 'kiro', tokens: ['kiro'] },
  { key: 'cline', tokens: ['cline'] },
  { key: 'devin', tokens: ['devin'] },
  { key: 'goose', tokens: ['goose'] },
  { key: 'amp', tokens: ['amp', 'ampcode'] },
  { key: 'continue', tokens: ['continue'] },
  { key: 'mistral-vibe', tokens: ['mistral-vibe', 'mistral', 'lechat'] },
  { key: 'qoder', tokens: ['qoder', 'qoder-cn'] },
  { key: 'codebuddy', tokens: ['codebuddy'] },
  { key: 'openclaw', tokens: ['openclaw'] },
  { key: 'zcode', tokens: ['zcode'] },
  { key: 'mimo-code', tokens: ['mimo-code', 'mimo'] },
  { key: 'command-code', tokens: ['command-code'] },
  { key: 'codebuff', tokens: ['codebuff'] },
  { key: 'freebuff', tokens: ['freebuff'] },
  { key: 'crush', tokens: ['crush'] },
  { key: 'aug', tokens: ['aug', 'augment', 'auggie'] },
  { key: 'autohand', tokens: ['autohand'] },
  { key: 'rovo', tokens: ['rovo', 'rovodev'] },
  { key: 'hermes', tokens: ['hermes'] },
  { key: 'muse', tokens: ['muse'] },
  { key: 'ante', tokens: ['ante'] },
  { key: 'prime-agent', tokens: ['prime-agent'] },
  { key: 'dsh', tokens: ['dsh'] },
  { key: 'jcode', tokens: ['jcode'] },
  { key: 'kilo', tokens: ['kilo', 'kilocode'] },
  { key: 'droid', tokens: ['droid'] }
]

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function matchSignal(raw: string): string | null {
  const text = raw.trim()
  if (!text) {
    return null
  }
  const lower = text.toLowerCase()

  for (const rule of AGENT_ICON_RULES) {
    if (rule.substrings?.some((sub) => lower.includes(sub))) {
      return rule.key
    }
    for (const token of rule.tokens) {
      const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(token)}(?:$|[^a-z0-9])`, 'i')
      if (pattern.test(lower)) {
        return rule.key
      }
    }
  }
  return null
}

function extractCommandSignals(commandOrUrl: string | undefined): string[] {
  const trimmed = commandOrUrl?.trim()
  if (!trimmed) {
    return []
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed)
      const host = parsed.hostname.replace(/^www\./i, '')
      return [host, `${host}${parsed.pathname}`]
    } catch {
      return [trimmed]
    }
  }

  // CLI 命令：优先匹配可执行文件首段（去路径与后缀），其次匹配整条命令行
  const firstToken = trimmed.split(/\s+/)[0] ?? ''
  const baseName = firstToken
    .replace(/^["']|["']$/g, '')
    .split(/[\\/]/)
    .pop()
    ?.replace(/\.(exe|cmd|bat|ps1|sh)$/i, '')
  return [baseName ?? '', trimmed].filter(Boolean)
}

/**
 * 对仅持有裸 agentId / 名称文本的场景（如多 Bot 总管、角色分工卡、兜底头像）做自动图标识别。
 */
export function resolveAgentIconKeyByText(agentId: string, name?: string): string {
  const fromId = matchSignal(agentId)
  if (fromId) {
    return fromId
  }
  if (name) {
    const fromName = matchSignal(name)
    if (fromName) {
      return fromName
    }
  }
  return agentId
}

/**
 * 为内置及自定义代理自动解析最匹配的图标键名：
 * 1. 内置代理直接使用其声明的 iconKind；
 * 2. 自定义代理按「命令/域名 > 代理名称 > 代理 ID」依次做词边界精准匹配；
 * 3. 未命中则返回原 agent.id（由调用方回退至文字徽标）。
 */
export function resolveAgentIconKey(
  agent: Pick<CocoAgentEntry, 'id' | 'iconKind' | 'name' | 'commandOrUrl'>
): string {
  if (agent.iconKind !== 'custom') {
    return agent.iconKind
  }

  for (const signal of extractCommandSignals(agent.commandOrUrl)) {
    const matched = matchSignal(signal)
    if (matched) {
      return matched
    }
  }

  const nameMatch = matchSignal(agent.name)
  if (nameMatch) {
    return nameMatch
  }

  return agent.id
}
