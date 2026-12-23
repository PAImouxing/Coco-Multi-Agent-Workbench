import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const {
  EXE_NAME,
  EXTENSION_FILES,
  LEGACY_BRIDGE_FILES,
  MANIFEST_NAME,
  NOTICES_FILE_NAME,
  REQUIRED_CONTENT_SCRIPTS,
  verifyPackagedCocoGeminiWeb
} = require('./verify-packaged-coco-gemini-web.cjs')
const { runElectronBuilderNativeRebuild } = require('./electron-builder-native-rebuild.cjs')
const { PE_MACHINE } = require('../../native-build/windows/windows-pe-machine.cjs')

const tempDirs = []

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    rmSync(dir, { recursive: true, force: true })
  }
})

function buildMinimalPeBuffer(machine) {
  const buf = Buffer.alloc(0x80, 0)
  buf.write('MZ', 0, 'latin1')
  buf.writeUInt32LE(0x40, 0x3c)
  buf.write('PE\0\0', 0x40, 'latin1')
  buf.writeUInt16LE(machine, 0x44)
  return buf
}

function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex').toLowerCase()
}

function createValidManifest() {
  return {
    manifest_version: 3,
    name: 'Coco Gemini Web Bridge',
    version: '0.1.0',
    background: {
      service_worker: 'background.js'
    },
    content_scripts: [
      {
        matches: ['https://gemini.google.com/*'],
        js: [
          'content-dom.js',
          'content-attachments.js',
          'content-cards.js',
          'content-usage.js',
          'content.js'
        ],
        run_at: 'document_idle'
      }
    ]
  }
}

function createPackagedResourcesFixture({ machine = PE_MACHINE.x64 } = {}) {
  const resourcesDir = mkdtempSync(path.join(tmpdir(), 'coco-gemini-web-pkg-'))
  tempDirs.push(resourcesDir)

  const binDir = path.join(resourcesDir, 'gemini-web', 'bin')
  const extDir = path.join(resourcesDir, 'gemini-web', 'extension')
  mkdirSync(binDir, { recursive: true })
  mkdirSync(extDir, { recursive: true })

  const exeBytes = buildMinimalPeBuffer(machine)
  writeFileSync(path.join(binDir, EXE_NAME), exeBytes)
  const integrityManifest = {
    schemaVersion: 1,
    binary: EXE_NAME,
    files: {
      [EXE_NAME]: sha256Hex(exeBytes)
    }
  }
  writeFileSync(
    path.join(binDir, MANIFEST_NAME),
    `${JSON.stringify(integrityManifest, null, 2)}\n`,
    'utf8'
  )

  for (const fileName of EXTENSION_FILES) {
    const content =
      fileName === 'manifest.json'
        ? `${JSON.stringify(createValidManifest(), null, 2)}\n`
        : `// ${fileName}\n`
    writeFileSync(path.join(extDir, fileName), content, 'utf8')
  }

  writeFileSync(
    path.join(resourcesDir, 'gemini-web', NOTICES_FILE_NAME),
    'Third-Party Notices\n',
    'utf8'
  )

  return { resourcesDir, binDir, extDir, integrityManifest }
}

describe('verifyPackagedCocoGeminiWeb', () => {
  it('passes for valid packaged x64 and arm64 resources', () => {
    const x64Fixture = createPackagedResourcesFixture({ machine: PE_MACHINE.x64 })
    expect(() => verifyPackagedCocoGeminiWeb(x64Fixture.resourcesDir, 1)).not.toThrow()
    expect(() => verifyPackagedCocoGeminiWeb(x64Fixture.resourcesDir)).not.toThrow()

    const arm64Fixture = createPackagedResourcesFixture({ machine: PE_MACHINE.arm64 })
    expect(() => verifyPackagedCocoGeminiWeb(arm64Fixture.resourcesDir, 3)).not.toThrow()
  })

  it('rejects missing or corrupted integrity manifest and wrong schemaVersion', () => {
    const missing = createPackagedResourcesFixture()
    rmSync(path.join(missing.binDir, MANIFEST_NAME))
    expect(() => verifyPackagedCocoGeminiWeb(missing.resourcesDir, 1)).toThrow(
      /Missing packaged Gemini Web integrity manifest.*build-coco-window-host\.mjs/
    )

    const corrupted = createPackagedResourcesFixture()
    writeFileSync(path.join(corrupted.binDir, MANIFEST_NAME), '{not-json', 'utf8')
    expect(() => verifyPackagedCocoGeminiWeb(corrupted.resourcesDir, 1)).toThrow(
      /Invalid JSON in packaged Gemini Web integrity manifest/
    )

    const badSchema = createPackagedResourcesFixture()
    writeFileSync(
      path.join(badSchema.binDir, MANIFEST_NAME),
      JSON.stringify({ ...badSchema.integrityManifest, schemaVersion: 2 }),
      'utf8'
    )
    expect(() => verifyPackagedCocoGeminiWeb(badSchema.resourcesDir, 1)).toThrow(
      /Malformed packaged Gemini Web integrity manifest/
    )
  })

  it('rejects unsafe file names and tampered SHA-256 digests', () => {
    const unsafe = createPackagedResourcesFixture()
    writeFileSync(
      path.join(unsafe.binDir, MANIFEST_NAME),
      JSON.stringify({
        ...unsafe.integrityManifest,
        files: {
          ...unsafe.integrityManifest.files,
          '../evil.exe': 'a'.repeat(64)
        }
      }),
      'utf8'
    )
    expect(() => verifyPackagedCocoGeminiWeb(unsafe.resourcesDir, 1)).toThrow(/Unsafe file entry/)

    const tampered = createPackagedResourcesFixture()
    writeFileSync(path.join(tampered.binDir, EXE_NAME), buildMinimalPeBuffer(PE_MACHINE.arm64))
    expect(() => verifyPackagedCocoGeminiWeb(tampered.resourcesDir, 1)).toThrow(/SHA-256 mismatch/)
  })

  it('rejects mismatched PE architecture or unknown electron-builder arch enum', () => {
    const x64Fixture = createPackagedResourcesFixture({ machine: PE_MACHINE.x64 })
    expect(() => verifyPackagedCocoGeminiWeb(x64Fixture.resourcesDir, 3)).toThrow(
      /for arm64 has machine 0x8664/
    )
    expect(() => verifyPackagedCocoGeminiWeb(x64Fixture.resourcesDir, 99)).toThrow(
      /for arch 99 has machine 0x8664/
    )
  })

  it('rejects missing extension files, non-MV3 manifest, missing content_scripts target, and empty notices', () => {
    const missingExt = createPackagedResourcesFixture()
    rmSync(path.join(missingExt.extDir, 'content-usage.js'))
    expect(() => verifyPackagedCocoGeminiWeb(missingExt.resourcesDir, 1)).toThrow(
      /Missing or empty packaged Gemini Web extension file/
    )

    const badMv = createPackagedResourcesFixture()
    writeFileSync(
      path.join(badMv.extDir, 'manifest.json'),
      JSON.stringify({ ...createValidManifest(), manifest_version: 2 }),
      'utf8'
    )
    expect(() => verifyPackagedCocoGeminiWeb(badMv.resourcesDir, 1)).toThrow(
      /Invalid MV3 manifest metadata/
    )

    const missingScriptRef = createPackagedResourcesFixture()
    const badManifest = createValidManifest()
    badManifest.content_scripts[0].js.push('missing-script.js')
    writeFileSync(
      path.join(missingScriptRef.extDir, 'manifest.json'),
      JSON.stringify(badManifest),
      'utf8'
    )
    expect(() => verifyPackagedCocoGeminiWeb(missingScriptRef.resourcesDir, 1)).toThrow(
      /Missing content_scripts target/
    )

    const emptyNotices = createPackagedResourcesFixture()
    writeFileSync(
      path.join(emptyNotices.resourcesDir, 'gemini-web', NOTICES_FILE_NAME),
      '   \n\t',
      'utf8'
    )
    expect(() => verifyPackagedCocoGeminiWeb(emptyNotices.resourcesDir, 1)).toThrow(
      /Empty packaged Gemini Web notices file/
    )
  })

  it('rejects missing Gemini content scripts, wrong load order, or wrong match pattern', () => {
    for (const omittedScript of REQUIRED_CONTENT_SCRIPTS) {
      const fixture = createPackagedResourcesFixture()
      const manifest = createValidManifest()
      manifest.content_scripts[0].js = manifest.content_scripts[0].js.filter(
        (script) => script !== omittedScript
      )
      writeFileSync(path.join(fixture.extDir, 'manifest.json'), JSON.stringify(manifest), 'utf8')
      expect(() => verifyPackagedCocoGeminiWeb(fixture.resourcesDir, 1)).toThrow(
        new RegExp(`Missing required Gemini content script "${omittedScript.replace('.', '\\.')}"`)
      )
    }

    const mainFirst = createPackagedResourcesFixture()
    const mainFirstManifest = createValidManifest()
    mainFirstManifest.content_scripts[0].js = [
      'content.js',
      'content-dom.js',
      'content-attachments.js',
      'content-cards.js',
      'content-usage.js'
    ]
    writeFileSync(
      path.join(mainFirst.extDir, 'manifest.json'),
      JSON.stringify(mainFirstManifest),
      'utf8'
    )
    expect(() => verifyPackagedCocoGeminiWeb(mainFirst.resourcesDir, 1)).toThrow(
      /Invalid content_scripts load order.*must load before "content\.js"/
    )

    const domAfterAttachments = createPackagedResourcesFixture()
    const domAfterManifest = createValidManifest()
    domAfterManifest.content_scripts[0].js = [
      'content-attachments.js',
      'content-dom.js',
      'content-cards.js',
      'content-usage.js',
      'content.js'
    ]
    writeFileSync(
      path.join(domAfterAttachments.extDir, 'manifest.json'),
      JSON.stringify(domAfterManifest),
      'utf8'
    )
    expect(() => verifyPackagedCocoGeminiWeb(domAfterAttachments.resourcesDir, 1)).toThrow(
      /Invalid content_scripts load order.*"content-dom\.js" must load before "content-attachments\.js"/
    )

    const wrongMatches = createPackagedResourcesFixture()
    const wrongMatchesManifest = createValidManifest()
    wrongMatchesManifest.content_scripts[0].matches = ['https://example.com/*']
    writeFileSync(
      path.join(wrongMatches.extDir, 'manifest.json'),
      JSON.stringify(wrongMatchesManifest),
      'utf8'
    )
    expect(() => verifyPackagedCocoGeminiWeb(wrongMatches.resourcesDir, 1)).toThrow(
      /Missing content_scripts entry matching "https:\/\/gemini\.google\.com\/\*"/
    )

    const splitEntries = createPackagedResourcesFixture()
    const splitManifest = createValidManifest()
    splitManifest.content_scripts = [
      {
        matches: ['https://gemini.google.com/*'],
        js: ['content-dom.js', 'content-attachments.js', 'content-cards.js', 'content-usage.js'],
        run_at: 'document_idle'
      },
      {
        matches: ['https://gemini.google.com/*'],
        js: ['content.js'],
        run_at: 'document_start'
      }
    ]
    writeFileSync(
      path.join(splitEntries.extDir, 'manifest.json'),
      JSON.stringify(splitManifest),
      'utf8'
    )
    expect(() => verifyPackagedCocoGeminiWeb(splitEntries.resourcesDir, 1)).toThrow(
      /Missing required Gemini content script "content\.js"/
    )

    for (const [field, value] of [
      ['exclude_matches', ['https://gemini.google.com/app*']],
      ['exclude_globs', ['*gemini.google.com/app*']],
      ['include_globs', ['*gemini.google.com/app*']]
    ]) {
      const filtered = createPackagedResourcesFixture()
      const filteredManifest = createValidManifest()
      filteredManifest.content_scripts[0][field] = value
      writeFileSync(
        path.join(filtered.extDir, 'manifest.json'),
        JSON.stringify(filteredManifest),
        'utf8'
      )
      expect(() => verifyPackagedCocoGeminiWeb(filtered.resourcesDir, 1)).toThrow(
        new RegExp(`Disallowed content_scripts page filter "${String(field)}"`)
      )
    }
  })

  it('rejects any legacy bridge artifact or duplicate app.asar.unpacked gemini-web directory', () => {
    for (const subdir of ['bin', path.join('gemini-web', 'bin')]) {
      for (const legacyFile of LEGACY_BRIDGE_FILES) {
        const fixture = createPackagedResourcesFixture()
        const targetDir = path.join(fixture.resourcesDir, subdir)
        mkdirSync(targetDir, { recursive: true })
        writeFileSync(path.join(targetDir, legacyFile), 'legacy', 'utf8')
        expect(() => verifyPackagedCocoGeminiWeb(fixture.resourcesDir, 1)).toThrow(
          /Legacy Gemini UIA bridge artifact must not exist/
        )
      }
    }

    const dupFixture = createPackagedResourcesFixture()
    mkdirSync(path.join(dupFixture.resourcesDir, 'app.asar.unpacked', 'resources', 'gemini-web'), {
      recursive: true
    })
    expect(() => verifyPackagedCocoGeminiWeb(dupFixture.resourcesDir, 1)).toThrow(
      /Duplicate Gemini Web resources found inside app\.asar\.unpacked/
    )
  })
})

describe('runElectronBuilderNativeRebuild (Windows)', () => {
  it('invokes build-coco-window-host.mjs with --arch and never invokes legacy build-coco-gemini-bridge.mjs', () => {
    for (const arch of ['x64', 'arm64']) {
      const calls = []
      const runner = (command, args, options) => {
        calls.push({ command, args, options })
      }
      const env = arch === 'arm64' ? { ORCA_WINDOWS_ARM64_BUILD: '1' } : {}
      const result = runElectronBuilderNativeRebuild(
        { platform: { nodeName: 'win32' }, arch },
        runner,
        { environment: env, hostPlatform: 'win32', hostArch: arch }
      )
      expect(result).toBe(false)
      expect(
        calls.some(
          (call) =>
            call.args[0] === 'config/scripts/native-build/windows/build-coco-window-host.mjs' &&
            call.args[1] === '--arch' &&
            call.args[2] === arch
        )
      ).toBe(true)
      expect(
        calls.some((call) =>
          call.args.some((arg) => String(arg).includes('build-coco-gemini-bridge.mjs'))
        )
      ).toBe(false)
    }
  })
})
