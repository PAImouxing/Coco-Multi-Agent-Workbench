import React from 'react'
import { Check, RefreshCw } from 'lucide-react'
import type { CocoBuiltinAgentId } from './coco-agent-catalog'
import { CocoAgentIcon } from './CocoAgentIcons'
import type { CocoAgentEntry } from './coco-codex-shell-types'

export type OnboardingCatalogRow = {
  id: CocoBuiltinAgentId
  entry: CocoAgentEntry
  protocol: string
  installed: boolean
  alreadyAdded: boolean
  disabled: boolean
  alreadyVisible: boolean
}

function OnboardingUninstalledRow(props: {
  row: OnboardingCatalogRow
  metaSuffix: string
}): React.JSX.Element {
  const { row, metaSuffix } = props
  return (
    <div className="coco-onboard-row" data-disabled="true" role="listitem">
      <div className="coco-onboard-row-left">
        <span className="coco-onboard-checkbox" aria-hidden="true" />
        <CocoAgentIcon agent={row.entry} size={20} animated={false} />
        <div className="coco-onboard-row-info">
          <span className="coco-onboard-row-name">{row.entry.name}</span>
          <span className="coco-onboard-row-meta">
            {row.protocol} · {metaSuffix}
          </span>
        </div>
      </div>
      <span className="coco-onboard-tag" data-tone="off">
        未安装
      </span>
    </div>
  )
}

export function CocoOnboardingDetectBody(props: {
  totalSupported: number
  initialScanning: boolean
  scanning: boolean
  detectionFailed: boolean
  partialDetectWarning?: string | null
  isZeroCli: boolean
  installedRows: readonly OnboardingCatalogRow[]
  uninstalledRows: readonly OnboardingCatalogRow[]
  selectedSet: ReadonlySet<string>
  showMore: boolean
  onToggleRow: (id: string) => void
  onToggleShowMore: () => void
  onRescan: () => void
}): React.JSX.Element {
  const {
    totalSupported,
    initialScanning,
    scanning,
    detectionFailed,
    partialDetectWarning,
    isZeroCli,
    installedRows,
    uninstalledRows,
    selectedSet,
    showMore,
    onToggleRow,
    onToggleShowMore,
    onRescan
  } = props

  const visibleUninstalled = showMore ? uninstalledRows : uninstalledRows.slice(0, 2)
  const hiddenUninstalledCount = Math.max(0, uninstalledRows.length - visibleUninstalled.length)
  const scanBarTone =
    detectionFailed || Boolean(partialDetectWarning) || isZeroCli ? 'warn' : scanning ? 'off' : 'ok'
  const scanBarText = partialDetectWarning
    ? partialDetectWarning
    : scanning
      ? '正在扫描本机 PATH 与官方安装目录…'
      : detectionFailed
        ? installedRows.length > 0
          ? `重新检测失败，以下保留上次检测到的 ${installedRows.length} 个结果`
          : '本机代理检测未完成，请点击「重新检测」重试'
        : isZeroCli
          ? `已扫描 ${totalSupported} 个内置代理 · 检测到 0 个已安装`
          : `已扫描 ${totalSupported} 个内置代理 · 检测到 ${installedRows.length} 个已安装`

  return (
    <div className="coco-onboard-body">
      <div className="coco-onboard-scan-bar">
        <span className="coco-onboard-scan-summary">
          <span className="coco-onboard-dot" data-tone={scanBarTone} aria-hidden="true" />
          <span>{scanBarText}</span>
        </span>
        <button
          type="button"
          className="coco-onboard-rescan-btn"
          disabled={scanning}
          onClick={onRescan}
        >
          <RefreshCw size={12} className={scanning ? 'coco-v2-quota-spin' : undefined} />
          <span>{scanning ? '检测中…' : '重新检测'}</span>
        </button>
      </div>

      {initialScanning ? (
        <div className="coco-onboard-empty" role="status" aria-live="polite">
          <div className="coco-onboard-empty-title">正在检测本机已安装的 AI 工具…</div>
          <div className="coco-onboard-empty-desc">
            纯只读检查本机可执行路径，不会发起网络请求或修改系统配置。
          </div>
        </div>
      ) : detectionFailed && installedRows.length === 0 ? (
        <div className="coco-onboard-empty" role="alert">
          <div className="coco-onboard-empty-title">本机代理检测失败</div>
          <div className="coco-onboard-empty-desc">
            未能读取本机命令环境，暂无法确认已安装工具。请点击右上角「重新检测」重试，或直接改用官方
            / 中转站 API 令牌。
          </div>
        </div>
      ) : isZeroCli ? (
        <>
          <div className="coco-onboard-empty">
            <div className="coco-onboard-empty-title">本机暂未检测到已安装的 AI 命令行工具</div>
            <div className="coco-onboard-empty-desc">
              这在全新 Windows 很常见。你可以直接前往配置官方或中转站 API 令牌开始使用，或稍后安装
              Codex / Claude Code / Gemini 桌面端后再点击检测一键添加。
            </div>
          </div>
          {uninstalledRows.length > 0 ? (
            <div className="coco-onboard-more-wrap">
              <button type="button" className="coco-onboard-link-btn" onClick={onToggleShowMore}>
                {showMore ? '收起内置支持代理列表' : `查看全部 ${totalSupported} 个内置支持代理`}
              </button>
            </div>
          ) : null}
          {showMore ? (
            <div className="coco-onboard-list" role="list" aria-label="内置支持代理列表">
              {uninstalledRows.map((row) => (
                <OnboardingUninstalledRow
                  key={row.id}
                  row={row}
                  metaSuffix="后续安装后可重新检测添加"
                />
              ))}
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className="coco-onboard-list" role="list" aria-label="本机代理检测结果">
            {installedRows.map((row) => {
              const checked = row.alreadyVisible || selectedSet.has(row.id)
              const locked = row.alreadyVisible
              const tagLabel = row.alreadyVisible
                ? '已在侧栏'
                : row.disabled
                  ? '已禁用 · 可恢复'
                  : '已安装'
              const tagTone = row.alreadyVisible ? 'added' : row.disabled ? 'warn' : 'ok'
              return (
                <div key={row.id} role="listitem">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    className="coco-onboard-row"
                    data-selected={!locked && checked ? 'true' : 'false'}
                    data-disabled={locked ? 'true' : 'false'}
                    disabled={locked}
                    onClick={() => onToggleRow(row.id)}
                  >
                    <div className="coco-onboard-row-left">
                      <span
                        className="coco-onboard-checkbox"
                        data-checked={checked ? 'true' : 'false'}
                        aria-hidden="true"
                      >
                        {checked ? <Check size={11} strokeWidth={2.4} /> : null}
                      </span>
                      <CocoAgentIcon agent={row.entry} size={20} animated={false} />
                      <div className="coco-onboard-row-info">
                        <span className="coco-onboard-row-name">{row.entry.name}</span>
                        <span className="coco-onboard-row-meta">
                          {row.protocol}
                          {row.entry.commandOrUrl ? ` · ${row.entry.commandOrUrl}` : ''}
                        </span>
                      </div>
                    </div>
                    <span className="coco-onboard-tag" data-tone={tagTone}>
                      {tagLabel}
                    </span>
                  </button>
                </div>
              )
            })}

            {visibleUninstalled.map((row) => (
              <OnboardingUninstalledRow
                key={row.id}
                row={row}
                metaSuffix="后续安装可在「+ 添加代理」检出"
              />
            ))}
          </div>

          {uninstalledRows.length > 2 ? (
            <div className="coco-onboard-more-wrap">
              <button type="button" className="coco-onboard-link-btn" onClick={onToggleShowMore}>
                {showMore
                  ? '收起未安装代理'
                  : `查看其余 ${hiddenUninstalledCount} 个内置支持代理（共 ${totalSupported} 个）`}
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
