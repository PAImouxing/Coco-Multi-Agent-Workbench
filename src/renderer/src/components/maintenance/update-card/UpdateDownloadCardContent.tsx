import type { ChangelogData } from '../../../../../shared/updater/update-status-types'
import { getReleaseNotesUrlForVersion } from '../../../../../shared/updater/release-channel'
import { Button } from '../../ui/button'
import { Progress } from '../../ui/progress'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'

function isAnimatedGif(url: string | undefined): boolean {
  return typeof url === 'string' && url.toLowerCase().endsWith('.gif')
}

export function UpdateDownloadingContent({
  version,
  percent,
  changelog,
  prefersReducedMotion,
  mediaFailed,
  mediaLoaded,
  onMediaError,
  onMediaLoad,
  showReleaseNotes
}: {
  version: string
  percent: number
  changelog: ChangelogData | null
  prefersReducedMotion: boolean
  mediaFailed: boolean
  mediaLoaded: boolean
  onMediaError: () => void
  onMediaLoad: () => void
  showReleaseNotes: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const release = changelog?.release
  const releaseNotesUrl = release ? release.releaseNotesUrl : getReleaseNotesUrlForVersion(version)
  const showMedia =
    release?.mediaUrl && !mediaFailed && !(prefersReducedMotion && isAnimatedGif(release.mediaUrl))
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        {release ? (
          <h3 className="text-sm font-semibold">
            {t('auto.components.UpdateCard.f58b5c57a6', 'New:')} {release.title}
          </h3>
        ) : (
          <h3 className="text-sm font-semibold">
            {t('auto.components.UpdateCard.558842597d', 'Downloading Update')}
          </h3>
        )}
      </div>
      {showMedia && release?.mediaUrl && (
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
        {release
          ? release.description
          : t('auto.components.UpdateCard.93794ea932', 'Coco v{{value0}} is downloading.', {
              value0: version
            })}
      </p>
      {showReleaseNotes && releaseNotesUrl && (
        <button
          type="button"
          className="text-xs text-muted-foreground underline hover:text-foreground self-start"
          onClick={(event) => openAppHttpLink(releaseNotesUrl, { event })}
        >
          {release
            ? t('auto.components.UpdateCard.aad383aecc', 'Release notes')
            : t('auto.components.UpdateCard.44324ef542', 'Release notes')}
        </button>
      )}
      <div className="flex flex-col gap-2 mt-1">
        <Progress value={percent} className="h-1.5" />
        <p className="text-xs text-muted-foreground">
          {t('auto.components.UpdateCard.downloadingPercent', 'Downloading... {{percent}}%', {
            percent
          })}
        </p>
      </div>
    </div>
  )
}

export function UpdateReadyToInstallContent({
  version,
  requiredByTeam,
  requiredByOrca,
  onRestart,
  onClose
}: {
  version: string
  requiredByTeam?: boolean
  requiredByOrca?: boolean
  onRestart: () => void
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const isRequired = Boolean(requiredByTeam || requiredByOrca)
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {t('auto.components.UpdateCard.17412483da', 'Ready to Install')}
        </h3>
      </div>
      <p className="text-sm text-muted-foreground">
        {requiredByOrca
          ? t(
              'updates.emergencyRequired.summary',
              'Coco {{version}} is required. Restart to update.',
              { version }
            )
          : requiredByTeam
            ? t(
                'updates.teamRequired.summary',
                'Your team requires Coco {{version}}. Restart to update.',
                { version }
              )
            : t(
                'auto.components.UpdateCard.6714206e5a',
                "Coco v{{value0}} is downloaded. Restart when you're ready.",
                { value0: version }
              )}
      </p>
      <div className="flex items-center gap-2">
        <Button variant="default" size="sm" onClick={onRestart} className="flex-1 cursor-pointer">
          {t('updates.actions.restartNow', '立即重启更新')}
        </Button>
        {!isRequired ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onClose}
            className="cursor-pointer"
          >
            {t('notifications.common.remindLater', '稍后提醒')}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
