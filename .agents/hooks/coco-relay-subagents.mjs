import fs from 'node:fs'
import path from 'node:path'
import { getDefaultAppDataDir, getTranscriptPath, readRelayState } from './coco-relay-state.mjs'

/**
 * 从子代理本地 transcript.jsonl 尾部提取最终回传结论或最后一条模型回复，供新窗口一键捞结果。
 */
export function readSubagentResultFromTranscript(subagentId, opts = {}) {
  const appDataDir = opts.appDataDir ?? getDefaultAppDataDir()
  const transcriptPath = opts.transcriptPath ?? getTranscriptPath(subagentId, appDataDir)
  if (!transcriptPath || !fs.existsSync(transcriptPath)) {
    return {
      exists: false,
      transcriptPath,
      lastMessage: null,
      lastReply: null,
      lastStepIndex: null
    }
  }
  try {
    const stat = fs.statSync(transcriptPath)
    const maxBytes = 512 * 1024
    const start = Math.max(0, stat.size - maxBytes)
    const length = stat.size - start
    if (length <= 0) {
      return {
        exists: true,
        transcriptPath,
        lastMessage: null,
        lastReply: null,
        lastStepIndex: null
      }
    }
    const fd = fs.openSync(transcriptPath, 'r')
    let chunk = ''
    try {
      const buf = Buffer.allocUnsafe(length)
      fs.readSync(fd, buf, 0, length, start)
      chunk = buf.toString('utf8')
    } finally {
      fs.closeSync(fd)
    }
    const lines = chunk.split(/\r?\n/)
    const beginIdx = start > 0 ? 1 : 0
    let lastMessage = null
    let lastReply = null
    let lastStepIndex = null
    for (let i = lines.length - 1; i >= beginIdx; i--) {
      const line = lines[i].trim()
      if (!line) {
        continue
      }
      try {
        const parsed = JSON.parse(line)
        if (lastStepIndex === null && typeof parsed?.step_index === 'number') {
          lastStepIndex = parsed.step_index
        }
        if (
          !lastReply &&
          parsed?.type === 'PLANNER_RESPONSE' &&
          typeof parsed.content === 'string'
        ) {
          const text = parsed.content.trim()
          if (text) {
            lastReply = text.slice(0, 4000)
          }
        }
        if (!lastMessage && Array.isArray(parsed?.tool_calls)) {
          for (let j = parsed.tool_calls.length - 1; j >= 0; j--) {
            const call = parsed.tool_calls[j]
            if (call?.name === 'send_message' && typeof call?.args?.Message === 'string') {
              const msg = call.args.Message.trim()
              if (msg) {
                lastMessage = msg.slice(0, 6000)
                break
              }
            }
          }
        }
        if (lastMessage && lastReply) {
          break
        }
      } catch {
        // 忽略尾部尚未 flush 完整的单行
      }
    }
    return {
      exists: true,
      transcriptPath,
      lastMessage,
      lastReply,
      lastStepIndex
    }
  } catch {
    return {
      exists: false,
      transcriptPath,
      lastMessage: null,
      lastReply: null,
      lastStepIndex: null
    }
  }
}

/**
 * 兜底从父窗口 transcript.jsonl 扫描本窗通过 invoke_subagent 启动的子代理记录。
 */
export function scanSubagentsFromTranscript(parentConvId, opts = {}) {
  const appDataDir = opts.appDataDir ?? getDefaultAppDataDir()
  const transcriptPath = opts.transcriptPath ?? getTranscriptPath(parentConvId, appDataDir)
  if (!transcriptPath || !fs.existsSync(transcriptPath)) {
    return []
  }
  try {
    const raw = fs.readFileSync(transcriptPath, 'utf8')
    const found = new Map()
    const re =
      /"conversationId"\s*:\s*"([0-9a-f-]{36})"[\s\S]{0,240}?"logAbsoluteUri"\s*:\s*"([^"]+transcript\.jsonl)"/gi
    let match = re.exec(raw)
    while (match) {
      const id = match[1]
      if (id && id !== parentConvId && !found.has(id)) {
        found.set(id, {
          conversationId: id,
          parentConversationId: parentConvId,
          logPath: getTranscriptPath(id, appDataDir)
        })
      }
      match = re.exec(raw)
    }
    return [...found.values()]
  } catch {
    return []
  }
}

export function collectHandedOffSubagents(state, currentConvId, appDataDir) {
  const scanned = currentConvId ? scanSubagentsFromTranscript(currentConvId, { appDataDir }) : []
  const merged = new Map()
  for (const item of [...(state.activeSubagents ?? []), ...scanned]) {
    if (!item?.conversationId) {
      continue
    }
    if (item.parentConversationId && currentConvId && item.parentConversationId !== currentConvId) {
      continue
    }
    merged.set(item.conversationId, { ...merged.get(item.conversationId), ...item })
  }
  return [...merged.values()]
}

export async function createNextConversation(payload, env = process.env, fetchImpl = fetch) {
  const lsAddress = env.ANTIGRAVITY_LS_ADDRESS
  const csrfToken = env.ANTIGRAVITY_CSRF_TOKEN
  if (!lsAddress || !csrfToken) {
    throw new Error('缺少 ANTIGRAVITY_LS_ADDRESS 或 ANTIGRAVITY_CSRF_TOKEN，无法自动创建新窗口。')
  }
  const url = `http://${lsAddress}/product.v1.ConversationService/CreateConversation`
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Connect-Protocol-Version': '1',
      'x-antigravity-csrf-token': csrfToken
    },
    body: JSON.stringify(payload)
  })
  const text = await res.text()
  if (!res.ok) {
    throw new Error(`CreateConversation 失败 (HTTP ${res.status}): ${text}`)
  }
  return JSON.parse(text)
}

export async function queryConversationRunState(
  conversationId,
  env = process.env,
  fetchImpl = fetch
) {
  const lsAddress = env.ANTIGRAVITY_LS_ADDRESS
  const csrfToken = env.ANTIGRAVITY_CSRF_TOKEN
  if (!lsAddress || !csrfToken || !conversationId) {
    return { runState: 'UNKNOWN', summary: null }
  }
  try {
    const url = `http://${lsAddress}/product.v1.ConversationService/GetConversation`
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Connect-Protocol-Version': '1',
        'x-antigravity-csrf-token': csrfToken
      },
      body: JSON.stringify({ conversationId })
    })
    if (!res.ok) {
      return { runState: 'UNKNOWN', summary: null }
    }
    const data = await res.json()
    return {
      runState: data?.state?.runState || 'UNKNOWN',
      summary: data?.state?.summary || data?.annotations?.title || null
    }
  } catch {
    return { runState: 'UNKNOWN', summary: null }
  }
}

export async function inspectHandedOffSubagents(opts = {}) {
  const state = readRelayState(opts.statePath, opts.repoRoot)
  const env = opts.env ?? process.env
  const fetchImpl = opts.fetchImpl ?? fetch
  const explicitIds = Array.isArray(opts.ids)
    ? opts.ids.filter(Boolean)
    : typeof opts.id === 'string' && opts.id.trim()
      ? [opts.id.trim()]
      : []

  const candidates = new Map()
  if (explicitIds.length > 0) {
    for (const id of explicitIds) {
      candidates.set(id, { conversationId: id })
    }
  } else {
    for (const item of [...(state.handedOffSubagents ?? []), ...(state.activeSubagents ?? [])]) {
      if (item?.conversationId) {
        candidates.set(item.conversationId, item)
      }
    }
  }

  const results = []
  for (const [id, meta] of candidates.entries()) {
    const live = await queryConversationRunState(id, env, fetchImpl)
    const transcript = readSubagentResultFromTranscript(id, {
      appDataDir: opts.appDataDir,
      transcriptPath: meta?.logPath && fs.existsSync(meta.logPath) ? meta.logPath : undefined
    })
    const finalReport = transcript.lastMessage || transcript.lastReply || null
    results.push({
      conversationId: id,
      role: meta?.role || null,
      typeName: meta?.typeName || null,
      runState: live.runState,
      summary: live.summary,
      hasResult: Boolean(finalReport),
      transcriptPath: transcript.transcriptPath ? path.normalize(transcript.transcriptPath) : null,
      result: finalReport
    })
  }

  return {
    ok: true,
    count: results.length,
    activeDesktopTasks: state.activeDesktopTasks ?? [],
    subagents: results
  }
}
