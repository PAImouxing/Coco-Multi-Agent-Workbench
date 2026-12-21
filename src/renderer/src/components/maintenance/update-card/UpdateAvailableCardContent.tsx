import type { ChangelogData } from '../../../../../shared/updater/update-status-types'
import { Button } from '../../ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { isWindowsUserAgent } from '@/app-shell/platform/user-agent-platform'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'

function isAnimatedGif(url: string | undefined): boolean {
  return typeof url === 'string' && url.toLowerCase().endsWith('.gif')
}

/** A package manager owns this install: the release is real but Orca can never apply it here. */
function ExternallyManagedNote(): React.JSX.Element {
  const t = useTranslate()
  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      {t(
        'auto.components.UpdateCard.7f1a4c9e02',
        'Your system package manager installed Coco, so update it from there — Coco cannot install this release itself.'
      )}
    </p>
  )
}

function SessionContinuityFootnote(): React.JSX.Element {
  const t = useTranslate()
  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      {isWindowsUserAgent()
        ? t(
            'auto.components.UpdateCard.b1d867f4fb',
            "Your terminal sessions won't be interrupted during the update."
          )
        : t(
            'auto.components.UpdateCard.2d6c3703a9',
            "Your terminal sessions and most chats won't be interrupted during the update."
          )}
    </p>
  )
}

function AvailableActionButtons({
  externallyManaged,
  onUpdate,
  onRemindLater,
  onIgnoreVersion
}: {
  externallyManaged: boolean
  onUpdate: () => void
  onRemindLater: () => void
  onIgnoreVersion: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex flex-col gap-2">
      {!externallyManaged ? (
        <Button variant="default" size="sm" onClick={onUpdate} className="w-full cursor-pointer">
          {t('updates.actions.updateNow', '立即更新')}
        </Button>
      ) : null}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={onRemindLater}
          className="flex-1 cursor-pointer"
        >
          {t('notifications.common.remindLater', '稍后提醒')}
        </Button>
        <Button
          type="button"
          variant="ghost-muted"
          size="sm"
          onClick={onIgnoreVersion}
          className="flex-1 cursor-pointer"
        >
          {t('updates.actions.ignoreVersion', '忽略此版本')}
        </Button>
      </div>
    </div>
  )
}

export function UpdateAvailableRichContent({
  release,
  releasesBehind,
  prefersReducedMotion,
  mediaFailed,
  mediaLoaded,
  onMediaError,
  onMediaLoad,
  onUpdate,
  onRemindLater,
  onIgnoreVersion,
  externallyManaged = false
}: {
  release: NonNullable<ChangelogData['release']>
  releasesBehind: number | null
  prefersReducedMotion: boolean
  mediaFailed: boolean
  mediaLoaded: boolean
  onMediaError: () => void
  onMediaLoad: () => void
  onUpdate: () => void
  onRemindLater: () => void
  onIgnoreVersion: () => void
  externallyManaged?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const showMedia =
    release.mediaUrl && !mediaFailed && !(prefersReducedMotion && isAnimatedGif(release.mediaUrl))
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {t('auto.components.UpdateCard.f58b5c57a6', 'New:')} {release.title}
        </h3>
      </div>
      {showMedia && (
        <div className="relative overflow-hidden rounded-md">
          {!mediaLoaded && (
            <div
              className="w-full bg-muted/50 animate-pulse rounded-md"
              style={{ aspectRatio: '16/9' }}
            />
          )}
          <img
            src={release.mediaUrl}
            alt=""
            className={`w-full rounded-md ${mediaLoaded ? '' : 'absolute inset-0'}`}
            style={!mediaLoaded ? { visibility: 'hidden' } : undefined}
            onError={onMediaError}
            onLoad={onMediaLoad}
          />
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        {release.description}
        {releasesBehind !== null && releasesBehind > 1 && (
          <>
            {' '}
            <button
              type="button"
              className="text-xs text-muted-foreground/70 underline hover:text-foreground inline"
              onClick={(event) => openAppHttpLink(release.releaseNotesUrl, { event })}
            >
              {t(
                'auto.components.UpdateCard.moreSinceLastUpdate',
                '+{{count}} more since your last update',
                { count: releasesBehind - 1 }
              )}
            </button>
          </>
        )}
      </p>
      {externallyManaged ? <ExternallyManagedNote /> : <SessionContinuityFootnote />}
      <button
        type="button"
        className="text-xs text-muted-foreground underline hover:text-foreground self-start"
        onClick={(event) => openAppHttpLink(release.releaseNotesUrl, { event })}
      >
        {t('auto.components.UpdateCard.aad383aecc', 'Release notes')}
      </button>
      <AvailableActionButtons
        externallyManaged={externallyManaged}
        onUpdate={onUpdate}
        onRemindLater={onRemindLater}
        onIgnoreVersion={onIgnoreVersion}
      />
    </div>
  )
}

export function UpdateAvailableSimpleContent({
  version,
  releaseUrl,
  onUpdate,
  onRemindLater,
  onIgnoreVersion,
  externallyManaged = false
}: {
  version: string
  releaseUrl?: string
  onUpdate: () => void
  onRemindLater: () => void
  onIgnoreVersion: () => void
  externallyManaged?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex flex-col gap-2.5 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {t('auto.components.UpdateCard.9abc59f814', 'Update Available')}
        </h3>
      </div>
      <p className="text-sm text-muted-foreground">
        {t('auto.components.UpdateCard.05ad78a6d1', 'Coco v{{value0}} is ready.', {
          value0: version
        })}
      </p>
      {externallyManaged ? <ExternallyManagedNote /> : <SessionContinuityFootnote />}
      {releaseUrl && (
        <button
          type="button"
          className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground self-start"
          onClick={(event) => openAppHttpLink(releaseUrl, { event })}
        >
          {t('auto.components.UpdateCard.44324ef542', 'Release notes')}
        </button>
      )}
      <AvailableActionButtons
        externallyManaged={externallyManaged}
        onUpdate={onUpdate}
        onRemindLater={onRemindLater}
        onIgnoreVersion={onIgnoreVersion}
      />
    </div>
  )
}
