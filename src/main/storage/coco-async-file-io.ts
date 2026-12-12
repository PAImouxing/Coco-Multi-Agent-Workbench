import { randomUUID } from 'node:crypto'
import { access, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const RETRYABLE_RENAME_CODES = new Set(['EPERM', 'EBUSY', 'EACCES'])
const RENAME_RETRY_DELAYS_MS = [20, 40, 80, 160] as const

const pendingWriteQueues = new Map<string, Promise<void>>()

function normalizeLockKey(filePath: string): string {
  const absolute = resolve(filePath)
  return process.platform === 'win32' ? absolute.toLowerCase() : absolute
}

export function isErrnoCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as NodeJS.ErrnoException).code === code
  )
}

export async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

/**
 * Serializes async file mutations targeting the same path so concurrent writes
 * cannot interleave read-modify-write cycles or race on rename.
 */
export function enqueuePathWrite<T>(filePath: string, task: () => Promise<T>): Promise<T> {
  const key = normalizeLockKey(filePath)
  const previous = pendingWriteQueues.get(key) ?? Promise.resolve()

  const run = previous.then(task, task)
  const settled = run.then(
    () => undefined,
    () => undefined
  )
  pendingWriteQueues.set(key, settled)

  void settled.finally(() => {
    if (pendingWriteQueues.get(key) === settled) {
      pendingWriteQueues.delete(key)
    }
  })

  return run
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolveTimer) => setTimeout(resolveTimer, ms))
}

async function renameWithWindowsRetry(srcPath: string, dstPath: string): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(srcPath, dstPath)
      return
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code
      const delay = RENAME_RETRY_DELAYS_MS[attempt]
      if (!code || !RETRYABLE_RENAME_CODES.has(code) || delay === undefined) {
        throw error
      }
      await sleep(delay)
    }
  }
}

/**
 * Atomically writes a file via a unique sibling temp file + rename, avoiding
 * cross-writer `.tmp` collisions and transient Windows AV/index rename locks.
 */
export async function atomicWriteFile(
  filePath: string,
  content: string | Uint8Array,
  options?: { mode?: number }
): Promise<void> {
  const targetDir = dirname(filePath)
  await mkdir(targetDir, { recursive: true })
  const tempPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`
  try {
    await writeFile(tempPath, content, options?.mode ? { mode: options.mode } : undefined)
    await renameWithWindowsRetry(tempPath, filePath)
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined)
    throw error
  }
}
