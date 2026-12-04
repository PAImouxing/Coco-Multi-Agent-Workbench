import { SettingsHeader } from '../navigation/SettingsHeader'
import { RestoreDeviceDefaultsButton } from '../navigation/RestoreDeviceDefaultsButton'
import { getGeneralSubPageTitle } from '../general/general-sub-pages'
import { ActiveSettingsSectionProvider } from '../section-layout/SettingsSection'
import { SettingsContentScrollElementProvider } from './settings-content-scroll-element'
import { SettingsSidebar } from '../navigation/SettingsSidebar'
import { cn } from '@/lib/class-names'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { SettingsInteractionController } from './use-settings-interaction-controller'
import type { SettingsRenderContext } from './settings-render-context'
import {
  renderAgentsSettingsSection,
  renderDesktopCapabilitySettingsSections,
  renderLinearSettingsSection,
  renderMcpServersSettingsSection,
  renderOrchestrationSettingsSection
} from './settings-capability-section-renderers'
import {
  renderSessionHistorySettingsSection,
  renderAutomationsSettingsSection,
  renderGeneralSettingsSection,
  renderIntegrationsSettingsSection,
  renderSetupGuideSettingsSection,
  renderWorkspaceCleanupSettingsSection
} from './settings-setup-workflow-section-renderers'
import {
  renderGitSettingsSection,
  renderTasksSettingsSection
} from './settings-git-task-section-renderers'
import {
  renderBrowserSettingsSection,
  renderFloatingWorkspaceSettingsSection,
  renderQuickCommandsSettingsSection,
  renderTerminalSettingsSection
} from './settings-interface-primary-section-renderers'
import {
  renderAppearanceSettingsSection,
  renderChatSettingsSection,
  renderNotificationsSettingsSection,
  renderShortcutsSettingsSection
} from './settings-interface-secondary-section-renderers'
import { renderDeveloperPermissionsSettingsSection } from './settings-remote-security-section-renderers'
import {
  renderAdvancedSettingsSection,
  renderExperimentalSettingsSection,
  renderPluginsSettingsSection
} from './settings-advanced-section-renderers'
import { renderProjectSettingsSections } from './settings-project-section-renderer'
import { renderBotsSettingsSections } from '../bots/settings-bots-section-renderer'
import { botIdFromSettingsSectionId, isBotsSettingsSection } from '../bots/bot-settings-section-ids'
import {
  SettingsHostScopePicker,
  shouldShowSettingsHostScopePicker
} from '../host-scope/SettingsHostScopePicker'

export function renderSettingsLoading(
  interactions: SettingsInteractionController,
  t: Translate = translate
): React.JSX.Element {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('settings.breadcrumb.settings', 'Settings')}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/55 backdrop-blur-[2px] [-webkit-app-region:no-drag] sm:p-6 lg:p-10"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          interactions.closeSettingsPageWithPromptGuard()
        }
      }}
    >
      <div
        ref={interactions.setSettingsRootNode}
        className="settings-view-shell relative flex size-full min-h-0 min-w-0 overflow-hidden bg-background text-foreground sm:max-h-[60rem] sm:max-w-[80rem] sm:rounded-2xl sm:border sm:border-border/70 sm:shadow-2xl/40"
      >
        <div className="flex flex-1 items-center justify-center text-muted-foreground">
          {t('auto.components.settings.Settings.c7ad095d96', 'Loading settings...')}
        </div>
      </div>
    </div>
  )
}

let settingsBackdropPress = false

export function renderSettingsPage(
  context: SettingsRenderContext,
  t: Translate = translate
): React.JSX.Element {
  const { model, interactions, navigation, actions, view } = context
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('settings.breadcrumb.settings', 'Settings')}
      data-app-modal=""
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/55 backdrop-blur-[2px] [-webkit-app-region:no-drag] sm:p-6 sm:pt-10 lg:p-10"
      onPointerDown={(event) => {
        settingsBackdropPress = event.target === event.currentTarget
      }}
      onPointerUp={(event) => {
        if (event.target !== event.currentTarget) {
          settingsBackdropPress = false
        }
      }}
      onClick={(event) => {
        if (settingsBackdropPress && event.target === event.currentTarget) {
          interactions.closeSettingsPageWithPromptGuard()
        }
        settingsBackdropPress = false
      }}
    >
      <div
        ref={interactions.setSettingsRootNode}
        className="settings-view-shell relative flex size-full min-h-0 min-w-0 overflow-hidden bg-background text-foreground outline-none [-webkit-app-region:no-drag] sm:max-h-[60rem] sm:max-w-[80rem] sm:rounded-2xl sm:border sm:border-border/70 sm:shadow-2xl/40"
      >
        <SettingsSidebar
          settings={model.settings}
          activeSectionId={model.activeSectionId}
          generalGroups={view.generalNavGroups}
          repoSections={view.repoNavSections}
          searchCandidates={navigation.searchCandidates}
          searchInputRef={interactions.searchInputRef}
          // Deep-linked panes/modals own focus; plain entry focuses search.
          searchAutoFocus={model.settingsNavigationTarget == null}
          onBack={interactions.closeSettingsPageWithPromptGuard}
          onSelectSection={actions.scrollToSection}
          onOpenSearchResult={(result) => void actions.openSettingsSearchResult(result)}
        />

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <SettingsHeader
            title={
              // A bot's page is under Bots; its view draws its own crumb below.
              (botIdFromSettingsSectionId(model.activeSectionId) !== null
                ? t('settings.bots.title', 'Bots')
                : navigation.navSections.find((section) => section.id === model.activeSectionId)
                    ?.title) ?? t('settings.breadcrumb.settings', 'Settings')
            }
            subPageTitle={
              model.settingsSearchQuery.trim()
                ? undefined
                : model.activeSectionId === 'general' && model.generalSubPage
                  ? getGeneralSubPageTitle(model.generalSubPage, t)
                  : model.activeSectionId === 'mcp-servers' && model.mcpServerSubPage
                    ? model.mcpServerSubPage.title
                    : undefined
            }
            onParent={() =>
              model.activeSectionId === 'mcp-servers'
                ? model.setMcpServerSubPage(null)
                : void actions.scrollToSection('general')
            }
            onClose={interactions.closeSettingsPageWithPromptGuard}
            headerActions={
              model.activeSectionId === 'general' ? (
                <RestoreDeviceDefaultsButton
                  updateSettings={model.updateSettings}
                  applyTheme={navigation.applyTheme}
                />
              ) : null
            }
            hostPicker={
              !model.isWebClient &&
              !isBotsSettingsSection(model.activeSectionId) &&
              shouldShowSettingsHostScopePicker(
                model.settingsHostScope,
                model.runtimeEnvironments
              ) ? (
                <SettingsHostScopePicker
                  scope={model.settingsHostScope}
                  environments={model.runtimeEnvironments}
                  onChoose={model.setSettingsHostChoice}
                />
              ) : null
            }
          />
          <div
            ref={interactions.setContentScrollNode}
            className={cn(
              'min-h-0 flex-1',
              // Why a stable gutter: pages that start or stop scrolling must not shift sideways.
              view.isFocusedShortcutsPane
                ? 'overflow-hidden'
                : 'overflow-y-auto scrollbar-sleek [scrollbar-gutter:stable]'
            )}
          >
            <div
              className={cn(
                'mx-auto flex w-full flex-col gap-6 px-8 pt-6',
                view.isFocusedShortcutsPane ? 'h-full pb-6' : 'pb-24',
                view.isFocusedSetupGuidePane || view.isWidePluginsPane
                  ? 'max-w-6xl'
                  : 'max-w-[784px]'
              )}
            >
              {navigation.visibleNavSections.length === 0 ? (
                <div className="flex min-h-[24rem] items-center justify-center rounded-2xl border border-dashed border-border/60 bg-card/30 text-sm text-muted-foreground">
                  {t(
                    'auto.components.settings.Settings.noSettingsFoundForQuery',
                    'No settings found for "{{value0}}"',
                    { value0: model.settingsSearchQuery.trim() }
                  )}
                </div>
              ) : (
                <SettingsContentScrollElementProvider value={interactions.contentScrollElement}>
                  <ActiveSettingsSectionProvider value={model.activeSectionId}>
                    {renderAgentsSettingsSection(context, t)}
                    {renderMcpServersSettingsSection(context, t)}
                    {renderOrchestrationSettingsSection(context, t)}
                    {renderLinearSettingsSection(context, t)}
                    {renderDesktopCapabilitySettingsSections(context, t)}
                    {renderSetupGuideSettingsSection(context, t)}
                    {renderGeneralSettingsSection(context, t)}
                    {renderWorkspaceCleanupSettingsSection(context, t)}
                    {renderIntegrationsSettingsSection(context, t)}
                    {renderBotsSettingsSections(context)}
                    {renderAutomationsSettingsSection(context, t)}
                    {renderSessionHistorySettingsSection(context, t)}
                    {renderGitSettingsSection(context, t)}
                    {renderTasksSettingsSection(context, t)}
                    {renderTerminalSettingsSection(context, t)}
                    {renderQuickCommandsSettingsSection(context, t)}
                    {renderBrowserSettingsSection(context, t)}
                    {renderFloatingWorkspaceSettingsSection(context, t)}
                    {renderAppearanceSettingsSection(context, t)}
                    {renderChatSettingsSection(context)}
                    {renderNotificationsSettingsSection(context, t)}
                    {renderShortcutsSettingsSection(context, t)}
                    {renderDeveloperPermissionsSettingsSection(context, t)}
                    {renderAdvancedSettingsSection(context, t)}
                    {renderExperimentalSettingsSection(context, t)}
                    {renderPluginsSettingsSection(context)}
                    {renderProjectSettingsSections(context, t)}
                  </ActiveSettingsSectionProvider>
                </SettingsContentScrollElementProvider>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
