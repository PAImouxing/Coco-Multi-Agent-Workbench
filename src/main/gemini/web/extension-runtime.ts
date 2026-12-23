import { cp, mkdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicWriteFile } from '../../storage/coco-async-file-io'

export const GEMINI_WEB_PROTOCOL_VERSION = 1
export const DEFAULT_HEARTBEAT_INTERVAL_MS = 20_000
export const DEFAULT_IDLE_TTL_MS = 5 * 60 * 1000

export type ExtensionBootstrapConfig = {
  port: number
  token: string
  protocolVersion: number
  heartbeatIntervalMs: number
}

export type PrepareExtensionRuntimeDirOptions = {
  port: number
  token: string
  protocolVersion?: number
  heartbeatIntervalMs?: number
  probeOrigins?: readonly string[]
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function mergeUniqueStrings(existing: unknown, additions: readonly string[]): string[] {
  const base = Array.isArray(existing)
    ? existing.filter((item): item is string => typeof item === 'string')
    : []
  const seen = new Set(base)
  for (const item of additions) {
    if (item && !seen.has(item)) {
      seen.add(item)
      base.push(item)
    }
  }
  return base
}

/**
 * Copies the read-only MV3 extension into a writable runtime directory and writes bootstrap.json.
 * Appends probeOrigins only to the writable copy's manifest.json; never touches sourceExtDir.
 */
export async function prepareExtensionRuntimeDir(
  sourceExtDir: string,
  targetDir: string,
  options: PrepareExtensionRuntimeDirOptions
): Promise<{ runtimeDir: string; bootstrapPath: string; manifestPath: string }> {
  await rm(targetDir, { recursive: true, force: true })
  await mkdir(targetDir, { recursive: true })
  await cp(sourceExtDir, targetDir, { recursive: true })

  const bootstrap: ExtensionBootstrapConfig = {
    port: options.port,
    token: options.token,
    protocolVersion: options.protocolVersion ?? GEMINI_WEB_PROTOCOL_VERSION,
    heartbeatIntervalMs: options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS
  }
  const bootstrapPath = join(targetDir, 'bootstrap.json')
  await atomicWriteFile(bootstrapPath, `${JSON.stringify(bootstrap, null, 2)}\n`, { mode: 0o600 })

  const manifestPath = join(targetDir, 'manifest.json')
  if (options.probeOrigins && options.probeOrigins.length > 0) {
    const parsed: unknown = JSON.parse(await readFile(manifestPath, 'utf8'))
    if (!isPlainRecord(parsed)) {
      throw new Error('Invalid extension manifest.json')
    }
    parsed.host_permissions = mergeUniqueStrings(parsed.host_permissions, options.probeOrigins)
    if (Array.isArray(parsed.content_scripts) && isPlainRecord(parsed.content_scripts[0])) {
      parsed.content_scripts[0].matches = mergeUniqueStrings(
        parsed.content_scripts[0].matches,
        options.probeOrigins
      )
    }
    await atomicWriteFile(manifestPath, `${JSON.stringify(parsed, null, 2)}\n`)
  }

  return { runtimeDir: targetDir, bootstrapPath, manifestPath }
}
