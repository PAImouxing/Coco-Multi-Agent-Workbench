import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check } from 'lucide-react'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { nativeChatModelDescription } from './native-chat-model-description'
import { useTranslate } from '@/i18n/use-translate'
import type {
  SessionOptionsCliUpdate,
  SessionOptionSelectChoice
} from '../../../../../../../shared/native-chat/input/native-chat-session-options'
import type { AntigravityOrchestratorSettings } from '../../../../../../../shared/agent-accounts/antigravity/antigravity-orchestrator-settings'
import { nativeChatSessionChoiceLabel } from '../../../../../../../shared/native-chat/input/session-options/native-chat-session-option-labels'
import {
  nativeChatModelSearchIndex,
  nativeChatModelSearchMatcher,
  nativeChatModelSearchText
} from '../../../../../../../shared/native-chat/input/session-options/native-chat-model-search'
import { CocoAgentIconById } from '../../../../coco-codex-shell/CocoAgentIcons'
import { sayNativeChatSessionOptionTranslated as say } from './native-chat-session-option-labels-text'
import { NativeChatSessionOptionChoiceBody } from './NativeChatSessionOptionChoiceBody'
import { NativeChatSessionOptionWriteGroup } from './NativeChatSessionOptionWriteGroup'
import { AgentPickerLegacyModelsToggle } from '../../../../agent/AgentPickerLegacyModelsToggle'
import { useLegacyModelsExpanded } from '../../../../agent/use-legacy-models-expanded'
import { NativeChatModelNeedsCliUpdateRow } from './NativeChatModelNeedsCliUpdateRow'
import {
  computeOrchestratorSubmenuPosition,
  formatOrchestratorEffortLabel,
  partitionAntigravityOrchestratorChoices,
  type SubmenuPlacementResult
} from './antigravity-orchestrator-menu'
import { AntigravityOrchestratorSettingsModal } from './AntigravityOrchestratorSettingsModal'

type NativeChatModelComboboxProps = {
  choices: readonly SessionOptionSelectChoice[]
  currentValue: string | undefined
  /** Choices stay listed and searchable, but cannot be picked. */
  readOnly: boolean
  readOnlyReason: string | null
  /** A write is in flight; the rows take no pick until it settles, and the search stays usable. */
  busy: boolean
  /** Called for a model other than the current one; the list stays as it is. */
  onSelect: (value: string) => void
  /** The chat host's own CLI, too old for models on Orca's list. */
  cliUpdate?: SessionOptionsCliUpdate
  /** Override search placeholder, e.g. "Search Claude models…" inside the many-harness switcher. */
  placeholder?: string
  /** Optional host-managed orchestrator settings modal opener so closing the popover keeps the modal mounted. */
  onOpenOrchestratorSettings?: () => void
  /** Optional cached orchestrator summary synced from `settings.json`. */
  orchestratorSettings?: AntigravityOrchestratorSettings | null
}

export function NativeChatModelCombobox({
  choices,
  currentValue,
  readOnly,
  readOnlyReason,
  busy,
  onSelect,
  cliUpdate,
  placeholder,
  onOpenOrchestratorSettings,
  orchestratorSettings
}: NativeChatModelComboboxProps): React.JSX.Element {
  const t = useTranslate()
  const searchLabel =
    placeholder ?? t('components.native-chat.composer.searchModels', 'Search models…')
  const rootRef = useRef<HTMLDivElement>(null)
  const orchRowRef = useRef<HTMLButtonElement>(null)
  const orchCloseTimerRef = useRef<number | null>(null)
  const search = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [orchSubmenuOpen, setOrchSubmenuOpen] = useState(false)
  const [orchSubmenuPos, setOrchSubmenuPos] = useState<SubmenuPlacementResult | null>(null)
  const [localSettingsOpen, setLocalSettingsOpen] = useState(false)
  const [localOrchSettings, setLocalOrchSettings] =
    useState<AntigravityOrchestratorSettings | null>(null)
  const [legacyExpanded, toggleLegacy] = useLegacyModelsExpanded(
    choices.some((choice) => choice.value === currentValue && choice.legacy)
  )
  const matcher = useMemo(() => nativeChatModelSearchMatcher(query), [query])
  // A query of only "/" or "-" filters nothing, so it browses rather than revealing search-only rows.
  const searching = matcher !== null
  // Built on a list's first search and reused after; cmdk asks for every row on every keystroke.
  const searchTexts = searching
    ? nativeChatModelSearchIndex(choices, (choice) => nativeChatSessionChoiceLabel(choice, say))
    : null
  // Why not cmdk's scorer: it matches scattered letters and reorders the host's list.
  const modelChoiceFilter = (value: string, search: string, keywords?: string[]): number => {
    const matches = search === query ? matcher : nativeChatModelSearchMatcher(search)
    if (!matches) {
      return 1
    }
    const text = searchTexts?.get(value) ?? nativeChatModelSearchText([value, ...(keywords ?? [])])
    return matches(text) ? 1 : 0
  }
  // Membership ignores the selection, so picking a model never moves rows in the open list.
  const folded = (choice: SessionOptionSelectChoice) => !searching && Boolean(choice.legacy)
  // The current value stays listed even while a pending pick still carries its hidden flag.
  const listed = choices.filter(
    (choice) => searching || !choice.hidden || choice.value === currentValue
  )
  const legacyChoices = listed.filter(folded)
  const visibleRegularCandidates = listed.filter((choice) => !folded(choice))
  const { orchestratorItems, regularChoices } = useMemo(
    () =>
      searching
        ? { orchestratorItems: [], regularChoices: visibleRegularCandidates }
        : partitionAntigravityOrchestratorChoices(visibleRegularCandidates, (choice) =>
            nativeChatSessionChoiceLabel(choice, say)
          ),
    [searching, visibleRegularCandidates]
  )
  const hasOrchestratorGroup = !searching && orchestratorItems.length > 0
  const activeOrchestrator = orchestratorItems.find((item) => item.choice.value === currentValue)
  const effectiveOrchSettings = orchestratorSettings ?? localOrchSettings

  useEffect(() => {
    if (!hasOrchestratorGroup || orchestratorSettings !== undefined) {
      return
    }
    const reader = window.api?.antigravityAccounts?.readOrchestratorSettings
    if (!reader) {
      return
    }
    let cancelled = false
    void reader()
      .then((snap) => {
        if (!cancelled) {
          setLocalOrchSettings(snap.orchestrator)
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [hasOrchestratorGroup, orchestratorSettings])

  const cancelOrchCloseTimer = useCallback(() => {
    if (orchCloseTimerRef.current !== null) {
      window.clearTimeout(orchCloseTimerRef.current)
      orchCloseTimerRef.current = null
    }
  }, [])

  const scheduleOrchClose = useCallback(() => {
    cancelOrchCloseTimer()
    orchCloseTimerRef.current = window.setTimeout(() => {
      setOrchSubmenuOpen(false)
      orchCloseTimerRef.current = null
    }, 140)
  }, [cancelOrchCloseTimer])

  useEffect(() => () => cancelOrchCloseTimer(), [cancelOrchCloseTimer])

  const openOrchSubmenu = useCallback(() => {
    cancelOrchCloseTimer()
    const rowEl = orchRowRef.current
    const parentEl =
      rowEl?.closest<HTMLElement>('[data-radix-popper-content-wrapper]') ?? rootRef.current ?? rowEl
    if (rowEl && parentEl) {
      const parentRect = parentEl.getBoundingClientRect()
      const rowRect = rowEl.getBoundingClientRect()
      setOrchSubmenuPos(
        computeOrchestratorSubmenuPosition({
          parentRect,
          rowRect,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight
        })
      )
    } else {
      setOrchSubmenuPos({ left: 16, top: 16, placement: 'right' })
    }
    setOrchSubmenuOpen(true)
  }, [cancelOrchCloseTimer])

  useEffect(() => {
    if (!orchSubmenuOpen) {
      return
    }
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOrchSubmenuOpen(false)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [orchSubmenuOpen])

  const handleOpenOrchSettings = (): void => {
    cancelOrchCloseTimer()
    setOrchSubmenuOpen(false)
    if (onOpenOrchestratorSettings) {
      onOpenOrchestratorSettings()
    } else {
      setLocalSettingsOpen(true)
    }
  }

  const plannerSummaryName =
    activeOrchestrator?.displayName ??
    effectiveOrchSettings?.plannerModel ??
    orchestratorItems[0]?.displayName ??
    'Gemini 4 Neon'
  const plannerEffortLabel = formatOrchestratorEffortLabel(effectiveOrchSettings?.plannerEffort)
  const executorSummary = `${effectiveOrchSettings?.executorModel ?? 'Gemini 4 Hydrogen'} ${formatOrchestratorEffortLabel(effectiveOrchSettings?.executorEffort)}`

  // A model the CLI already lists is pickable, whatever the list says it needs.
  const needsUpdate = cliUpdate
    ? cliUpdate.models.filter((model) => !choices.some((choice) => choice.value === model.id))
    : []
  const renderChoice = (choice: SessionOptionSelectChoice) => {
    const label = nativeChatSessionChoiceLabel(choice, say)
    const current = choice.value === currentValue
    return (
      <CommandItem
        key={choice.value}
        value={choice.value}
        keywords={[label, choice.description ?? '']}
        selection="palette"
        disabled={readOnly}
        aria-current={current || undefined}
        onSelect={() => {
          if (!current) {
            onSelect(choice.value)
          }
        }}
      >
        <NativeChatSessionOptionChoiceBody
          label={label}
          description={nativeChatModelDescription(choice.value, choice.description, t)}
        />
        {/* Reserve the check slot so selecting a model cannot rewrap its label. */}
        <span className="ml-auto flex size-3.5 shrink-0 items-center justify-center">
          {current ? <Check className="size-3.5 text-muted-foreground" /> : null}
        </span>
      </CommandItem>
    )
  }
  return (
    <div ref={rootRef}>
      <Command
        surface="inline"
        density="menu"
        label={searchLabel}
        filter={modelChoiceFilter}
        defaultValue={currentValue}
      >
        <CommandInput
          ref={search}
          placeholder={searchLabel}
          value={query}
          onValueChange={setQuery}
        />
        {readOnly && readOnlyReason ? (
          <div className="px-3 py-1.5 text-xs text-muted-foreground">{readOnlyReason}</div>
        ) : null}
        <CommandList
          animateHeight
          className="max-h-[min(233px,60vh)] h-[min(var(--cmdk-list-height),233px,60vh)]"
          // cmdk rows override inherited aria-disabled, so announce pending writes on the list too.
          aria-busy={busy}
          // Keep focus in search; model changes can remove or disable the clicked option.
          onMouseDown={(event) => {
            event.preventDefault()
            search.current?.focus()
          }}
        >
          <CommandEmpty>
            {t('components.native-chat.composer.noModelsMatch', 'No models match your search.')}
          </CommandEmpty>
          <NativeChatSessionOptionWriteGroup busy={busy}>
            <CommandGroup>
              {hasOrchestratorGroup ? (
                <button
                  ref={orchRowRef}
                  type="button"
                  className="coco-orch-parent-row"
                  data-testid="antigravity-orchestrator-row"
                  data-active={orchSubmenuOpen ? 'true' : 'false'}
                  data-selected={activeOrchestrator ? 'true' : 'false'}
                  aria-haspopup="menu"
                  aria-expanded={orchSubmenuOpen}
                  onMouseEnter={openOrchSubmenu}
                  onMouseLeave={scheduleOrchClose}
                  onClick={(event) => {
                    event.stopPropagation()
                    if (orchSubmenuOpen) {
                      setOrchSubmenuOpen(false)
                    } else {
                      openOrchSubmenu()
                    }
                  }}
                >
                  <span className="coco-orch-parent-left">
                    <span className="coco-orch-title">编排器</span>
                    <span className="coco-orch-sub">
                      · {plannerSummaryName} {plannerEffortLabel}
                    </span>
                    <span className="coco-orch-new-pill">新</span>
                  </span>
                  <span className="coco-orch-chevron" aria-hidden="true">
                    ›
                  </span>
                </button>
              ) : null}
              {/* One keyed array, so a row moving between sections keeps its highlight. */}
              {[
                ...(cliUpdate
                  ? needsUpdate.map((model) => (
                      <NativeChatModelNeedsCliUpdateRow
                        key={`cli-update:${model.id}`}
                        model={model}
                        update={cliUpdate}
                      />
                    ))
                  : []),
                ...regularChoices.map(renderChoice),
                ...(legacyExpanded ? legacyChoices.map(renderChoice) : []),
                <AgentPickerLegacyModelsToggle
                  key="legacy-toggle"
                  total={legacyChoices.length}
                  expanded={legacyExpanded}
                  selection="palette"
                  onToggle={toggleLegacy}
                />
              ]}
            </CommandGroup>
          </NativeChatSessionOptionWriteGroup>
        </CommandList>
      </Command>
      {hasOrchestratorGroup && orchSubmenuOpen && orchSubmenuPos && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="coco-orch-submenu"
              role="menu"
              aria-label="编排器规划模型"
              data-testid="antigravity-orchestrator-submenu"
              data-placement={orchSubmenuPos.placement}
              style={{ left: `${orchSubmenuPos.left}px`, top: `${orchSubmenuPos.top}px` }}
              onMouseEnter={cancelOrchCloseTimer}
              onMouseLeave={scheduleOrchClose}
              onMouseDown={(event) => event.stopPropagation()}
            >
              <div className="coco-orch-submenu-header">选择本对话的编排器规划模型</div>
              {orchestratorItems.map((item) => {
                const isCurrent = item.choice.value === currentValue
                return (
                  <button
                    key={item.choice.value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isCurrent}
                    disabled={readOnly || busy}
                    className="coco-orch-subitem"
                    data-active={isCurrent ? 'true' : 'false'}
                    data-orchestrator-model-id={item.choice.value}
                    onClick={(event) => {
                      event.stopPropagation()
                      setOrchSubmenuOpen(false)
                      if (!isCurrent) {
                        onSelect(item.choice.value)
                      }
                    }}
                  >
                    <span className="coco-orch-subitem-left">
                      <CocoAgentIconById agentId="gemini" size={14} botState="idle" />
                      <span>{item.displayName}</span>
                    </span>
                    <span className="coco-orch-subitem-check" aria-hidden="true">
                      {isCurrent ? '✓' : '›'}
                    </span>
                  </button>
                )
              })}
              <div className="coco-orch-submenu-footer">
                <button
                  type="button"
                  role="menuitem"
                  className="coco-orch-subitem coco-orch-settings-trigger"
                  data-testid="antigravity-orchestrator-settings-trigger"
                  onClick={(event) => {
                    event.stopPropagation()
                    handleOpenOrchSettings()
                  }}
                >
                  <span>⚙ 执行器：{executorSummary}</span>
                  <span>设置 ›</span>
                </button>
              </div>
            </div>,
            document.body
          )
        : null}
      {!onOpenOrchestratorSettings ? (
        <AntigravityOrchestratorSettingsModal
          open={localSettingsOpen}
          onClose={() => setLocalSettingsOpen(false)}
          onSaved={(saved) => setLocalOrchSettings(saved)}
        />
      ) : null}
    </div>
  )
}
