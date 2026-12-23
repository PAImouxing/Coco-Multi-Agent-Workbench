'use strict'

const { createHash } = require('node:crypto')
const { existsSync, readFileSync, statSync } = require('node:fs')
const { isAbsolute, join } = require('node:path')
const {
  PE_MACHINE,
  describePeMachine,
  readPeMachine
} = require('../../native-build/windows/windows-pe-machine.cjs')

const EXE_NAME = 'coco-window-host.exe'
const MANIFEST_NAME = 'integrity.sha256.json'
const GEMINI_MATCH_PATTERN = 'https://gemini.google.com/*'
const REQUIRED_CONTENT_HELPERS = [
  'content-dom.js',
  'content-attachments.js',
  'content-cards.js',
  'content-usage.js'
]
const REQUIRED_CONTENT_SCRIPTS = [...REQUIRED_CONTENT_HELPERS, 'content.js']
const PAGE_FILTER_FIELDS = ['exclude_matches', 'exclude_globs', 'include_globs']
const EXTENSION_FILES = [
  'background.js',
  'content-attachments.js',
  'content-cards.js',
  'content-dom.js',
  'content-usage.js',
  'content.js',
  'manifest.json'
]
const NOTICES_FILE_NAME = 'THIRD-PARTY-NOTICES.txt'
const LEGACY_BRIDGE_FILES = [
  'coco-gemini-bridge.exe',
  'coco-gemini-bridge.sha256.json',
  'Interop.UIAutomationClient.dll'
]
// electron-builder's `Arch` enum values for the Windows slices Coco can package.
const ARCH_BY_ELECTRON_BUILDER_ENUM = { 1: 'x64', 3: 'arm64' }
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i
const FIX_HINT = 'run node config/scripts/native-build/windows/build-coco-window-host.mjs'

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isSafeFileName(fileName) {
  return (
    typeof fileName === 'string' &&
    fileName.length > 0 &&
    fileName.trim() === fileName &&
    !isAbsolute(fileName) &&
    !fileName.includes('..') &&
    !fileName.includes('/') &&
    !fileName.includes('\\') &&
    !fileName.includes('\0')
  )
}

function verifyWindowHostBinaries(binDir, electronBuilderArch) {
  const manifestPath = join(binDir, MANIFEST_NAME)
  if (!existsSync(manifestPath)) {
    throw new Error(`Missing packaged Gemini Web integrity manifest ${manifestPath}; ${FIX_HINT}`)
  }

  let manifest
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch (error) {
    throw new Error(
      `Invalid JSON in packaged Gemini Web integrity manifest ${manifestPath}: ${error instanceof Error ? error.message : String(error)}; ${FIX_HINT}`
    )
  }

  if (
    !isPlainObject(manifest) ||
    manifest.schemaVersion !== 1 ||
    manifest.binary !== EXE_NAME ||
    !isPlainObject(manifest.files) ||
    Object.keys(manifest.files).length === 0 ||
    !Object.hasOwn(manifest.files, EXE_NAME)
  ) {
    throw new Error(`Malformed packaged Gemini Web integrity manifest ${manifestPath}; ${FIX_HINT}`)
  }

  for (const [fileName, expectedHash] of Object.entries(manifest.files)) {
    if (!isSafeFileName(fileName)) {
      throw new Error(`Unsafe file entry "${fileName}" in ${manifestPath}; ${FIX_HINT}`)
    }
    if (typeof expectedHash !== 'string' || !SHA256_HEX_RE.test(expectedHash.trim())) {
      throw new Error(`Invalid SHA-256 digest for "${fileName}" in ${manifestPath}; ${FIX_HINT}`)
    }
    const targetPath = join(binDir, fileName)
    if (!existsSync(targetPath)) {
      throw new Error(`Missing packaged Gemini Web binary file ${targetPath}; ${FIX_HINT}`)
    }
    const actualHash = createHash('sha256')
      .update(readFileSync(targetPath))
      .digest('hex')
      .toLowerCase()
    if (actualHash !== expectedHash.trim().toLowerCase()) {
      throw new Error(
        `SHA-256 mismatch for packaged Gemini Web file ${targetPath} (expected ${expectedHash}, got ${actualHash}); ${FIX_HINT}`
      )
    }
  }

  if (electronBuilderArch !== undefined) {
    const exePath = join(binDir, EXE_NAME)
    const arch = ARCH_BY_ELECTRON_BUILDER_ENUM[electronBuilderArch]
    const machine = readPeMachine(exePath)
    if (arch === undefined || machine !== PE_MACHINE[arch]) {
      throw new Error(
        `Packaged Gemini Web window host ${exePath} for ${arch ?? `arch ${electronBuilderArch}`} has ${describePeMachine(machine)}; ${FIX_HINT}`
      )
    }
  }
}

function getGeminiContentScriptEntryError(scriptEntry, manifestPath) {
  for (const field of PAGE_FILTER_FIELDS) {
    if (
      scriptEntry[field] !== undefined &&
      (!Array.isArray(scriptEntry[field]) || scriptEntry[field].length > 0)
    ) {
      return `Disallowed content_scripts page filter "${field}" in ${manifestPath}; ${FIX_HINT}`
    }
  }

  for (const requiredScript of REQUIRED_CONTENT_SCRIPTS) {
    if (!scriptEntry.js.includes(requiredScript)) {
      return `Missing required Gemini content script "${requiredScript}" in ${manifestPath}; ${FIX_HINT}`
    }
  }

  // content-dom.js underpins the other helpers, and content.js initializes them synchronously.
  const domIndex = scriptEntry.js.indexOf('content-dom.js')
  const mainIndex = scriptEntry.js.indexOf('content.js')
  for (const helper of REQUIRED_CONTENT_HELPERS) {
    const helperIndex = scriptEntry.js.indexOf(helper)
    if (helperIndex >= mainIndex) {
      return `Invalid content_scripts load order in ${manifestPath}: "${helper}" must load before "content.js"; ${FIX_HINT}`
    }
    if (helper !== 'content-dom.js' && domIndex >= helperIndex) {
      return `Invalid content_scripts load order in ${manifestPath}: "content-dom.js" must load before "${helper}"; ${FIX_HINT}`
    }
  }

  return null
}

function verifyExtensionResources(extensionDir) {
  for (const fileName of EXTENSION_FILES) {
    const filePath = join(extensionDir, fileName)
    const stats = existsSync(filePath) ? statSync(filePath) : null
    if (!stats || !stats.isFile() || stats.size === 0) {
      throw new Error(
        `Missing or empty packaged Gemini Web extension file ${filePath}; ${FIX_HINT}`
      )
    }
  }

  const manifestPath = join(extensionDir, 'manifest.json')
  let extManifest
  try {
    extManifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch (error) {
    throw new Error(
      `Invalid JSON in packaged Gemini Web extension manifest ${manifestPath}: ${error instanceof Error ? error.message : String(error)}; ${FIX_HINT}`
    )
  }

  if (
    !isPlainObject(extManifest) ||
    extManifest.manifest_version !== 3 ||
    !isPlainObject(extManifest.background) ||
    extManifest.background.service_worker !== 'background.js'
  ) {
    throw new Error(
      `Invalid MV3 manifest metadata in ${manifestPath} (expected manifest_version=3 and background.service_worker="background.js"); ${FIX_HINT}`
    )
  }

  if (!Array.isArray(extManifest.content_scripts) || extManifest.content_scripts.length === 0) {
    throw new Error(
      `Missing content_scripts in packaged Gemini Web extension manifest ${manifestPath}; ${FIX_HINT}`
    )
  }

  const geminiEntries = []
  for (const scriptEntry of extManifest.content_scripts) {
    if (
      !isPlainObject(scriptEntry) ||
      !Array.isArray(scriptEntry.js) ||
      scriptEntry.js.length === 0
    ) {
      throw new Error(`Malformed content_scripts entry in ${manifestPath}; ${FIX_HINT}`)
    }
    for (const jsFile of scriptEntry.js) {
      if (!isSafeFileName(jsFile)) {
        throw new Error(
          `Unsafe content_scripts js entry "${String(jsFile)}" in ${manifestPath}; ${FIX_HINT}`
        )
      }
      const scriptPath = join(extensionDir, jsFile)
      const scriptStats = existsSync(scriptPath) ? statSync(scriptPath) : null
      if (!scriptStats || !scriptStats.isFile() || scriptStats.size === 0) {
        throw new Error(
          `Missing content_scripts target ${scriptPath} referenced by ${manifestPath}; ${FIX_HINT}`
        )
      }
    }
    if (Array.isArray(scriptEntry.matches) && scriptEntry.matches.includes(GEMINI_MATCH_PATTERN)) {
      geminiEntries.push(scriptEntry)
    }
  }

  if (geminiEntries.length === 0) {
    throw new Error(
      `Missing content_scripts entry matching "${GEMINI_MATCH_PATTERN}" in ${manifestPath}; ${FIX_HINT}`
    )
  }

  let firstEntryError = null
  for (const entry of geminiEntries) {
    const entryError = getGeminiContentScriptEntryError(entry, manifestPath)
    if (entryError === null) {
      return
    }
    if (firstEntryError === null) {
      firstEntryError = entryError
    }
  }
  throw new Error(firstEntryError)
}

function verifyNoticesFile(geminiWebDir) {
  const noticesPath = join(geminiWebDir, NOTICES_FILE_NAME)
  if (!existsSync(noticesPath) || !statSync(noticesPath).isFile()) {
    throw new Error(`Missing packaged Gemini Web notices file ${noticesPath}; ${FIX_HINT}`)
  }
  const content = readFileSync(noticesPath, 'utf8')
  if (content.trim().length === 0) {
    throw new Error(`Empty packaged Gemini Web notices file ${noticesPath}; ${FIX_HINT}`)
  }
}

function assertNoLegacyOrDuplicateArtifacts(resourcesDir) {
  const legacyDirs = [join(resourcesDir, 'bin'), join(resourcesDir, 'gemini-web', 'bin')]
  for (const dir of legacyDirs) {
    for (const legacyFile of LEGACY_BRIDGE_FILES) {
      const legacyPath = join(dir, legacyFile)
      if (existsSync(legacyPath)) {
        throw new Error(
          `Legacy Gemini UIA bridge artifact must not exist at ${legacyPath}; remove retired bridge files and ${FIX_HINT}`
        )
      }
    }
  }

  const duplicateUnpackedDir = join(resourcesDir, 'app.asar.unpacked', 'resources', 'gemini-web')
  if (existsSync(duplicateUnpackedDir)) {
    throw new Error(
      `Duplicate Gemini Web resources found inside app.asar.unpacked at ${duplicateUnpackedDir}; exclude resources/gemini-web from electron-builder files and ${FIX_HINT}`
    )
  }
}

function verifyPackagedCocoGeminiWeb(resourcesDir, electronBuilderArch) {
  const geminiWebDir = join(resourcesDir, 'gemini-web')
  verifyWindowHostBinaries(join(geminiWebDir, 'bin'), electronBuilderArch)
  verifyExtensionResources(join(geminiWebDir, 'extension'))
  verifyNoticesFile(geminiWebDir)
  assertNoLegacyOrDuplicateArtifacts(resourcesDir)
}

module.exports = {
  ARCH_BY_ELECTRON_BUILDER_ENUM,
  EXE_NAME,
  EXTENSION_FILES,
  FIX_HINT,
  GEMINI_MATCH_PATTERN,
  LEGACY_BRIDGE_FILES,
  MANIFEST_NAME,
  NOTICES_FILE_NAME,
  REQUIRED_CONTENT_SCRIPTS,
  verifyPackagedCocoGeminiWeb
}
