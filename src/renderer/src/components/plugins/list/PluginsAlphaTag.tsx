import { useTranslate } from '@/i18n/use-translate'

/** Non-interactive Windows badge on the Plugins overview heading; full notice sits in aria-label and title. */
export function PluginsAlphaTag(): React.JSX.Element {
  const t = useTranslate()
  const notice = t(
    'auto.components.settings.PluginsAlphaNotice.body',
    'All listed and custom-installed plugins are filtered for Windows compatibility.'
  )
  return (
    <span
      data-plugins-alpha-tag=""
      role="note"
      aria-label={notice}
      title={notice}
      className="inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-full border border-sky-500/35 bg-sky-500/10 px-[7px] text-2xs font-semibold leading-none text-sky-700 dark:border-sky-400/35 dark:bg-sky-400/10 dark:text-sky-300"
    >
      {t('auto.components.settings.PluginsSettingsSection.alpha', 'Windows')}
    </span>
  )
}
