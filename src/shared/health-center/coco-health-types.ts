export type CocoHealthStatus = 'pass' | 'warn' | 'fail'

export type CocoHealthCategory = 'agents' | 'network' | 'environment' | 'team'

export type CocoHealthFixAction =
  | { kind: 'clean-legacy-skill'; label: string }
  | { kind: 'copy-command'; label: string; command: string }
  | { kind: 'open-team-settings'; label: string }
  | { kind: 'recheck'; label: string }

export type CocoHealthCheckItem = {
  id: string
  category: CocoHealthCategory
  status: CocoHealthStatus
  title: string
  summary: string
  remediation?: string
  fixAction?: CocoHealthFixAction
}

export type CocoHealthReport = {
  checkedAt: number
  projectDir: string | null
  overallStatus: CocoHealthStatus
  summaryCounts: {
    pass: number
    warn: number
    fail: number
  }
  items: CocoHealthCheckItem[]
}

export type CocoHealthCheckOptions = {
  projectDir?: string | null
}

export function sanitizeDiagnosticText(raw: string): string {
  return raw
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, '$1[REDACTED]')
    .replace(/\b(gh[pousr]_[A-Za-z0-9_]{12,})\b/g, '[REDACTED]')
    .replace(/\b(sk-[A-Za-z0-9_-]{12,})\b/g, '[REDACTED]')
    .replace(/(https?:\/\/[^/\s:@]+):([^/\s@]+)@/gi, '$1:[REDACTED]@')
}

export function formatSanitizedHealthReport(report: CocoHealthReport): string {
  const lines = [
    `# Coco 环境体检诊断报告（已自动脱敏）`,
    `- 体检时间：${new Date(report.checkedAt).toISOString()}`,
    `- 总体状态：${report.overallStatus.toUpperCase()}（通过 ${report.summaryCounts.pass} / 告警 ${report.summaryCounts.warn} / 失败 ${report.summaryCounts.fail}）`,
    `- 检测目录：${report.projectDir ?? '用户主目录'}`,
    '',
    '## 明细'
  ]
  for (const item of report.items) {
    lines.push(
      `- [${item.status.toUpperCase()}] (${item.category}) ${sanitizeDiagnosticText(item.title)}：${sanitizeDiagnosticText(item.summary)}`
    )
    if (item.remediation) {
      lines.push(`  - 建议：${sanitizeDiagnosticText(item.remediation)}`)
    }
  }
  return lines.join('\n')
}
