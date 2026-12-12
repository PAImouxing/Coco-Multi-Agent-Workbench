import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { sanitizeTaskSummaryText } from '../../shared/task-center/task-center-derivation'
import type {
  TaskCenterStoreFile,
  TaskEvidenceItem,
  TaskVersionStamp
} from '../../shared/task-center/task-center-types'

export function createShortTaskId(): string {
  const num = Math.floor(100 + Math.random() * 900)
  const suffix = randomUUID().slice(0, 4).toUpperCase()
  return `T-${num}-${suffix}`
}

export function nextVersionLabel(prev: TaskVersionStamp | null | undefined): string {
  const match = /^v(\d+)$/i.exec((prev?.versionLabel ?? '').trim())
  return match ? `v${Number.parseInt(match[1], 10) + 1}` : 'v1'
}

export function sanitizeEvidenceItem(raw: TaskEvidenceItem): TaskEvidenceItem {
  return {
    ...raw,
    title: sanitizeTaskSummaryText(raw.title, 120) || '执行记录',
    detail: sanitizeTaskSummaryText(raw.detail, 220),
    refId: sanitizeTaskSummaryText(raw.refId, 64) || '—',
    summaryLines: raw.summaryLines
      .map((line) => sanitizeTaskSummaryText(line, 240))
      .filter(Boolean)
      .slice(0, 12)
  }
}

function isTaskCenterStoreFile(value: unknown): value is TaskCenterStoreFile {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const schemaVersion = Reflect.get(value, 'schemaVersion')
  const tasks = Reflect.get(value, 'tasks')
  return schemaVersion === 1 && Array.isArray(tasks)
}

export async function readTaskCenterStoreFile(filePath: string): Promise<TaskCenterStoreFile> {
  try {
    const content = await readFile(filePath, 'utf8')
    const parsed: unknown = JSON.parse(content)
    if (isTaskCenterStoreFile(parsed)) {
      return { schemaVersion: 1, tasks: parsed.tasks }
    }
    return { schemaVersion: 1, tasks: [] }
  } catch {
    return { schemaVersion: 1, tasks: [] }
  }
}

export async function writeTaskCenterStoreFileAtomic(
  filePath: string,
  data: TaskCenterStoreFile
): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  const serialized = `${JSON.stringify(data, null, 2)}\n`
  const tempPath = `${filePath}.${randomUUID().slice(0, 8)}.tmp`
  await writeFile(tempPath, serialized, 'utf8')
  try {
    await rename(tempPath, filePath)
  } catch {
    // Windows antivirus or brief handle locks may fail rename; fall back cleanly.
    await new Promise((r) => setTimeout(r, 50))
    try {
      await rename(tempPath, filePath)
    } catch {
      await writeFile(filePath, serialized, 'utf8')
      await rm(tempPath, { force: true }).catch(() => {})
    }
  }
}
