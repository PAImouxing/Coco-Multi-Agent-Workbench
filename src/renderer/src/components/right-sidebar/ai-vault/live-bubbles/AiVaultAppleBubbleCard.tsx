import { useCallback, useMemo } from 'react'
import { ArrowUpRight, Check, Loader2, MessageCircle, ShieldAlert, X } from 'lucide-react'
import { SecuritySurface } from '@/components/ui/security-surface'
import { useAppStore } from '@/store/index'
import { cn } from '@/lib/class-names'
import { revealDashboardAgent } from '@/components/dashboard/navigation/reveal-dashboard-agent'
import { structuredAgentSessionTargetForTab } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { AiVaultLiveBubbleItem } from './ai-vault-live-bubbles-model'
import { useAiVaultStructuredApproval } from './use-ai-vault-structured-approval'
import { useSwipeToDismiss } from './use-swipe-to-dismiss'

function formatBubbleAge(timestamp: number): string {
  const deltaSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (deltaSec < 45) {
    return '刚刚'
  }
  const deltaMin = Math.floor(deltaSec / 60)
  if (deltaMin < 60) {
    return `${deltaMin} 分钟前`
  }
  const deltaHour = Math.floor(deltaMin / 60)
  return `${deltaHour} 小时前`
}

function agentBadgeLabel(agentType: string): string {
  switch (agentType.trim().toLowerCase()) {
    case 'antigravity':
      return 'Antigravity'
    case 'claude':
      return 'Claude'
    case 'codex':
      return 'Codex'
    case 'gemini':
      return 'Gemini'
    case '':
    case 'unknown':
      return 'Agent'
    default:
      return agentType
  }
}

function isDenyOptionLabel(label: string): boolean {
  return /\b(deny|decline|reject|cancel|no)\b|拒绝|取消|不允许/i.test(label)
}

function jumpToBubbleSession(item: AiVaultLiveBubbleItem): void {
  if (!item.worktreeId || !item.tabId) {
    return
  }
  const repoId = item.worktreeId.split('::')[0] ?? ''
  revealDashboardAgent({
    repoId,
    worktreeId: item.worktreeId,
    tabId: item.tabId,
    leafId: item.leafId ?? item.tabId,
    executionHostId: item.executionHostId ?? undefined
  })
}

function StructuredPermissionBubbleBody({
  item,
  sessionId,
  target,
  onJump
}: {
  item: AiVaultLiveBubbleItem
  sessionId: string
  target: RuntimeClientTarget
  onJump: () => void
}): React.JSX.Element {
  const { approval, detailPreview, isQuestion, isSubmitting, chooseOption } =
    useAiVaultStructuredApproval({ sessionId, target })

  const options = approval?.options ?? []
  const displayOptions = options.slice(0, 3)
  const hasMoreOptions = options.length > displayOptions.length
  const headline =
    approval?.title || (item.toolName ? `请求使用 ${item.toolName}` : '等待你的权限确认')
  const detail = detailPreview || item.preview

  return (
    <div className="mt-1.5 flex flex-col gap-2">
      <div className="text-xs font-medium leading-4 text-foreground">{headline}</div>
      {detail ? (
        <div className="truncate rounded-md border border-border/70 bg-muted/60 px-2 py-1 font-mono text-2xs leading-4 text-muted-foreground">
          {detail}
        </div>
      ) : null}

      {displayOptions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {displayOptions.map((option, index) => {
            const isDeny = isDenyOptionLabel(option.label)
            const isPrimary = index === 0 && !isDeny
            return (
              <button
                key={option.send}
                type="button"
                disabled={isSubmitting}
                onClick={(event) => {
                  event.stopPropagation()
                  chooseOption(option.send)
                }}
                className={cn(
                  'inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-2xs font-medium transition-colors motion-reduce:transition-none disabled:pointer-events-none disabled:opacity-55',
                  isPrimary
                    ? 'bg-primary text-primary-foreground shadow-xs hover:bg-primary/90'
                    : isDeny
                      ? 'text-muted-foreground hover:bg-accent hover:text-foreground'
                      : 'border border-question-option-border bg-secondary text-secondary-foreground hover:bg-accent'
                )}
              >
                {isSubmitting && isPrimary ? (
                  <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
                ) : isPrimary ? (
                  <Check className="size-3" />
                ) : null}
                <span className="max-w-30 truncate">{option.label}</span>
              </button>
            )
          })}
          {hasMoreOptions ? (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onJump()
              }}
              className="inline-flex h-6 items-center gap-0.5 rounded-full px-2 text-2xs text-muted-foreground transition-colors motion-reduce:transition-none hover:bg-accent hover:text-foreground"
            >
              更多
              <ArrowUpRight className="size-3" />
            </button>
          ) : null}
        </div>
      ) : (
        <div className="flex items-center pt-0.5">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              onJump()
            }}
            className="inline-flex h-6 items-center gap-1 rounded-full bg-agent-question/12 px-2.5 text-2xs font-medium text-agent-question-text transition-colors motion-reduce:transition-none hover:bg-agent-question/20"
          >
            <span>{isQuestion ? '前往回复' : '前往授权'}</span>
            <ArrowUpRight className="size-3" />
          </button>
        </div>
      )}
    </div>
  )
}

export function AiVaultAppleBubbleCard({
  item,
  stackIndex,
  collapsed,
  onExpandStack,
  onDismiss
}: {
  item: AiVaultLiveBubbleItem
  stackIndex: number
  collapsed: boolean
  onExpandStack: () => void
  onDismiss: (id: string) => void
}): React.JSX.Element {
  const isBehindInStack = collapsed && stackIndex > 0
  const isPermission = item.kind === 'permission'
  const structuredTarget = useMemo(() => {
    if (!isPermission || !item.structuredSession) {
      return null
    }
    return structuredAgentSessionTargetForTab(useAppStore.getState(), {
      worktreeId: item.structuredSession.worktreeId,
      executionHostId: item.structuredSession.executionHostId ?? undefined
    })
  }, [isPermission, item.structuredSession])

  const handleJump = useCallback(() => {
    jumpToBubbleSession(item)
  }, [item])

  const handleSwipeDismiss = useCallback(() => {
    onDismiss(item.id)
  }, [item.id, onDismiss])

  const swipe = useSwipeToDismiss({
    enabled: !isBehindInStack,
    onDismiss: handleSwipeDismiss
  })

  const handleCardClick = useCallback(() => {
    if (swipe.shouldSuppressClick()) {
      return
    }
    if (isBehindInStack) {
      onExpandStack()
      return
    }
    handleJump()
  }, [handleJump, isBehindInStack, onExpandStack, swipe])

  const cardStyle: React.CSSProperties = isBehindInStack
    ? {
        zIndex: 20 - stackIndex,
        transform: `scale(${stackIndex === 1 ? 0.955 : 0.91})`
      }
    : {
        zIndex: 30 - stackIndex,
        transform: swipe.offsetX !== 0 ? `translateX(${swipe.offsetX}px)` : undefined,
        opacity: swipe.offsetX !== 0 || swipe.isExiting ? swipe.opacity : undefined
      }

  const cardContent = (
    <div
      role="button"
      tabIndex={0}
      onClick={handleCardClick}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          handleCardClick()
        }
      }}
      {...swipe.handlers}
      style={cardStyle}
      className={cn(
        'group/apple-bubble relative flex w-full touch-pan-y cursor-pointer flex-col rounded-xl border px-3 py-2.5 text-left shadow-notice backdrop-blur-md reduce-effects:backdrop-blur-none motion-reduce:transition-none outline-none focus-visible:ring-2 focus-visible:ring-ring',
        swipe.isSwiping ? 'select-none transition-none' : 'transition-all duration-200 ease-out',
        isPermission
          ? 'border-question-card-border bg-(--notice-surface) hover:border-agent-question/60'
          : 'border-(--notice-border) bg-(--notice-surface) hover:border-border',
        isBehindInStack &&
          (stackIndex === 1
            ? '-mt-11 max-h-14 overflow-hidden opacity-85 hover:opacity-95'
            : '-mt-11 max-h-12 overflow-hidden opacity-60 hover:opacity-80')
      )}
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={cn(
              'flex size-5 shrink-0 items-center justify-center rounded-full',
              isPermission
                ? 'bg-agent-question/14 text-agent-question-text'
                : 'bg-secondary text-secondary-foreground'
            )}
          >
            {isPermission ? (
              <ShieldAlert className="size-3" />
            ) : (
              <MessageCircle className="size-3" />
            )}
          </span>
          <span className="truncate text-xs font-semibold text-foreground">{item.title}</span>
          <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-3xs font-medium text-muted-foreground">
            {agentBadgeLabel(item.agentType)}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <span className="text-3xs text-muted-foreground">{formatBubbleAge(item.timestamp)}</span>
          {!isBehindInStack ? (
            <button
              type="button"
              aria-label={isPermission ? '前往对应对话' : '关闭这条消息气泡'}
              onClick={(event) => {
                event.stopPropagation()
                if (isPermission) {
                  handleJump()
                } else {
                  onDismiss(item.id)
                }
              }}
              className="flex size-5 items-center justify-center rounded-full text-muted-foreground transition-colors motion-reduce:transition-none hover:bg-accent hover:text-foreground"
            >
              {isPermission ? <ArrowUpRight className="size-3" /> : <X className="size-3" />}
            </button>
          ) : null}
        </div>
      </div>

      {!isBehindInStack ? (
        isPermission ? (
          item.structuredSession && structuredTarget ? (
            <StructuredPermissionBubbleBody
              item={item}
              sessionId={item.structuredSession.sessionId}
              target={structuredTarget}
              onJump={handleJump}
            />
          ) : (
            <div className="mt-1.5 flex flex-col gap-2">
              <div className="text-xs font-medium leading-4 text-foreground">
                {item.toolName ? `请求执行 ${item.toolName}` : '等待你的权限确认'}
              </div>
              {item.preview ? (
                <div className="line-clamp-2 rounded-md border border-border/70 bg-muted/60 px-2 py-1 font-mono text-2xs leading-4 text-muted-foreground">
                  {item.preview}
                </div>
              ) : null}
              <div className="flex items-center pt-0.5">
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    handleJump()
                  }}
                  className="inline-flex h-6 items-center gap-1 rounded-full bg-agent-question/12 px-2.5 text-2xs font-medium text-agent-question-text transition-colors motion-reduce:transition-none hover:bg-agent-question/20"
                >
                  <span>前往授权</span>
                  <ArrowUpRight className="size-3" />
                </button>
              </div>
            </div>
          )
        ) : (
          <div className="mt-1 line-clamp-2 text-xs leading-4 text-muted-foreground">
            {item.preview || '代理已完成本轮回复，点击查看详情'}
          </div>
        )
      ) : null}
    </div>
  )

  return isPermission ? <SecuritySurface>{cardContent}</SecuritySurface> : cardContent
}
