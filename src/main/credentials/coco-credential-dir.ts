import { constants } from 'node:fs'
import { copyFile, mkdir, readdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { isErrnoCode, pathExists } from '../storage/coco-async-file-io'

const COCO_CREDENTIAL_DIR_NAME = '.coco'
const LEGACY_ORCA_CREDENTIAL_DIR_NAME = '.orca'
const MIGRATION_MARKER_FILE = '.migrated-from-orca-v1'

/**
 * Exact credential file names migrated read-only from ~/.orca to ~/.coco on first access.
 * In addition, top-level *.enc files in ~/.orca are included to cover createEncryptedApiKeyFileStore
 * providers (minimax, opencode-go, composio, openai-compatible speech, etc.).
 */
const LEGACY_CREDENTIAL_FILES = new Set<string>([
  'bitbucket-credential.json',
  'bitbucket-credential.enc',
  'jira-sites.json',
  'linear-token.enc',
  'linear-viewer.json',
  'linear-workspaces.json',
  'minimax-session-cookie.enc',
  'openai-speech-token.enc',
  'zcode-plan-api-key.enc'
])

/** Exact credential subdirectories migrated read-only from ~/.orca to ~/.coco on first access. */
const LEGACY_CREDENTIAL_DIRS: readonly string[] = [
  'jira-tokens',
  'linear-tokens',
  'google',
  'bot-tool-credentials'
]

const migratedHomesInProcess = new Set<string>()
const inFlightMigrations = new Map<string, Promise<string>>()

export function resetCocoCredentialMigrationCacheForTests(): void {
  migratedHomesInProcess.clear()
  inFlightMigrations.clear()
}

async function copyFileIfAbsent(srcFile: string, dstFile: string): Promise<boolean> {
  if (await pathExists(dstFile)) {
    return true
  }
  try {
    await copyFile(srcFile, dstFile, constants.COPYFILE_EXCL)
    return true
  } catch (error) {
    if (isErrnoCode(error, 'EEXIST')) {
      return true
    }
    console.warn(`[coco-credentials] failed to copy legacy credential ${srcFile}:`, error)
    return false
  }
}

async function copyDirReadOnly(srcDir: string, dstDir: string): Promise<boolean> {
  let allSucceeded = true
  let entries
  try {
    entries = await readdir(srcDir, { withFileTypes: true })
  } catch (error) {
    console.warn(`[coco-credentials] failed to read legacy credential dir ${srcDir}:`, error)
    return false
  }
  try {
    await mkdir(dstDir, { recursive: true })
  } catch (error) {
    console.warn(`[coco-credentials] failed to create target credential dir ${dstDir}:`, error)
    return false
  }
  for (const entry of entries) {
    if (entry.isSymbolicLink()) {
      continue
    }
    const srcPath = join(srcDir, entry.name)
    const dstPath = join(dstDir, entry.name)
    if (entry.isDirectory()) {
      if (!(await copyDirReadOnly(srcPath, dstPath))) {
        allSucceeded = false
      }
    } else if (entry.isFile()) {
      if (!(await copyFileIfAbsent(srcPath, dstPath))) {
        allSucceeded = false
      }
    }
  }
  return allSucceeded
}

/**
 * Pure path resolver for Coco's isolated credential root (`~/.coco`).
 * Kept synchronous with zero filesystem I/O so path-only callers stay non-blocking;
 * one-time read-only legacy migration runs asynchronously via `ensureCocoCredentialDirMigrated`.
 */
export function getCocoCredentialDir(homeDir: string = homedir()): string {
  return join(homeDir, COCO_CREDENTIAL_DIR_NAME)
}

async function runCredentialDirMigration(homeDir: string): Promise<string> {
  const cocoDir = getCocoCredentialDir(homeDir)
  if (migratedHomesInProcess.has(homeDir)) {
    return cocoDir
  }

  const legacyDir = join(homeDir, LEGACY_ORCA_CREDENTIAL_DIR_NAME)
  const markerPath = join(cocoDir, MIGRATION_MARKER_FILE)

  if (await pathExists(markerPath)) {
    migratedHomesInProcess.add(homeDir)
    return cocoDir
  }

  if (!(await pathExists(legacyDir))) {
    return cocoDir
  }

  let legacyEntries
  try {
    legacyEntries = await readdir(legacyDir, { withFileTypes: true })
  } catch (error) {
    console.warn(`[coco-credentials] failed to inspect legacy dir ${legacyDir}:`, error)
    return cocoDir
  }

  const candidateFiles = legacyEntries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => LEGACY_CREDENTIAL_FILES.has(name) || name.endsWith('.enc'))

  const candidateDirs = LEGACY_CREDENTIAL_DIRS.filter((name) =>
    legacyEntries.some((entry) => entry.isDirectory() && entry.name === name)
  )

  if (candidateFiles.length === 0 && candidateDirs.length === 0) {
    return cocoDir
  }

  try {
    await mkdir(cocoDir, { recursive: true })
  } catch (error) {
    console.warn(`[coco-credentials] failed to create ${cocoDir}:`, error)
    return cocoDir
  }

  let allSucceeded = true
  for (const fileName of candidateFiles) {
    if (!(await copyFileIfAbsent(join(legacyDir, fileName), join(cocoDir, fileName)))) {
      allSucceeded = false
    }
  }
  for (const dirName of candidateDirs) {
    if (!(await copyDirReadOnly(join(legacyDir, dirName), join(cocoDir, dirName)))) {
      allSucceeded = false
    }
  }

  if (allSucceeded) {
    try {
      await writeFile(
        markerPath,
        `${JSON.stringify({ version: 1, migratedAt: new Date().toISOString() })}\n`,
        'utf8'
      )
      migratedHomesInProcess.add(homeDir)
    } catch (error) {
      console.warn(`[coco-credentials] failed to write migration marker ${markerPath}:`, error)
    }
  }

  return cocoDir
}

/**
 * Performs a one-time, read-only, non-destructive async copy of allowlisted legacy credential
 * files from `~/.orca` to `~/.coco` with single-flight deduplication per home directory.
 *
 * Safety invariants:
 * - Never deletes, renames, or modifies any file inside `~/.orca`.
 * - Never overwrites an existing credential file in `~/.coco`.
 * - Only copies allowlisted credential files/subdirectories (never `~/.orca/agent-hooks` etc.).
 */
export function ensureCocoCredentialDirMigrated(homeDir: string = homedir()): Promise<string> {
  if (migratedHomesInProcess.has(homeDir)) {
    return Promise.resolve(getCocoCredentialDir(homeDir))
  }
  const existing = inFlightMigrations.get(homeDir)
  if (existing) {
    return existing
  }
  const pending = runCredentialDirMigration(homeDir).finally(() => {
    if (inFlightMigrations.get(homeDir) === pending) {
      inFlightMigrations.delete(homeDir)
    }
  })
  inFlightMigrations.set(homeDir, pending)
  return pending
}
