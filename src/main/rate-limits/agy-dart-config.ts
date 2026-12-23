import { readFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { ContextReadGuardMode } from '../../shared/agent-usage/rate-limits/context-diagnostics-types'
import { pathExists } from '../storage/coco-async-file-io'

export type AgyDartResolvedConfig = {
  dartDir: string
  configPath: string
  dbPath: string
  safetyPath: string
  cliFilterDisabledByConfig: boolean
  readDedupDisabledByConfig: boolean
  watchdogEnvOverride: boolean | null
  watchdogLockedByConfig: boolean
  watchdogConfigDefault: boolean
  inlineCapKb: number
  cutoffKb: number
  readGuardMode: ContextReadGuardMode
  safetyWindowHours: number
  safetyPrecheckLimit: number
}

const DEFAULT_MAX_OUTPUT_BYTES = 8100
const DEFAULT_MAX_READ_BYTES = 46_080
const DEFAULT_SAFETY_WINDOW_HOURS = 5
const DEFAULT_SAFETY_PRECHECK_LIMIT = 4400

function parseEnvBool(raw: string | undefined): boolean | null {
  if (typeof raw !== 'string') {
    return null
  }
  const normalized = raw.trim().toLowerCase()
  if (normalized === '0' || normalized === 'false' || normalized === 'no' || normalized === 'off') {
    return false
  }
  if (normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on') {
    return true
  }
  return null
}

function bytesToKb(bytes: number): number {
  return Math.round((bytes / 1024) * 10) / 10
}

export function parseReadGuardMode(raw: unknown): ContextReadGuardMode | null {
  if (raw === false || raw === 0) {
    return 'off'
  }
  if (typeof raw !== 'string') {
    return null
  }
  const normalized = raw.trim().toLowerCase()
  if (
    normalized === 'soft' ||
    normalized === '2-strike' ||
    normalized === 'warn' ||
    normalized === 'balanced'
  ) {
    return 'soft'
  }
  if (
    normalized === 'strict' ||
    normalized === 'hard' ||
    normalized === 'deny' ||
    normalized === 'block'
  ) {
    return 'strict'
  }
  if (
    normalized === 'off' ||
    normalized === 'disabled' ||
    normalized === 'none' ||
    normalized === '0' ||
    normalized === 'false'
  ) {
    return 'off'
  }
  return null
}

export function parseCutoffKbFromMeta(raw: string | null): number | null {
  if (!raw) {
    return null
  }
  const parsed = Number(raw.trim())
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null
  }
  return parsed >= 1024 ? bytesToKb(parsed) : Math.round(parsed * 10) / 10
}

export async function readAgyDartConfig(dartDirOverride?: string): Promise<AgyDartResolvedConfig> {
  const defaultDir = dartDirOverride ?? path.join(os.homedir(), '.agy-dart')
  // Keep dartDirOverride strictly isolated from host path env vars for deterministic offline tests.
  const configPath = dartDirOverride
    ? path.join(dartDirOverride, 'config.json')
    : process.env.AGY_DART_CONFIG_PATH?.trim() || path.join(defaultDir, 'config.json')

  let cfg: Record<string, unknown> = {}
  try {
    if (await pathExists(configPath)) {
      const parsed: unknown = JSON.parse(await readFile(configPath, 'utf8'))
      if (typeof parsed === 'object' && parsed !== null) {
        cfg = Object.fromEntries(Object.entries(parsed))
      }
    }
  } catch {
    // Keep defaults on malformed optional config.
  }

  let dbPath: string
  let safetyPath: string
  if (dartDirOverride) {
    dbPath = path.join(dartDirOverride, 'context.db')
    safetyPath = path.join(dartDirOverride, 'safety-audit-state.json')
  } else {
    const envDbPath = process.env.AGY_DART_DB_PATH?.trim() || ''
    const cfgDbPath = typeof cfg.dbPath === 'string' ? cfg.dbPath.trim() : ''
    const customDbPath = envDbPath || cfgDbPath
    dbPath = customDbPath || path.join(defaultDir, 'context.db')

    const envSafetyPath = process.env.AGY_DART_SAFETY_STATE_PATH?.trim() || ''
    const cfgSafetyPath = typeof cfg.safetyStatePath === 'string' ? cfg.safetyStatePath.trim() : ''
    safetyPath =
      envSafetyPath ||
      cfgSafetyPath ||
      (customDbPath
        ? path.join(path.dirname(dbPath), 'safety-audit-state.json')
        : path.join(defaultDir, 'safety-audit-state.json'))
  }

  const cliFilterEnv = parseEnvBool(process.env.AGY_DART_CLI_FILTER)
  const readDedupEnv = parseEnvBool(process.env.AGY_DART_READ_DEDUP)
  const watchdogEnvOverride = parseEnvBool(process.env.AGY_DART_STALL_WATCHDOG)
  const readGuardMode: ContextReadGuardMode =
    parseReadGuardMode(process.env.AGY_DART_READ_GUARD_MODE) ??
    parseReadGuardMode(cfg.readGuardMode) ??
    'soft'

  const cliFilterDisabledByConfig = cfg.cliFilter === false || cliFilterEnv === false
  const readDedupDisabledByConfig = cfg.readDedup === false || readDedupEnv === false
  const watchdogLockedByConfig = watchdogEnvOverride !== null
  const watchdogConfigDefault = typeof cfg.stallWatchdog === 'boolean' ? cfg.stallWatchdog : true

  const maxOutputBytes =
    typeof cfg.maxOutputBytes === 'number' &&
    Number.isFinite(cfg.maxOutputBytes) &&
    cfg.maxOutputBytes > 0
      ? cfg.maxOutputBytes
      : DEFAULT_MAX_OUTPUT_BYTES
  const rawMaxReadBytes =
    typeof cfg.maxReadBytes === 'number' &&
    Number.isFinite(cfg.maxReadBytes) &&
    cfg.maxReadBytes > 0
      ? cfg.maxReadBytes
      : typeof cfg.cutoff === 'number' && Number.isFinite(cfg.cutoff) && cfg.cutoff > 0
        ? cfg.cutoff
        : DEFAULT_MAX_READ_BYTES
  const safetyWindowHours =
    typeof cfg.safetyWindowHours === 'number' &&
    Number.isFinite(cfg.safetyWindowHours) &&
    cfg.safetyWindowHours > 0
      ? cfg.safetyWindowHours
      : DEFAULT_SAFETY_WINDOW_HOURS
  const safetyPrecheckLimit =
    typeof cfg.safetyPrecheckLimit === 'number' &&
    Number.isFinite(cfg.safetyPrecheckLimit) &&
    cfg.safetyPrecheckLimit > 0
      ? cfg.safetyPrecheckLimit
      : DEFAULT_SAFETY_PRECHECK_LIMIT

  return {
    dartDir: defaultDir,
    configPath,
    dbPath,
    safetyPath,
    cliFilterDisabledByConfig,
    readDedupDisabledByConfig,
    watchdogEnvOverride,
    watchdogLockedByConfig,
    watchdogConfigDefault,
    inlineCapKb: bytesToKb(maxOutputBytes),
    cutoffKb: bytesToKb(rawMaxReadBytes),
    readGuardMode,
    safetyWindowHours,
    safetyPrecheckLimit
  }
}
