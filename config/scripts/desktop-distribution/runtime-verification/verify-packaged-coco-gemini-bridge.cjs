'use strict'

const { createHash } = require('node:crypto')
const { existsSync, readFileSync } = require('node:fs')
const { isAbsolute, join } = require('node:path')

const EXE_NAME = 'coco-gemini-bridge.exe'
const MANIFEST_NAME = 'coco-gemini-bridge.sha256.json'
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i
const FIX_HINT = 'run node config/scripts/native-build/windows/build-coco-gemini-bridge.mjs'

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

function verifyPackagedCocoGeminiBridge(resourcesDir) {
  const binDir = join(resourcesDir, 'bin')
  const manifestPath = join(binDir, MANIFEST_NAME)
  if (!existsSync(manifestPath)) {
    throw new Error(`Missing packaged Gemini bridge manifest ${manifestPath}; ${FIX_HINT}`)
  }

  let manifest
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch (error) {
    throw new Error(
      `Invalid JSON in packaged Gemini bridge manifest ${manifestPath}: ${error instanceof Error ? error.message : String(error)}; ${FIX_HINT}`
    )
  }

  if (
    typeof manifest !== 'object' ||
    manifest === null ||
    manifest.schemaVersion !== 1 ||
    manifest.binary !== EXE_NAME ||
    typeof manifest.files !== 'object' ||
    manifest.files === null ||
    Array.isArray(manifest.files) ||
    !manifest.files[EXE_NAME]
  ) {
    throw new Error(`Malformed packaged Gemini bridge manifest ${manifestPath}; ${FIX_HINT}`)
  }

  for (const [fileName, expectedHash] of Object.entries(manifest.files)) {
    if (!isSafeFileName(fileName)) {
      throw new Error(`Unsafe file entry "${fileName}" in ${manifestPath}`)
    }
    if (typeof expectedHash !== 'string' || !SHA256_HEX_RE.test(expectedHash.trim())) {
      throw new Error(`Invalid SHA-256 digest for "${fileName}" in ${manifestPath}`)
    }
    const targetPath = join(binDir, fileName)
    if (!existsSync(targetPath)) {
      throw new Error(`Missing packaged Gemini bridge file ${targetPath}; ${FIX_HINT}`)
    }
    const actualHash = createHash('sha256')
      .update(readFileSync(targetPath))
      .digest('hex')
      .toLowerCase()
    if (actualHash !== expectedHash.trim().toLowerCase()) {
      throw new Error(
        `SHA-256 mismatch for packaged Gemini bridge file ${targetPath} (expected ${expectedHash}, got ${actualHash}); ${FIX_HINT}`
      )
    }
  }
}

module.exports = { verifyPackagedCocoGeminiBridge }
