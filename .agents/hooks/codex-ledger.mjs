import fs from 'node:fs'
import path from 'node:path'

const __filename = import.meta.filename
const __dirname = import.meta.dirname
export const CODEX_LEDGER_PATH = path.join(__dirname, '.codex-ledger.jsonl')

export function classifyCodexTask(cmd) {
  const s = String(cmd || '')
  if (/(?:增量复审|复审|rereview)/i.test(s)) {
    return 'rereview'
  }
  if (/(?:\breview\b|审阅|审一下|评审|审\s*diff|git\s+diff)/i.test(s)) {
    return 'review'
  }
  if (/(?:评估|估算|账单|额度)/i.test(s)) {
    return 'eval'
  }
  if (/(?:方案|调研|设计|规划|plan)/i.test(s)) {
    return 'plan'
  }
  return 'other'
}

export function parseCodexMeta(cmd) {
  const s = String(cmd || '')
  const modelMatch = s.match(/(?:^|\s)(?:-m|--model)\s+["']?([^\s"']+)["']?/)
  const effortMatch = s.match(
    /(?:model_reasoning_effort\s*=\s*|--reasoning-effort\s+)["']?([a-zA-Z0-9_-]+)["']?/
  )
  return {
    model: modelMatch ? modelMatch[1] : 'default',
    effort: effortMatch ? effortMatch[1] : 'default',
    ephemeral: /--ephemeral\b/.test(s),
    category: classifyCodexTask(s)
  }
}

function collectOutputStrings(value, bucket, depth = 0) {
  if (depth > 4 || value == null) {
    return
  }
  if (typeof value === 'string') {
    if (value.trim()) {
      bucket.push(value)
    }
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectOutputStrings(item, bucket, depth + 1)
    }
    return
  }
  if (typeof value === 'object') {
    for (const key of [
      'result',
      'output',
      'stdout',
      'stderr',
      'toolResult',
      'content',
      'text',
      'message'
    ]) {
      if (key in value) {
        collectOutputStrings(value[key], bucket, depth + 1)
      }
    }
  }
}

export function extractCodexTokensUsed(payloadOrText) {
  const chunks = []
  collectOutputStrings(payloadOrText, chunks)
  const combined = chunks.join('\n')
  if (!combined) {
    return null
  }
  const patterns = [
    /tokens\s+used\s*[:\r\n]+\s*([0-9][0-9,]*)/i,
    /"total_tokens"\s*:\s*([0-9]+)/i,
    /\btotal[_\s]tokens\s*[:=]\s*([0-9][0-9,]*)/i,
    /\btokens[_\s]used\s*[:=]\s*([0-9][0-9,]*)/i
  ]
  for (const re of patterns) {
    const m = combined.match(re)
    if (m) {
      const n = Number(m[1].replace(/,/g, ''))
      if (Number.isFinite(n) && n >= 0) {
        return n
      }
    }
  }
  const inputMatch = combined.match(/"input_tokens"\s*:\s*([0-9]+)/i)
  const outputMatch = combined.match(/"output_tokens"\s*:\s*([0-9]+)/i)
  if (inputMatch && outputMatch) {
    const total = Number(inputMatch[1]) + Number(outputMatch[1])
    if (Number.isFinite(total) && total >= 0) {
      return total
    }
  }
  return null
}

export function appendCodexLedgerEntry(entry, ledgerPath = CODEX_LEDGER_PATH) {
  try {
    fs.mkdirSync(path.dirname(ledgerPath), { recursive: true })
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      ...entry
    })
    fs.appendFileSync(ledgerPath, `${line}\n`, 'utf8')
    return true
  } catch {
    return false
  }
}

export function summarizeCodexLedger(ledgerPath = CODEX_LEDGER_PATH, days = 7) {
  if (!fs.existsSync(ledgerPath)) {
    return {
      totalCalls: 0,
      reviewCalls: 0,
      rereviewCalls: 0,
      byCategory: {},
      byModel: {},
      okCount: 0,
      failCount: 0,
      totalTokensUsed: 0
    }
  }
  const cutoff = Date.now() - days * 86_400_000
  const lines = fs.readFileSync(ledgerPath, 'utf8').split(/\r?\n/).filter(Boolean)
  const summary = {
    totalCalls: 0,
    reviewCalls: 0,
    rereviewCalls: 0,
    byCategory: {},
    byModel: {},
    okCount: 0,
    failCount: 0,
    totalTokensUsed: 0
  }
  for (const line of lines) {
    try {
      const o = JSON.parse(line)
      const t = Date.parse(o.ts || '')
      if (Number.isFinite(t) && t < cutoff) {
        continue
      }
      summary.totalCalls++
      const cat = o.category || 'other'
      summary.byCategory[cat] = (summary.byCategory[cat] || 0) + 1
      if (cat === 'review') {
        summary.reviewCalls++
      }
      if (cat === 'rereview') {
        summary.rereviewCalls++
      }
      const m = `${o.model || 'default'}/${o.effort || 'default'}`
      summary.byModel[m] = (summary.byModel[m] || 0) + 1
      if (o.ok === false) {
        summary.failCount++
      } else {
        summary.okCount++
      }
      if (Number.isFinite(Number(o.tokensUsed))) {
        summary.totalTokensUsed += Number(o.tokensUsed)
      }
    } catch {
      // skip malformed line
    }
  }
  return summary
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const sub = process.argv[2] || 'summary'
  if (sub === 'summary') {
    const days = Number(process.argv[3] || 7)
    console.log(
      JSON.stringify(
        summarizeCodexLedger(CODEX_LEDGER_PATH, Number.isFinite(days) ? days : 7),
        null,
        2
      )
    )
  } else {
    console.error('用法：node .agents/hooks/codex-ledger.mjs summary [days]')
    process.exit(1)
  }
}
