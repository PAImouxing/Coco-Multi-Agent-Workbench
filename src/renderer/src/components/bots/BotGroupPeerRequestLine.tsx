import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useUiLanguageRevision } from '@/i18n/use-ui-language-revision'
import { Button } from '@/components/ui/button'
import type { BotGroupMessage } from '../../../../shared/bots/bot-group'
import { botGroupPeerLine } from '../../../../shared/bots/bot-group-peer-line'

/** A bot-to-bot hand-off: who asked whom, or whose reply the asker read, between the owner's messages. */
export function BotGroupPeerRequestLine({
  message,
  onResumeHops
}: {
  message: BotGroupMessage
  onResumeHops?: (rootRequestId: string) => Promise<void>
}): React.JSX.Element {
  const t = useTranslate()
  useUiLanguageRevision()
  const [resuming, setResuming] = useState(false)
  const line = botGroupPeerLine(message)

  if (line.kind === 'paused') {
    const rootId = message.rootRequestId ?? message.id
    if (message.pausedResumed) {
      return (
        <p data-group-peer-request className="text-center text-xs text-chat-foreground-faint">
          {t('bots.groups.handoffsResumed', '已授权总指挥继续推进 (+3 轮)')}
        </p>
      )
    }
    return (
      <div
        data-group-peer-request
        className="flex flex-wrap items-center justify-center gap-2 rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs text-chat-foreground-faint"
      >
        <span>
          {message.text ||
            t(
              'bots.groups.handoffsPaused',
              'Paused after {{count}} hand-offs. Reply to continue.',
              line
            )}
        </span>
        {onResumeHops ? (
          <Button
            type="button"
            size="xs"
            variant="secondary"
            disabled={resuming}
            onClick={() => {
              setResuming(true)
              void onResumeHops(rootId).finally(() => setResuming(false))
            }}
          >
            {resuming ? '唤醒总指挥…' : '授权总指挥继续 (+3 轮)'}
          </Button>
        ) : null}
      </div>
    )
  }

  if (line.kind === 'escalated') {
    return (
      <p data-group-peer-request className="text-center text-xs text-chat-foreground-faint">
        {t('bots.groups.peerEscalated', '自动接力触顶，已转总指挥 {{to}} 诊断收口', line)}
      </p>
    )
  }

  if (line.kind === 'resumed') {
    return (
      <p data-group-peer-request className="text-center text-xs text-chat-foreground-faint">
        {t('bots.groups.peerResumed', '已授权总指挥 {{to}} 继续推进', line)}
      </p>
    )
  }

  return (
    <p data-group-peer-request className="text-center text-xs text-chat-foreground-faint">
      {line.kind === 'asked'
        ? t('bots.groups.peerAsked', '{{from}} asked {{to}}', line)
        : line.kind === 'told'
          ? t('bots.groups.peerTold', '{{from}} told {{to}}', line)
          : line.kind === 'read'
            ? t('bots.groups.peerReplyRead', "{{reader}} read {{peer}}'s reply", line)
            : line.kind === 'items'
              ? t('bots.groups.peerReadItems', '{{bot}} read an update to its items', line)
              : t('bots.groups.peerFollowedUp', '{{bot}} followed up', line)}
    </p>
  )
}
