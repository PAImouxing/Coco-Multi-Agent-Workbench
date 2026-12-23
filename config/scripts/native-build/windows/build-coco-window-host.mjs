#!/usr/bin/env node

import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { compileWindowsRustExecutable } from './windows-rust-executable-build.mjs'

const BIN_NAME = 'coco-window-host'
const EXE_NAME = `${BIN_NAME}.exe`
const INTEGRITY_MANIFEST_NAME = 'integrity.sha256.json'

function readArg(name) {
  const index = process.argv.indexOf(name)
  return index !== -1 ? process.argv[index + 1] : undefined
}

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex').toLowerCase()
}

export function buildCocoWindowHost(options = {}) {
  const repoRoot = options.repoRoot ?? resolve(import.meta.dirname, '../../../..')
  const iconPath = join(repoRoot, 'resources', 'build', 'icon.ico')
  const crateRoot = join(repoRoot, 'native', 'coco-window-host')
  const outputPath = options.outputPath ?? join(crateRoot, '.build', EXE_NAME)

  compileWindowsRustExecutable({
    repoRoot,
    crateRoot,
    binName: BIN_NAME,
    label: 'Coco window host',
    fingerprintInputs: [
      iconPath,
      join(repoRoot, 'config/scripts/native-build/windows/build-coco-window-host.mjs')
    ],
    arch: options.arch ?? process.arch,
    outputPath,
    buildEnv: (version) => ({
      COCO_WINDOW_HOST_BUILD_VERSION: version,
      COCO_WINDOW_HOST_BUILD_ICON: iconPath
    })
  })

  // Write integrity manifest beside the compiled binary for runtime verification.
  const binaryName = basename(outputPath)
  const sha256 = sha256File(outputPath)
  const manifest = {
    schemaVersion: 1,
    binary: binaryName,
    files: {
      [binaryName]: sha256
    }
  }
  const manifestPath = join(dirname(outputPath), INTEGRITY_MANIFEST_NAME)
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  console.log(`[native-build] wrote ${manifestPath} (${binaryName}: ${sha256})`)
  return { outputPath, manifestPath, sha256, manifest }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  buildCocoWindowHost({
    arch: readArg('--arch'),
    outputPath: readArg('--output')
  })
}
