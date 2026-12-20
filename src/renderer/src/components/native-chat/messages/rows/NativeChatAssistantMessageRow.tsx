import { useContext } from 'react'
import { ShieldCheck } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { NativeChatCrossModelReviewContext } from '../actions/native-chat-cross-review-context'
import {
  formatDispatchedEffortBadge,
  NativeChatDispatchedEffortContext,
  resolveDispatchedEffortForMessage
} from '../actions/native-chat-dispatched-effort-context'
import { NativeChatInSubagentSheet } from '../../subagents/native-chat-subagent-sheet-context'
import { cn } from '@/lib/class-names'
import { quietBotAnswer } from '../../../../../../shared/bot-quiet-result'
import { useNativeChatBotAnswers } from './native-chat-bot-answer-context'
import { nativeChatAgentRowWords } from './native-chat-message-row-words'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import type { deriveNativeChatRowContent } from '../../../../../../shared/native-chat/transcript/row-content/native-chat-row-content'
import type { MessageRowProps } from './NativeChatMessageRow'
import { withLegacyNativeChatIdeasAsList } from '../../../../../../shared/native-chat/visuals/native-chat-visual-directive'
import { NativeChatPacedMarkdown } from '../../markdown/NativeChatPacedMarkdown'
import { NATIVE_CHAT_QUOTE_SOURCE_PROPS } from '../../../../../../shared/native-chat/input/quotes/native-chat-quote-selection'
import { NativeChatToolRun } from '../../tools/runs/NativeChatToolRun'
import {
  NativeChatCodeBlock,
  NativeChatPlainCodeBlock
} from '../../markdown/code/NativeChatCodeBlock'
import { NativeChatAgentControls } from '../actions/NativeChatAgentControls'
import { NativeChatImageAttachments } from '../../media/images/NativeChatImageAttachments'
import { NativeChatForkAction } from '../actions/NativeChatForkAction'
import type { useNativeChatWorkRun } from '../../tools/runs/use-native-chat-work-run'
import { useTranslate } from '@/i18n/use-translate'
import { NativeChatGalleryMessageContext } from '../../media/images/gallery/native-chat-image-gallery-context'

function messageIsStreaming(
  message: NativeChatMessage,
  working: boolean | undefined,
  trailing: boolean | undefined
): boolean {
  return (
    message.role === 'assistant' &&
    working === true &&
    trailing === true &&
    message.blocks.at(-1)?.type === 'text'
  )
}

export function NativeChatAssistantMessageRow({
  props,
  content,
  run,
  rowRef,
  scrollToTop
}: {
  props: MessageRowProps
  content: ReturnType<typeof deriveNativeChatRowContent>
  run: ReturnType<typeof useNativeChatWorkRun>
  rowRef: React.RefObject<HTMLDivElement | null>
  scrollToTop: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const {
    message,
    activeTurnIsWorking,
    trailingRun,
    continuesTurn = false,
    endsResponse,
    latestResponse = true,
    actionsHang = false,
    runtimeContext,
    fork
  } = props
  const { prose, hasImages } = content
  const toolRun = toolRunProps(props, content, run)
  const isSystem = message.role === 'system'
  // The same words slot construction chooses the turn's action holder by; Copy needs them.
  const words = nativeChatAgentRowWords(message, t)
  const streaming = messageIsStreaming(message, activeTurnIsWorking, trailingRun)
  const inBotChat = useNativeChatBotAnswers()
  const quiet = quietBotAnswer(words, {
    botAnswer: inBotChat && message.role === 'assistant',
    streaming,
    inAutomationTurn: props.inAutomationTurn === true,
    inActingTurn: props.inActingTurn === true
  })
  const shownWords = withLegacyNativeChatIdeasAsList(quiet.words)
  // Hide controls on system asides and the still-working frontier, where more content may arrive. In
  // a turn they belong to its holder, which may draw only images when folding hid its words.
  // A subagent's sheet is read-only history: its rows offer no turn actions.
  const inSheet = useContext(NativeChatInSubagentSheet)
  const dispatchedEffortMap = useContext(NativeChatDispatchedEffortContext)
  const dispatchedEffort = resolveDispatchedEffortForMessage(dispatchedEffortMap, message.id)
  const dispatchedEffortBadge = !isSystem ? formatDispatchedEffortBadge(dispatchedEffort) : null
  const showControls =
    !isSystem &&
    !inSheet &&
    (endsResponse ?? (words.length > 0 && !continuesTurn)) &&
    (words.length > 0 || hasImages) &&
    activeTurnIsWorking !== true

  return (
    <div
      ref={rowRef}
      // The context menu offers Copy message only where the row's controls offer Copy.
      data-native-chat-message-id={showControls && words.length > 0 ? message.id : undefined}
      data-native-chat-message-tone={isSystem ? 'faint' : undefined}
      className={cn(
        'group relative max-w-full select-text text-sm leading-relaxed text-chat-foreground',
        isSystem && 'text-xs text-chat-foreground-faint'
      )}
    >
      <NativeChatImageAttachments
        blocks={prose}
        runtimeContext={runtimeContext}
        enablePreview={runtimeContext !== undefined}
      />
      {shownWords ? (
        <NativeChatPacedMarkdown
          rowKey={message.id}
          data-native-chat-find-entry={isSystem ? undefined : message.id}
          savedRevision={message.journalRevision}
          content={shownWords}
          variant="document"
          className="text-sm"
          renderCodeBlock={isSystem ? NativeChatPlainCodeBlock : NativeChatCodeBlock}
          linkifyFilePaths
          {...(isSystem ? {} : NATIVE_CHAT_QUOTE_SOURCE_PROPS)}
          visualMessageId={message.role === 'assistant' ? message.id : undefined}
          reportFirstPaint={message.role === 'assistant' && !inSheet}
          // Only the live turn’s prose frontier can be mid-sentence; structured rows have no per-row streaming flag.
          streaming={streaming}
        />
      ) : null}
      {quiet.nothingToReport ? (
        <p className="text-xs text-chat-foreground-faint">
          {t('bots.chat.nothingToReport', 'Nothing to report')}
        </p>
      ) : null}
      {/* Tool runs rebuild and reorder their images as reads finish. */}
      {toolRun ? (
        <NativeChatGalleryMessageContext value={null}>
          <NativeChatToolRun {...toolRun} />
        </NativeChatGalleryMessageContext>
      ) : null}
      {showControls ? (
        <NativeChatAgentControls
          markdown={words}
          timestamp={message.timestamp}
          onScrollToTop={scrollToTop}
          metaLabel={dispatchedEffortBadge}
          metaTitle={
            dispatchedEffortBadge
              ? '客户端实际下发给 Codex 的推理档位（不篡改模型回复，不注入系统提示词）'
              : undefined
          }
          action={
            <NativeChatAssistantExtraActions
              messageId={message.id}
              words={words}
              authorModel={message.model}
              forkNode={fork ? <NativeChatForkAction itemId={message.id} fork={fork} /> : null}
            />
          }
          className={cn(
            'w-fit select-none',
            !latestResponse &&
              fork?.pendingItemId !== message.id &&
              'transition-opacity can-hover:pointer-events-none can-hover:opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100',
            // They hang into the gap below only above the next turn's opening row. Never in a
            // section, which keeps them inside its border.
            actionsHang && '-mb-1'
          )}
        />
      ) : null}
    </div>
  )
}

function NativeChatAssistantExtraActions(props: {
  messageId: string
  words: string
  authorModel?: string
  forkNode: React.ReactNode
}): React.JSX.Element | null {
  const onCrossModelReview = useContext(NativeChatCrossModelReviewContext)
  const canReview = Boolean(onCrossModelReview && props.words.trim().length > 0)
  if (!props.forkNode && !canReview) {
    return null
  }
  return (
    <>
      {props.forkNode}
      {canReview ? (
        <Tooltip>
          <TooltipTrigger asChild aria-describedby={undefined}>
            <button
              type="button"
              onClick={() =>
                onCrossModelReview?.({
                  messageId: props.messageId,
                  assistantMarkdown: props.words,
                  authorModel: props.authorModel
                })
              }
              aria-label="跨模型只读评审"
              className="flex size-6 shrink-0 items-center justify-center rounded-md text-chat-foreground-faint transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ShieldCheck className="size-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4}>
            跨模型只读评审
          </TooltipContent>
        </Tooltip>
      ) : null}
    </>
  )
}

function toolRunProps(
  props: MessageRowProps,
  content: ReturnType<typeof deriveNativeChatRowContent>,
  run: ReturnType<typeof useNativeChatWorkRun>
): React.ComponentProps<typeof NativeChatToolRun> | null {
  if (
    !run &&
    content.tools.length === 0 &&
    content.subagentGroups.length === 0 &&
    content.backgroundTasks.length === 0
  ) {
    return null
  }
  return {
    blocks: run?.blocks ?? content.tools,
    previousTodoWrite: props.previousTodoWrite,
    previousUpdatePlan: props.previousUpdatePlan,
    revealedDiff: run ? run.revealedDiff : props.revealedDiff,
    onRevealDiff: props.onScrollMessageToTop,
    subagentGroups: content.subagentGroups,
    onOpenSubagent: props.onOpenSubagent,
    backgroundTasks: content.backgroundTasks,
    followsProse: content.markdown.length > 0 || content.hasImages,
    expandSignal: props.expandSignal,
    activeTurnIsWorking: props.activeTurnIsWorking,
    trailing: props.trailingRun,
    disclosureId: props.message.id,
    asides: run?.asides,
    runtimeContext: props.runtimeContext
  }
}
