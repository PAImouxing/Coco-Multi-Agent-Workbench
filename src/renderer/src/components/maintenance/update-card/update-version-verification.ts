import { useEffect } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'

export const IGNORED_UPDATE_VERSION_STORAGE_KEY = 'coco:ignored-update-version'
export const PENDING_UPDATE_INSTALL_STORAGE_KEY = 'coco:pending-update-install-verification'
const PENDING_INSTALL_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

export type PendingUpdateInstallRecord = {
  targetVersion: string
  recordedAt: number
}

export type PendingUpdateMismatchDetails = {
  targetVersion: string
  currentVersion: string
}

export type PendingUpdateVerificationResult =
  | 'verified'
  | 'mismatch'
  | 'deferred'
  | 'read-error'
  | 'expired'
  | 'none'

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export function normalizeUpdateVersion(version: string | null | undefined): string | null {
  if (typeof version !== 'string') {
    return null
  }
  const normalized = version.trim().replace(/^v/i, '')
  return normalized.length > 0 ? normalized : null
}

export function readIgnoredUpdateVersion(): string | null {
  const storage = safeStorage()
  if (!storage) {
    return null
  }
  try {
    return normalizeUpdateVersion(storage.getItem(IGNORED_UPDATE_VERSION_STORAGE_KEY))
  } catch {
    return null
  }
}

export function saveIgnoredUpdateVersion(version: string): void {
  const normalized = normalizeUpdateVersion(version)
  const storage = safeStorage()
  if (!normalized || !storage) {
    return
  }
  try {
    storage.setItem(IGNORED_UPDATE_VERSION_STORAGE_KEY, normalized)
  } catch {
    // Ignore storage quota/access errors.
  }
}

export function clearIgnoredUpdateVersion(): void {
  const storage = safeStorage()
  if (!storage) {
    return
  }
  try {
    storage.removeItem(IGNORED_UPDATE_VERSION_STORAGE_KEY)
  } catch {
    // Ignore storage access errors.
  }
}

export function isUpdateVersionIgnored(
  version: string | null | undefined,
  ignoredVersion: string | null = readIgnoredUpdateVersion()
): boolean {
  const normalized = normalizeUpdateVersion(version)
  const normalizedIgnored = normalizeUpdateVersion(ignoredVersion)
  return normalized !== null && normalizedIgnored !== null && normalized === normalizedIgnored
}

export function recordPendingUpdateInstall(
  targetVersion: string | null | undefined,
  now: number = Date.now()
): void {
  const normalized = normalizeUpdateVersion(targetVersion)
  const storage = safeStorage()
  if (!normalized || !storage) {
    return
  }
  const record: PendingUpdateInstallRecord = {
    targetVersion: normalized,
    recordedAt: now
  }
  try {
    storage.setItem(PENDING_UPDATE_INSTALL_STORAGE_KEY, JSON.stringify(record))
  } catch {
    // Ignore storage quota/access errors.
  }
}

export function readPendingUpdateInstall(): PendingUpdateInstallRecord | null {
  const storage = safeStorage()
  if (!storage) {
    return null
  }
  try {
    const raw = storage.getItem(PENDING_UPDATE_INSTALL_STORAGE_KEY)
    if (!raw) {
      return null
    }
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) {
      storage.removeItem(PENDING_UPDATE_INSTALL_STORAGE_KEY)
      return null
    }
    const targetVersion =
      'targetVersion' in parsed && typeof parsed.targetVersion === 'string'
        ? parsed.targetVersion
        : null
    const recordedAt =
      'recordedAt' in parsed && typeof parsed.recordedAt === 'number' ? parsed.recordedAt : null
    const normalized = normalizeUpdateVersion(targetVersion)
    if (!normalized || recordedAt === null || !Number.isFinite(recordedAt)) {
      storage.removeItem(PENDING_UPDATE_INSTALL_STORAGE_KEY)
      return null
    }
    return { targetVersion: normalized, recordedAt }
  } catch {
    clearPendingUpdateInstall()
    return null
  }
}

export function clearPendingUpdateInstall(): void {
  const storage = safeStorage()
  if (!storage) {
    return
  }
  try {
    storage.removeItem(PENDING_UPDATE_INSTALL_STORAGE_KEY)
  } catch {
    // Ignore storage access errors.
  }
}

export async function verifyPendingUpdateInstall({
  getCurrentVersion,
  onVerified,
  onMismatch,
  now = Date.now()
}: {
  getCurrentVersion: () => Promise<string>
  onVerified: (version: string) => void
  onMismatch?: (details: PendingUpdateMismatchDetails) => boolean | void
  now?: number
}): Promise<PendingUpdateVerificationResult> {
  const pending = readPendingUpdateInstall()
  if (!pending) {
    return 'none'
  }
  if (now - pending.recordedAt > PENDING_INSTALL_MAX_AGE_MS || now < pending.recordedAt - 60_000) {
    clearPendingUpdateInstall()
    return 'expired'
  }
  let currentVersion: string | null = null
  try {
    currentVersion = normalizeUpdateVersion(await getCurrentVersion())
  } catch {
    // Why: keep pending verification record on transient version-read error so a later check can retry.
    return 'read-error'
  }
  if (!currentVersion) {
    return 'read-error'
  }
  if (currentVersion === pending.targetVersion) {
    clearPendingUpdateInstall()
    clearIgnoredUpdateVersion()
    onVerified(currentVersion)
    return 'verified'
  }
  const handled = onMismatch?.({ targetVersion: pending.targetVersion, currentVersion })
  if (handled === false) {
    // Why: keep pending verification record until the UI state can surface the mismatch error.
    return 'deferred'
  }
  clearPendingUpdateInstall()
  return 'mismatch'
}

export function usePendingUpdateInstallVerification(): void {
  const updateStatusState = useAppStore((state) => state.updateStatus.state)
  useEffect(() => {
    const getVersion = window.api?.updater?.getVersion
    if (!getVersion) {
      return
    }
    let cancelled = false
    void verifyPendingUpdateInstall({
      getCurrentVersion: () => getVersion(),
      onVerified: (version) => {
        if (cancelled) {
          return
        }
        toast.success(
          translate('updates.installedVerifiedToast', '已更新至 Coco v{{version}}', { version }),
          {
            id: `coco-update-verified:${version}`,
            duration: 3000
          }
        )
      },
      onMismatch: ({ targetVersion, currentVersion }) => {
        if (cancelled) {
          return false
        }
        const store = useAppStore.getState()
        const currentState = store.updateStatus.state
        if (currentState !== 'idle' && currentState !== 'not-available') {
          return false
        }
        store.setUpdateStatus({
          state: 'error',
          version: targetVersion,
          failurePhase: 'install',
          messageCode: 'install-verification-mismatch',
          messageParams: { targetVersion, currentVersion },
          retryable: true,
          userInitiated: true,
          message: translate(
            'updates.installVerificationMismatch',
            '上次尝试更新至 Coco v{{targetVersion}} 未生效，当前仍为 v{{currentVersion}}。请重新检查并重试安装。',
            { targetVersion, currentVersion }
          )
        })
        return true
      }
    })
    return () => {
      cancelled = true
    }
  }, [updateStatusState])
}
