import { createHash, timingSafeEqual } from 'node:crypto'
import { access, readFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'

export const COCO_GEMINI_BRIDGE_EXE_NAME = 'coco-gemini-bridge.exe'
export const COCO_GEMINI_BRIDGE_MANIFEST_NAME = 'coco-gemini-bridge.sha256.json'
export const COCO_GEMINI_BRIDGE_MANIFEST_SCHEMA_VERSION = 1

const SHA256_HEX_RE = /^[0-9a-f]{64}$/i

export type CocoGeminiBridgeManifest = {
  schemaVersion: 1
  binary: typeof COCO_GEMINI_BRIDGE_EXE_NAME
  sourceFingerprint?: string
  files: Record<string, string>
}

export type CocoGeminiBridgeBinaryFailureStatus =
  | 'unsupported_platform'
  | 'missing_dotnet_runtime'
  | 'missing_manifest'
  | 'invalid_manifest'
  | 'missing_binary'
  | 'hash_mismatch'

export type CocoGeminiBridgeBinaryCheckResult =
  | {
      ok: true
      status: 'ready'
      binDir: string
      binaryPath: string
      manifestPath: string
      dotnetRuntimePath: string
      verifiedFiles: Record<string, string>
    }
  | {
      ok: false
      status: CocoGeminiBridgeBinaryFailureStatus
      message: string
      guidance: string
      binDir?: string
      binaryPath?: string
      manifestPath?: string
      failedFile?: string
    }

export type VerifyCocoGeminiBridgeBinaryOptions = {
  platform?: NodeJS.Platform
  env?: Readonly<Record<string, string | undefined>>
  binDir?: string
  isPackaged?: boolean
  resourcesPath?: string
  repoRoot?: string
  pathExists?: (candidatePath: string) => boolean | Promise<boolean>
  readFileBuffer?: (filePath: string) => Promise<Buffer>
}

async function defaultPathExists(candidatePath: string): Promise<boolean> {
  try {
    await access(candidatePath)
    return true
  } catch {
    return false
  }
}

export function isSafeManifestFileName(fileName: string): boolean {
  if (!fileName || fileName.trim() !== fileName) {
    return false
  }
  if (
    isAbsolute(fileName) ||
    fileName.includes('..') ||
    fileName.includes('/') ||
    fileName.includes('\\') ||
    fileName.includes('\0')
  ) {
    return false
  }
  return true
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validateCocoGeminiBridgeManifest(raw: unknown): CocoGeminiBridgeManifest | null {
  if (!isPlainRecord(raw)) {
    return null
  }
  if (raw.schemaVersion !== COCO_GEMINI_BRIDGE_MANIFEST_SCHEMA_VERSION) {
    return null
  }
  if (raw.binary !== COCO_GEMINI_BRIDGE_EXE_NAME) {
    return null
  }
  if (!isPlainRecord(raw.files)) {
    return null
  }

  const entries = Object.entries(raw.files)
  if (entries.length === 0) {
    return null
  }

  const files: Record<string, string> = {}
  for (const [fileName, expectedHash] of entries) {
    if (!isSafeManifestFileName(fileName)) {
      return null
    }
    if (typeof expectedHash !== 'string' || !SHA256_HEX_RE.test(expectedHash.trim())) {
      return null
    }
    files[fileName] = expectedHash.trim().toLowerCase()
  }

  if (!files[COCO_GEMINI_BRIDGE_EXE_NAME]) {
    return null
  }

  const sourceFingerprint =
    typeof raw.sourceFingerprint === 'string' && raw.sourceFingerprint.trim().length > 0
      ? raw.sourceFingerprint.trim().toLowerCase()
      : undefined

  return {
    schemaVersion: 1,
    binary: COCO_GEMINI_BRIDGE_EXE_NAME,
    ...(sourceFingerprint ? { sourceFingerprint } : {}),
    files
  }
}

export function computeSha256Hex(content: Buffer): string {
  return createHash('sha256').update(content).digest('hex').toLowerCase()
}

function hashesEqual(actualHex: string, expectedHex: string): boolean {
  const actualBuf = Buffer.from(actualHex.toLowerCase(), 'utf8')
  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), 'utf8')
  if (actualBuf.length !== expectedBuf.length) {
    return false
  }
  return timingSafeEqual(actualBuf, expectedBuf)
}

export function resolveDotnetFrameworkRuntimePath(
  env: Readonly<Record<string, string | undefined>> = process.env
): string {
  const windir = env.WINDIR?.trim() || env.SystemRoot?.trim() || 'C:\\Windows'
  return join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'mscorlib.dll')
}

export async function resolveCocoGeminiBridgeBinDir(options?: {
  binDir?: string
  isPackaged?: boolean
  resourcesPath?: string
  repoRoot?: string
  pathExists?: (candidatePath: string) => boolean | Promise<boolean>
}): Promise<string> {
  if (options?.binDir) {
    return options.binDir
  }
  const pathExists = options?.pathExists ?? defaultPathExists
  const resourcesPath = options?.resourcesPath ?? process.resourcesPath
  const packagedBinDir = resourcesPath ? join(resourcesPath, 'bin') : undefined
  if (options?.isPackaged && packagedBinDir) {
    return packagedBinDir
  }

  const repoRoot = options?.repoRoot ?? resolve(import.meta.dirname, '..', '..', '..')
  const devBinDir = join(repoRoot, 'native', 'coco-gemini-bridge', '.build')
  const candidates = [devBinDir, packagedBinDir].filter((item): item is string => Boolean(item))

  for (const candidate of candidates) {
    if (await pathExists(join(candidate, COCO_GEMINI_BRIDGE_MANIFEST_NAME))) {
      return candidate
    }
  }
  return packagedBinDir ?? devBinDir
}

/**
 * Verifies Windows .NET Framework 4.x availability, bridge manifest schema, and SHA-256 digests
 * before spawning the native UIA helper. Never throws so official Gemini API direct mode stays unaffected.
 */
export async function verifyCocoGeminiBridgeBinary(
  options: VerifyCocoGeminiBridgeBinaryOptions = {}
): Promise<CocoGeminiBridgeBinaryCheckResult> {
  const platform = options.platform ?? process.platform
  if (platform !== 'win32') {
    return {
      ok: false,
      status: 'unsupported_platform',
      message: 'Gemini 桌面端原生无障碍桥接仅支持 Windows 10/11',
      guidance: '当前系统不支持本机桌面端桥接，请继续使用 Google Gemini 官方 API 直连。'
    }
  }

  const pathExists = options.pathExists ?? defaultPathExists
  const readFileBuffer = options.readFileBuffer ?? ((filePath: string) => readFile(filePath))
  const dotnetRuntimePath = resolveDotnetFrameworkRuntimePath(options.env ?? process.env)

  if (!(await pathExists(dotnetRuntimePath))) {
    return {
      ok: false,
      status: 'missing_dotnet_runtime',
      message: '未检测到系统内置 .NET Framework 4.x 运行时，桌面端桥接小组件已安全降级禁用',
      guidance:
        '请在 Windows 功能中启用 .NET Framework 4.8（或修复系统运行库）后重试；Google Gemini 官方 API 直连不受影响。'
    }
  }

  const binDir = await resolveCocoGeminiBridgeBinDir({
    binDir: options.binDir,
    isPackaged: options.isPackaged,
    resourcesPath: options.resourcesPath,
    repoRoot: options.repoRoot,
    pathExists
  })
  const manifestPath = join(binDir, COCO_GEMINI_BRIDGE_MANIFEST_NAME)
  const binaryPath = join(binDir, COCO_GEMINI_BRIDGE_EXE_NAME)

  let manifestRawBuf: Buffer
  try {
    manifestRawBuf = await readFileBuffer(manifestPath)
  } catch {
    return {
      ok: false,
      status: 'missing_manifest',
      binDir,
      binaryPath,
      manifestPath,
      failedFile: COCO_GEMINI_BRIDGE_MANIFEST_NAME,
      message: '缺少桌面端桥接完整性校验清单，已拒绝启动本地小组件',
      guidance:
        '小组件文件可能未完整安装或被安全软件隔离。请重新安装 Coco 或检查杀毒软件隔离区；Google Gemini 官方 API 直连不受影响。'
    }
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(manifestRawBuf.toString('utf8'))
  } catch {
    return {
      ok: false,
      status: 'invalid_manifest',
      binDir,
      binaryPath,
      manifestPath,
      failedFile: COCO_GEMINI_BRIDGE_MANIFEST_NAME,
      message: '桌面端桥接完整性校验清单损坏，已拒绝启动本地小组件',
      guidance: '请重新安装 Coco 以恢复受信任的小组件校验清单；官方 Gemini API 直连不受影响。'
    }
  }

  const manifest = validateCocoGeminiBridgeManifest(parsedJson)
  if (!manifest) {
    return {
      ok: false,
      status: 'invalid_manifest',
      binDir,
      binaryPath,
      manifestPath,
      failedFile: COCO_GEMINI_BRIDGE_MANIFEST_NAME,
      message: '桌面端桥接完整性校验清单格式无效，已拒绝启动本地小组件',
      guidance: '请重新安装 Coco 以恢复受信任的小组件校验清单；官方 Gemini API 直连不受影响。'
    }
  }

  const verifiedFiles: Record<string, string> = {}
  for (const [fileName, expectedHash] of Object.entries(manifest.files)) {
    const filePath = join(binDir, fileName)
    let fileBuf: Buffer
    try {
      fileBuf = await readFileBuffer(filePath)
    } catch {
      return {
        ok: false,
        status: 'missing_binary',
        binDir,
        binaryPath,
        manifestPath,
        failedFile: fileName,
        message: `桌面端桥接组件缺失（${fileName}），可能被杀毒软件隔离或安装不完整`,
        guidance:
          '请检查 Windows 安全中心/杀毒软件隔离区恢复文件，或重新安装 Coco；官方 Gemini API 直连不受影响。'
      }
    }

    const actualHash = computeSha256Hex(fileBuf)
    if (!hashesEqual(actualHash, expectedHash)) {
      return {
        ok: false,
        status: 'hash_mismatch',
        binDir,
        binaryPath,
        manifestPath,
        failedFile: fileName,
        message: `桌面端桥接组件 SHA-256 完整性校验未通过（${fileName}），已拦截启动`,
        guidance:
          '本地组件内容与发行版指纹不一致，为保障安全已禁止调用。请重新安装 Coco；官方 Gemini API 直连不受影响。'
      }
    }
    verifiedFiles[fileName] = actualHash
  }

  return {
    ok: true,
    status: 'ready',
    binDir,
    binaryPath,
    manifestPath,
    dotnetRuntimePath,
    verifiedFiles
  }
}
