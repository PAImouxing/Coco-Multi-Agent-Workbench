import { createHash, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { pathExists as defaultPathExists } from '../../storage/coco-async-file-io'

export const COCO_WINDOW_HOST_EXE_NAME = 'coco-window-host.exe'
export const COCO_WINDOW_HOST_MANIFEST_NAME = 'integrity.sha256.json'
export const COCO_WINDOW_HOST_MANIFEST_SCHEMA_VERSION = 1

const SHA256_HEX_RE = /^[0-9a-f]{64}$/i

export type WindowHostManifest = {
  schemaVersion: 1
  binary: typeof COCO_WINDOW_HOST_EXE_NAME
  files: Record<string, string>
}

export type WindowHostBinaryFailureStatus =
  | 'unsupported_platform'
  | 'missing_manifest'
  | 'invalid_manifest'
  | 'missing_binary'
  | 'hash_mismatch'

export type WindowHostBinaryCheckResult =
  | {
      ok: true
      status: 'ready'
      binDir: string
      binaryPath: string
      manifestPath: string
      verifiedFiles: Record<string, string>
    }
  | {
      ok: false
      status: WindowHostBinaryFailureStatus
      message: string
      guidance: string
      binDir?: string
      binaryPath?: string
      manifestPath?: string
      failedFile?: string
    }

export type VerifyWindowHostBinaryOptions = {
  platform?: NodeJS.Platform
  binDir?: string
  isPackaged?: boolean
  resourcesPath?: string
  repoRoot?: string
  startDir?: string
  pathExists?: (candidatePath: string) => boolean | Promise<boolean>
  readFileBuffer?: (filePath: string) => Promise<Buffer>
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isSafeFileName(fileName: string): boolean {
  return (
    Boolean(fileName) &&
    fileName.trim() === fileName &&
    !isAbsolute(fileName) &&
    !fileName.includes('..') &&
    !fileName.includes('/') &&
    !fileName.includes('\\') &&
    !fileName.includes('\0')
  )
}

export function computeSha256Hex(content: Buffer): string {
  return createHash('sha256').update(content).digest('hex').toLowerCase()
}

function hashesEqual(actualHex: string, expectedHex: string): boolean {
  const a = Buffer.from(actualHex.toLowerCase(), 'utf8')
  const b = Buffer.from(expectedHex.toLowerCase(), 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

export function validateWindowHostManifest(raw: unknown): WindowHostManifest | null {
  if (!isPlainRecord(raw) || raw.schemaVersion !== COCO_WINDOW_HOST_MANIFEST_SCHEMA_VERSION) {
    return null
  }
  if (raw.binary !== COCO_WINDOW_HOST_EXE_NAME || !isPlainRecord(raw.files)) {
    return null
  }
  const entries = Object.entries(raw.files)
  if (entries.length === 0) {
    return null
  }
  const files: Record<string, string> = {}
  for (const [name, hash] of entries) {
    if (!isSafeFileName(name) || typeof hash !== 'string' || !SHA256_HEX_RE.test(hash.trim())) {
      return null
    }
    files[name] = hash.trim().toLowerCase()
  }
  return files[COCO_WINDOW_HOST_EXE_NAME]
    ? { schemaVersion: 1, binary: COCO_WINDOW_HOST_EXE_NAME, files }
    : null
}

const DEV_REPO_ROOT_MARKERS = [
  join('resources', 'gemini-web', 'extension', 'manifest.json'),
  join('native', 'coco-window-host', '.build', COCO_WINDOW_HOST_MANIFEST_NAME),
  'package.json'
] as const

const MAX_REPO_ROOT_WALK_DEPTH = 8

/**
 * Walks upward from startDir (default import.meta.dirname) to locate the repository root
 * across both source trees and bundled out/main or out/main/chunks layouts.
 */
export async function resolveDevRepoRoot(options?: {
  startDir?: string
  cwd?: string
  pathExists?: (candidatePath: string) => boolean | Promise<boolean>
}): Promise<string> {
  const exists = options?.pathExists ?? defaultPathExists
  let current = resolve(options?.startDir ?? import.meta.dirname)
  for (let depth = 0; depth <= MAX_REPO_ROOT_WALK_DEPTH; depth += 1) {
    for (const marker of DEV_REPO_ROOT_MARKERS) {
      if (await exists(join(current, marker))) {
        return current
      }
    }
    const parent = dirname(current)
    if (parent === current) {
      break
    }
    current = parent
  }
  return resolve(options?.cwd ?? process.cwd())
}

export async function resolveWindowHostBinDir(
  options?: VerifyWindowHostBinaryOptions
): Promise<string> {
  if (options?.binDir) {
    return options.binDir
  }
  const exists = options?.pathExists ?? defaultPathExists
  const resourcesPath = options?.resourcesPath ?? process.resourcesPath
  const packagedDir = resourcesPath ? join(resourcesPath, 'gemini-web', 'bin') : undefined
  if (options?.isPackaged && packagedDir) {
    return packagedDir
  }

  const repoRoot =
    options?.repoRoot ??
    (await resolveDevRepoRoot({ startDir: options?.startDir, pathExists: exists }))
  const devDir = join(repoRoot, 'native', 'coco-window-host', '.build')
  for (const dir of [devDir, packagedDir].filter((item): item is string => Boolean(item))) {
    if (await exists(join(dir, COCO_WINDOW_HOST_MANIFEST_NAME))) {
      return dir
    }
  }
  return devDir
}

/**
 * Verifies coco-window-host.exe and integrity.sha256.json using async I/O and constant-time SHA-256.
 * Native Rust executable has zero .NET Framework dependency.
 */
export async function verifyWindowHostBinary(
  options: VerifyWindowHostBinaryOptions = {}
): Promise<WindowHostBinaryCheckResult> {
  if ((options.platform ?? process.platform) !== 'win32') {
    return {
      ok: false,
      status: 'unsupported_platform',
      message: 'Gemini Web 窗口助手仅支持 Windows 10/11',
      guidance: '当前系统不支持本地窗口宿主助手，请在 Windows 环境下使用。'
    }
  }
  const readBuf = options.readFileBuffer ?? ((filePath: string) => readFile(filePath))
  const binDir = await resolveWindowHostBinDir(options)
  const manifestPath = join(binDir, COCO_WINDOW_HOST_MANIFEST_NAME)
  const binaryPath = join(binDir, COCO_WINDOW_HOST_EXE_NAME)

  let manifestBuf: Buffer
  try {
    manifestBuf = await readBuf(manifestPath)
  } catch {
    return {
      ok: false,
      status: 'missing_manifest',
      binDir,
      binaryPath,
      manifestPath,
      failedFile: COCO_WINDOW_HOST_MANIFEST_NAME,
      message: '缺少窗口助手完整性清单（integrity.sha256.json），已拦截启动',
      guidance: '请重新构建窗口助手或重新安装 Coco 后重试。'
    }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(manifestBuf.toString('utf8'))
  } catch {
    return {
      ok: false,
      status: 'invalid_manifest',
      binDir,
      binaryPath,
      manifestPath,
      failedFile: COCO_WINDOW_HOST_MANIFEST_NAME,
      message: '窗口助手完整性清单 JSON 损坏，已拒绝启动',
      guidance: '请重新构建窗口助手或重新安装 Coco 恢复校验清单。'
    }
  }

  const manifest = validateWindowHostManifest(parsed)
  if (!manifest) {
    return {
      ok: false,
      status: 'invalid_manifest',
      binDir,
      binaryPath,
      manifestPath,
      failedFile: COCO_WINDOW_HOST_MANIFEST_NAME,
      message: '窗口助手完整性清单格式无效，已拒绝启动',
      guidance: '请重新构建窗口助手或重新安装 Coco 恢复校验清单。'
    }
  }

  const verifiedFiles: Record<string, string> = {}
  for (const [fileName, expectedHash] of Object.entries(manifest.files)) {
    let fileBuf: Buffer
    try {
      fileBuf = await readBuf(join(binDir, fileName))
    } catch {
      return {
        ok: false,
        status: 'missing_binary',
        binDir,
        binaryPath,
        manifestPath,
        failedFile: fileName,
        message: `窗口助手文件缺失（${fileName}），可能被杀软隔离或未编译`,
        guidance: '请检查安全软件隔离区或重新安装 Coco 后重试。'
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
        message: `窗口助手 SHA-256 完整性校验失败（${fileName}），已阻止执行`,
        guidance: '检测到本地二进制指纹异常，请重新安装 Coco 恢复受信任组件。'
      }
    }
    verifiedFiles[fileName] = actualHash
  }
  return { ok: true, status: 'ready', binDir, binaryPath, manifestPath, verifiedFiles }
}
