import { mkdir, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import {
  openLocalRegularFile,
  readLocalFileBounded
} from '../filesystem/local-file-io/local-regular-file-read'
import {
  ANTIGRAVITY_ORCHESTRATOR_SETTING_KEYS,
  sanitizeAntigravityOrchestratorPatch,
  sanitizeAntigravityOrchestratorSettings,
  type AntigravityOrchestratorFieldConflict,
  type AntigravityOrchestratorSettings,
  type AntigravityOrchestratorSettingsPatch,
  type AntigravityOrchestratorSettingsSnapshot,
  type AntigravityOrchestratorSettingsUpdateOptions
} from '../../shared/agent-accounts/antigravity/antigravity-orchestrator-settings'

export const ANTIGRAVITY_SETTINGS_MAX_BYTES = 1024 * 1024

const orchestratorWriteQueueByPath = new Map<string, Promise<void>>()

export function antigravityCliSettingsPath(homePath: string): string {
  return join(homePath, '.gemini', 'antigravity-cli', 'settings.json')
}

export function isPlainJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export async function readBoundedAntigravitySettingsFile(filePath: string): Promise<string | null> {
  const opened = await openLocalRegularFile(filePath).catch(() => null)
  if (!opened) {
    return null
  }
  try {
    const { handle, stats } = opened
    if (stats.size > ANTIGRAVITY_SETTINGS_MAX_BYTES) {
      return null
    }
    const buffer = await readLocalFileBounded(handle, ANTIGRAVITY_SETTINGS_MAX_BYTES, stats.size)
    return buffer.toString('utf8')
  } catch {
    return null
  } finally {
    await opened.handle.close().catch(() => undefined)
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await stat(filePath)
    return true
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return false
    }
    return true
  }
}

function normalizeWriteQueueKey(settingsPath: string): string {
  const resolved = resolve(settingsPath)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

async function runSerializedOrchestratorWrite<T>(
  settingsPath: string,
  task: () => Promise<T>
): Promise<T> {
  const queueKey = normalizeWriteQueueKey(settingsPath)
  const previous = orchestratorWriteQueueByPath.get(queueKey) ?? Promise.resolve()
  let release!: () => void
  const current = new Promise<void>((resolveRelease) => {
    release = resolveRelease
  })
  const tail = previous.then(() => current)
  orchestratorWriteQueueByPath.set(queueKey, tail)
  await previous
  try {
    return await task()
  } finally {
    release()
    if (orchestratorWriteQueueByPath.get(queueKey) === tail) {
      orchestratorWriteQueueByPath.delete(queueKey)
    }
  }
}

function hasMalformedOrchestratorNode(root: Record<string, unknown>): boolean {
  return (
    Object.hasOwn(root, 'orchestrator') &&
    root.orchestrator !== undefined &&
    !isPlainJsonObject(root.orchestrator)
  )
}

/** Reads only the `orchestrator` subtree from `~/.gemini/antigravity-cli/settings.json`. */
export async function readAntigravityOrchestratorSettings(
  homePath: string
): Promise<AntigravityOrchestratorSettingsSnapshot> {
  const settingsPath = antigravityCliSettingsPath(homePath)
  const exists = await fileExists(settingsPath)
  if (!exists) {
    return { settingsPath, exists: false, orchestrator: {} }
  }
  const text = await readBoundedAntigravitySettingsFile(settingsPath)
  if (text === null) {
    return { settingsPath, exists: true, orchestrator: {}, malformed: true }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    return { settingsPath, exists: true, orchestrator: {}, malformed: true }
  }
  if (!isPlainJsonObject(parsed) || hasMalformedOrchestratorNode(parsed)) {
    return { settingsPath, exists: true, orchestrator: {}, malformed: true }
  }
  return {
    settingsPath,
    exists: true,
    orchestrator: sanitizeAntigravityOrchestratorSettings(parsed.orchestrator)
  }
}

function detectOrchestratorFieldConflicts(
  cleanPatch: AntigravityOrchestratorSettingsPatch,
  base: AntigravityOrchestratorSettings,
  current: AntigravityOrchestratorSettings
): AntigravityOrchestratorFieldConflict[] {
  const conflicts: AntigravityOrchestratorFieldConflict[] = []
  for (const key of ANTIGRAVITY_ORCHESTRATOR_SETTING_KEYS) {
    if (!Object.hasOwn(cleanPatch, key)) {
      continue
    }
    const baseValue = base[key]
    const diskValue = current[key]
    const attemptedValue = cleanPatch[key]
    const nextValue = attemptedValue === null ? undefined : attemptedValue
    if (diskValue !== baseValue && diskValue !== nextValue) {
      conflicts.push({
        field: key,
        ...(baseValue !== undefined ? { baseValue } : {}),
        ...(diskValue !== undefined ? { diskValue } : {}),
        attemptedValue
      })
    }
  }
  return conflicts
}

function applySparseOrchestratorPatch(
  existingOrchestrator: Record<string, unknown>,
  cleanPatch: AntigravityOrchestratorSettingsPatch
): { nextOrchestrator: Record<string, unknown>; changed: boolean } {
  const nextOrchestrator: Record<string, unknown> = { ...existingOrchestrator }
  let changed = false
  for (const key of ANTIGRAVITY_ORCHESTRATOR_SETTING_KEYS) {
    if (!Object.hasOwn(cleanPatch, key)) {
      continue
    }
    const nextValue = cleanPatch[key]
    if (nextValue === null) {
      if (Object.hasOwn(nextOrchestrator, key)) {
        delete nextOrchestrator[key]
        changed = true
      }
      continue
    }
    if (nextValue !== undefined && nextOrchestrator[key] !== nextValue) {
      nextOrchestrator[key] = nextValue
      changed = true
    }
  }
  return { nextOrchestrator, changed }
}

/** Sparsely updates only `orchestrator.*` keys while preserving every unrelated key in `settings.json`, serialized per path. */
export async function updateAntigravityOrchestratorSettings(
  homePath: string,
  patch: AntigravityOrchestratorSettingsPatch,
  options?: AntigravityOrchestratorSettingsUpdateOptions
): Promise<AntigravityOrchestratorSettingsSnapshot> {
  const settingsPath = antigravityCliSettingsPath(homePath)
  const cleanPatch = sanitizeAntigravityOrchestratorPatch(patch)

  return runSerializedOrchestratorWrite(settingsPath, async () => {
    const exists = await fileExists(settingsPath)
    let root: Record<string, unknown> = {}

    if (exists) {
      const text = await readBoundedAntigravitySettingsFile(settingsPath)
      if (text === null) {
        throw new Error('无法读取或文件超过大小上限，已拒绝覆写 Antigravity 配置文件。')
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(text.replace(/^\uFEFF/, ''))
      } catch {
        throw new Error('现有 Antigravity settings.json 格式损坏，已中止写入以保护原有配置。')
      }
      if (!isPlainJsonObject(parsed)) {
        throw new Error('现有 Antigravity settings.json 根节点不是 JSON 对象，已中止写入。')
      }
      if (hasMalformedOrchestratorNode(parsed)) {
        throw new Error(
          '现有 Antigravity settings.json 中的 orchestrator 节点格式异常，已中止写入以保护原有配置。'
        )
      }
      root = { ...parsed }
    }

    const existingOrchestrator = isPlainJsonObject(root.orchestrator) ? root.orchestrator : {}
    const currentSanitized = sanitizeAntigravityOrchestratorSettings(existingOrchestrator)

    if (options?.base && options.force !== true) {
      const conflicts = detectOrchestratorFieldConflicts(cleanPatch, options.base, currentSanitized)
      if (conflicts.length > 0) {
        return {
          settingsPath,
          exists,
          orchestrator: currentSanitized,
          conflicts
        }
      }
    }

    const { nextOrchestrator, changed } = applySparseOrchestratorPatch(
      existingOrchestrator,
      cleanPatch
    )
    if (!changed) {
      return {
        settingsPath,
        exists,
        orchestrator: currentSanitized
      }
    }

    if (!exists) {
      await mkdir(dirname(settingsPath), { recursive: true })
    }

    const nextRoot: Record<string, unknown> = { ...root }
    if (Object.keys(nextOrchestrator).length === 0) {
      delete nextRoot.orchestrator
    } else {
      nextRoot.orchestrator = nextOrchestrator
    }

    const payload = `${JSON.stringify(nextRoot, null, 2)}\n`
    const tempPath = join(
      dirname(settingsPath),
      `settings.json.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
    )
    try {
      await writeFile(tempPath, payload, 'utf8')
      await rename(tempPath, settingsPath)
    } catch (error) {
      await unlink(tempPath).catch(() => undefined)
      throw error
    }

    return {
      settingsPath,
      exists: true,
      orchestrator: sanitizeAntigravityOrchestratorSettings(nextOrchestrator)
    }
  })
}
