import { constants, copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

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

export function resetCocoCredentialMigrationCacheForTests(): void {
  migratedHomesInProcess.clear()
}

function copyFileIfAbsent(srcFile: string, dstFile: string): boolean {
  if (existsSync(dstFile)) {
    return true
  }
  try {
    copyFileSync(srcFile, dstFile, constants.COPYFILE_EXCL)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      return true
    }
    console.warn(`[coco-credentials] failed to copy legacy credential ${srcFile}:`, error)
    return false
  }
}

function copyDirReadOnly(srcDir: string, dstDir: string): boolean {
  let allSucceeded = true
  let entries
  try {
    entries = readdirSync(srcDir, { withFileTypes: true })
  } catch (error) {
    console.warn(`[coco-credentials] failed to read legacy credential dir ${srcDir}:`, error)
    return false
  }
  try {
    mkdirSync(dstDir, { recursive: true })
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
      if (!copyDirReadOnly(srcPath, dstPath)) {
        allSucceeded = false
      }
    } else if (entry.isFile()) {
      if (!copyFileIfAbsent(srcPath, dstPath)) {
        allSucceeded = false
      }
    }
  }
  return allSucceeded
}

/**
 * Returns Coco's isolated credential root (`~/.coco`) and performs a one-time, read-only,
 * non-destructive copy of legacy credential files from `~/.orca` if present.
 *
 * Safety invariants:
 * - Never deletes, renames, or modifies any file inside `~/.orca`.
 * - Never overwrites an existing credential file in `~/.coco`.
 * - Only copies allowlisted credential files/subdirectories (never `~/.orca/agent-hooks` etc.).
 */
export function getCocoCredentialDir(homeDir: string = homedir()): string {
  const cocoDir = join(homeDir, COCO_CREDENTIAL_DIR_NAME)
  if (migratedHomesInProcess.has(homeDir)) {
    return cocoDir
  }

  const legacyDir = join(homeDir, LEGACY_ORCA_CREDENTIAL_DIR_NAME)
  const markerPath = join(cocoDir, MIGRATION_MARKER_FILE)

  if (existsSync(markerPath)) {
    migratedHomesInProcess.add(homeDir)
    return cocoDir
  }

  if (!existsSync(legacyDir)) {
    return cocoDir
  }

  let legacyEntries
  try {
    legacyEntries = readdirSync(legacyDir, { withFileTypes: true })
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
    mkdirSync(cocoDir, { recursive: true })
  } catch (error) {
    console.warn(`[coco-credentials] failed to create ${cocoDir}:`, error)
    return cocoDir
  }

  let allSucceeded = true
  for (const fileName of candidateFiles) {
    if (!copyFileIfAbsent(join(legacyDir, fileName), join(cocoDir, fileName))) {
      allSucceeded = false
    }
  }
  for (const dirName of candidateDirs) {
    if (!copyDirReadOnly(join(legacyDir, dirName), join(cocoDir, dirName))) {
      allSucceeded = false
    }
  }

  if (allSucceeded) {
    try {
      writeFileSync(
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
