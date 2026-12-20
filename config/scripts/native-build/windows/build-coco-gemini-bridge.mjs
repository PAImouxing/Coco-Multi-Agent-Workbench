#!/usr/bin/env node

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const EXE_NAME = 'coco-gemini-bridge.exe'
const INTEROP_DLL_NAME = 'Interop.UIAutomationClient.dll'
const MANIFEST_NAME = 'coco-gemini-bridge.sha256.json'

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex').toLowerCase()
}

function computeSourceFingerprint(sourceFiles) {
  const hash = createHash('sha256')
  for (const filePath of sourceFiles) {
    hash.update(filePath)
    hash.update('\0')
    hash.update(readFileSync(filePath))
    hash.update('\0')
  }
  return hash.digest('hex').toLowerCase()
}

function isCachedBuildValid(outputDir, expectedSourceFingerprint) {
  const manifestPath = join(outputDir, MANIFEST_NAME)
  if (!existsSync(manifestPath)) {
    return false
  }
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    if (
      manifest.schemaVersion !== 1 ||
      manifest.binary !== EXE_NAME ||
      manifest.sourceFingerprint !== expectedSourceFingerprint ||
      typeof manifest.files !== 'object' ||
      manifest.files === null ||
      !manifest.files[EXE_NAME]
    ) {
      return false
    }
    for (const [fileName, expectedDigest] of Object.entries(manifest.files)) {
      const targetPath = join(outputDir, fileName)
      if (!existsSync(targetPath)) {
        return false
      }
      if (sha256File(targetPath) !== String(expectedDigest).toLowerCase()) {
        return false
      }
    }
    return true
  } catch {
    return false
  }
}

function generateInteropDll(uiaCorePath, interopDllPath, workDir) {
  if (existsSync(interopDllPath)) {
    rmSync(interopDllPath, { force: true })
  }
  const psScript = [
    '$ErrorActionPreference = "Stop"',
    'Add-Type -TypeDefinition @"',
    'using System;',
    'using System.IO;',
    'using System.Reflection;',
    'using System.Runtime.InteropServices;',
    'using System.Runtime.InteropServices.ComTypes;',
    'public class CocoUiaTlbGen : ITypeLibImporterNotifySink {',
    '  [DllImport("oleaut32.dll", CharSet = CharSet.Unicode)]',
    '  static extern int LoadTypeLib(string szFile, out ITypeLib pptlib);',
    '  public static void Generate(string tlbPath, string outDll) {',
    '    ITypeLib tlib;',
    '    int hr = LoadTypeLib(tlbPath, out tlib);',
    '    if (hr != 0) throw new COMException("LoadTypeLib failed", hr);',
    '    var conv = new TypeLibConverter();',
    '    var asm = conv.ConvertTypeLibToAssembly(tlib, outDll, TypeLibImporterFlags.None, new CocoUiaTlbGen(), null, null, "UIAutomationClient", null);',
    '    asm.Save(Path.GetFileName(outDll));',
    '  }',
    '  public void ReportEvent(ImporterEventKind eventKind, int eventCode, string eventMsg) {}',
    '  public Assembly ResolveRef(object typeLib) { return null; }',
    '}',
    '"@',
    `[CocoUiaTlbGen]::Generate('${uiaCorePath.replaceAll("'", "''")}', '${interopDllPath.replaceAll("'", "''")}')`
  ].join('\n')

  const result = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
    {
      cwd: workDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    }
  )
  if (result.status !== 0 || !existsSync(interopDllPath)) {
    throw new Error(
      `Failed to generate ${INTEROP_DLL_NAME}: ${(result.stderr || result.stdout || '').trim()}`
    )
  }
}

export function buildCocoGeminiBridge(options = {}) {
  if (process.platform !== 'win32') {
    console.log(`[coco-gemini-bridge] skipping Windows UIA bridge build on ${process.platform}`)
    return { skipped: true }
  }

  const repoRoot = options.repoRoot ?? resolve(import.meta.dirname, '../../../..')
  const sourceFiles = [
    join(repoRoot, 'native', 'coco-gemini-bridge', 'CocoGeminiBridge.cs'),
    join(repoRoot, 'native', 'coco-gemini-bridge', 'CocoGeminiBridge.ControlsAndCards.cs')
  ]
  const buildScriptFile = join(
    repoRoot,
    'config',
    'scripts',
    'native-build',
    'windows',
    'build-coco-gemini-bridge.mjs'
  )
  const outputDir = options.outputDir ?? join(repoRoot, 'native', 'coco-gemini-bridge', '.build')
  const force = Boolean(options.force)

  for (const sourceFile of sourceFiles) {
    if (!existsSync(sourceFile)) {
      throw new Error(`Missing Coco Gemini bridge source: ${sourceFile}`)
    }
  }

  mkdirSync(outputDir, { recursive: true })
  const sourceFingerprint = computeSourceFingerprint([...sourceFiles, buildScriptFile])
  if (!force && isCachedBuildValid(outputDir, sourceFingerprint)) {
    console.log(`[coco-gemini-bridge] reusing cached build in ${outputDir}`)
    return {
      skipped: false,
      reused: true,
      outputDir,
      manifestPath: join(outputDir, MANIFEST_NAME)
    }
  }

  const windir = process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows'
  const cscExe = join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')
  const uiaCore = join(windir, 'System32', 'UIAutomationCore.dll')
  if (!existsSync(cscExe)) {
    throw new Error(`Missing .NET Framework 4.x C# compiler: ${cscExe}`)
  }
  if (!existsSync(uiaCore)) {
    throw new Error(`Missing Windows UIAutomationCore.dll: ${uiaCore}`)
  }

  const interopDllPath = join(outputDir, INTEROP_DLL_NAME)
  const outExePath = join(outputDir, EXE_NAME)
  generateInteropDll(uiaCore, interopDllPath, outputDir)

  // Prefer embedding interop types (/link:) for a self-contained single-file executable; fall back to /r: if PIA link is unsupported.
  const commonArgs = [
    '/nologo',
    '/optimize+',
    '/platform:anycpu',
    '/target:exe',
    `/out:${outExePath}`,
    '/r:System.Web.Extensions.dll'
  ]
  let embeddedInterop = false
  const linkRun = spawnSync(cscExe, [...commonArgs, `/link:${interopDllPath}`, ...sourceFiles], {
    cwd: outputDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  })
  if (linkRun.status === 0 && existsSync(outExePath)) {
    embeddedInterop = true
    rmSync(interopDllPath, { force: true })
  } else {
    const refRun = spawnSync(cscExe, [...commonArgs, `/r:${interopDllPath}`, ...sourceFiles], {
      cwd: outputDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    })
    if (refRun.status !== 0 || !existsSync(outExePath)) {
      throw new Error(
        `csc.exe compilation failed:\n${(refRun.stdout || refRun.stderr || '').trim()}`
      )
    }
  }

  const files = {
    [EXE_NAME]: sha256File(outExePath)
  }
  if (!embeddedInterop && existsSync(interopDllPath)) {
    files[INTEROP_DLL_NAME] = sha256File(interopDllPath)
  }

  const manifest = {
    schemaVersion: 1,
    binary: EXE_NAME,
    sourceFingerprint,
    files
  }
  const manifestPath = join(outputDir, MANIFEST_NAME)
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  console.log(
    `[coco-gemini-bridge] built ${EXE_NAME} (${embeddedInterop ? 'single-file NoPIA' : 'with Interop DLL'})`
  )
  return { skipped: false, reused: false, outputDir, manifestPath, embeddedInterop, manifest }
}

function readArg(name) {
  const index = process.argv.indexOf(name)
  return index !== -1 ? process.argv[index + 1] : undefined
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  buildCocoGeminiBridge({
    force: process.argv.includes('--force'),
    outputDir: readArg('--output-dir')
  })
}
