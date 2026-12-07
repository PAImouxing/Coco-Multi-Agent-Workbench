import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GitBranch,
  ShieldCheck,
  Terminal as TerminalIcon
} from 'lucide-react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { getAllCocoAgents, useCocoCodexShellStore } from './coco-codex-shell-store'
import { CocoAgentIcon } from './CocoAgentIcons'

const MultiModelTeamPage = lazy(() => import('@/components/team-preset/MultiModelTeamPage'))

type RoleKey = 'commander' | 'advisor' | 'executor'

export function CocoTeamRoomView(props: {
  onOpenDiff: () => void
  onOpenTerminal: () => void
}): React.JSX.Element {
  const { onOpenDiff, onOpenTerminal } = props
  const teamGroups = useCocoCodexShellStore((s) => s.teamGroups)
  const activeTeamGroupId = useCocoCodexShellStore((s) => s.activeTeamGroupId)
  const adoptTeamOption = useCocoCodexShellStore((s) => s.adoptTeamOption)
  const updateTeamRole = useCocoCodexShellStore((s) => s.updateTeamRole)
  const customAgents = useCocoCodexShellStore((s) => s.customAgents)

  const [rolesExpanded, setRolesExpanded] = useState(true)
  const [blackboardExpanded, setBlackboardExpanded] = useState(true)
  const [showNativeManager, setShowNativeManager] = useState(false)
  const [roleMenu, setRoleMenu] = useState<{ role: RoleKey; left: number; top: number } | null>(
    null
  )
  const menuRef = useRef<HTMLDivElement | null>(null)

  const allAgents = useMemo(() => getAllCocoAgents(customAgents), [customAgents])
  const group = teamGroups.find((g) => g.id === activeTeamGroupId) ?? teamGroups[0]

  useEffect(() => {
    if (!roleMenu) {
      return
    }
    const onOutside = (event: MouseEvent): void => {
      if (
        menuRef.current &&
        event.target instanceof Node &&
        !menuRef.current.contains(event.target)
      ) {
        setRoleMenu(null)
      }
    }
    window.addEventListener('mousedown', onOutside)
    return () => window.removeEventListener('mousedown', onOutside)
  }, [roleMenu])

  const openRolePicker = (role: RoleKey, target: HTMLElement): void => {
    if (roleMenu?.role === role) {
      setRoleMenu(null)
      return
    }
    const rect = target.getBoundingClientRect()
    setRoleMenu({
      role,
      left: Math.max(16, Math.min(rect.left, window.innerWidth - 224)),
      top: rect.bottom + 6
    })
  }

  if (showNativeManager) {
    return (
      <div className="coco-v2-embedded-surface">
        <div className="coco-v2-compliance-banner">
          <span>正在使用 Orca 原生多模型编排配置视图</span>
          <button
            type="button"
            className="coco-v2-btn-secondary"
            onClick={() => setShowNativeManager(false)}
          >
            返回极简协同指挥室
          </button>
        </div>
        <Suspense fallback={null}>
          <MultiModelTeamPage />
        </Suspense>
      </div>
    )
  }

  const roleCards: {
    key: RoleKey
    title: string
    desc: string
    badge: string
    current: string
  }[] = [
    {
      key: 'commander',
      title: '总指挥',
      desc: '负责拆解任务、合并拍板与终审放行',
      badge: '只读黑板 + 合并权限',
      current: group.commander
    },
    {
      key: 'advisor',
      title: '军师',
      desc: '独立架构评审与方案 B 对比推演',
      badge: '独立 Worktree B',
      current: group.advisor
    },
    {
      key: 'executor',
      title: '执行',
      desc: '方案 A 主线实现与单测验证',
      badge: '独立 Worktree A',
      current: group.executor
    }
  ]

  return (
    <div className="coco-v2-page-scroll">
      <div className="coco-v2-page-inner">
        <div className="coco-v2-page-header">
          <div>
            <h1 className="coco-v2-page-title">{group.name}</h1>
            <p className="coco-v2-page-subtitle">
              所属项目：{group.projectName} · 独立 Worktree 隔离执行，互不干扰普通主对话页
            </p>
          </div>
          <div className="coco-v2-canvas-actions">
            <button
              type="button"
              className="coco-v2-btn-secondary"
              onClick={() => setRolesExpanded((v) => !v)}
            >
              {rolesExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              <span>本群角色配置</span>
            </button>
            <button
              type="button"
              className="coco-v2-btn-secondary"
              onClick={() => setShowNativeManager(true)}
            >
              底层编排管理
            </button>
          </div>
        </div>

        {rolesExpanded ? (
          <div className="coco-v2-grid-3">
            {roleCards.map((item) => {
              const matched = allAgents.find((a) => a.name === item.current)
              return (
                <div key={item.key} className="coco-v2-flat-card">
                  <div>
                    <h3 className="coco-v2-card-title">{item.title}</h3>
                    <p className="coco-v2-card-desc">{item.desc}</p>
                  </div>
                  <div className="coco-v2-card-foot">
                    <button
                      type="button"
                      className="coco-v2-select-trigger"
                      data-open={roleMenu?.role === item.key ? 'true' : 'false'}
                      onClick={(e) => openRolePicker(item.key, e.currentTarget)}
                    >
                      {matched ? <CocoAgentIcon agent={matched} /> : null}
                      <span>{item.current}</span>
                      <ChevronDown size={12} />
                    </button>
                    <span>{item.badge}</span>
                  </div>
                </div>
              )
            })}
          </div>
        ) : null}

        {/* 共享黑板折叠步骤 */}
        <div className="coco-v2-steps-card">
          <button
            type="button"
            className="coco-v2-steps-toggle"
            onClick={() => setBlackboardExpanded((v) => !v)}
          >
            <span>共享黑板 · 已同步 3 条隔离执行进展</span>
            <span>{blackboardExpanded ? '收起' : '展开'}</span>
          </button>
          {blackboardExpanded ? (
            <ul className="coco-v2-steps-list">
              <li>
                1. 总指挥（{group.commander}）已冻结接口契约并分配双路独立
                Worktree，消除并发写盘冲突。
              </li>
              <li>2. 执行（{group.executor}）已在 worktree-a 完成主实现并通过类型检查。</li>
              <li>3. 军师（{group.advisor}）已在 worktree-b 产出替代方案与边界审计清单。</li>
            </ul>
          ) : null}
        </div>

        {/* 双 Worktree 并行比稿拍板卡 */}
        <div className="coco-v2-grid-2">
          <div className="coco-v2-flat-card">
            <div>
              <h3 className="coco-v2-card-title">方案 A · {group.executor}（worktree-a）</h3>
              <p className="coco-v2-card-desc">
                最小改动路径，直接复用现有状态切片与原生 IPC，类型检查 0 报错，适合快速落地。
              </p>
            </div>
            <div className="coco-v2-card-foot">
              <span className="coco-v2-branch-pill">
                <GitBranch size={11} />
                <span>feat/team-option-a</span>
              </span>
              <div className="coco-v2-canvas-actions">
                <button type="button" className="coco-v2-btn-secondary" onClick={onOpenTerminal}>
                  <TerminalIcon size={12} />
                  <span>终端</span>
                </button>
                <button type="button" className="coco-v2-btn-secondary" onClick={onOpenDiff}>
                  查看 Diff
                </button>
                <button
                  type="button"
                  className="coco-v2-btn-primary"
                  onClick={() => adoptTeamOption(group.id, 'A')}
                >
                  {group.adoptedOption === 'A' ? '已采纳 A' : '采纳 A'}
                </button>
              </div>
            </div>
          </div>

          <div className="coco-v2-flat-card">
            <div>
              <h3 className="coco-v2-card-title">方案 B · {group.advisor}（worktree-b）</h3>
              <p className="coco-v2-card-desc">
                抽离独立适配器并补齐异常降级单测，改动面略宽但后续扩展维护成本更低。
              </p>
            </div>
            <div className="coco-v2-card-foot">
              <span className="coco-v2-branch-pill">
                <GitBranch size={11} />
                <span>feat/team-option-b</span>
              </span>
              <div className="coco-v2-canvas-actions">
                <button type="button" className="coco-v2-btn-secondary" onClick={onOpenTerminal}>
                  <TerminalIcon size={12} />
                  <span>终端</span>
                </button>
                <button type="button" className="coco-v2-btn-secondary" onClick={onOpenDiff}>
                  查看 Diff
                </button>
                <button
                  type="button"
                  className="coco-v2-btn-primary"
                  onClick={() => adoptTeamOption(group.id, 'B')}
                >
                  {group.adoptedOption === 'B' ? '已采纳 B' : '采纳 B'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 异构 2 轮终审门禁条 */}
        <div className="coco-v2-gate-bar">
          <span className="coco-v2-item-main">
            {group.adoptedOption ? <CheckCircle2 size={15} /> : <ShieldCheck size={15} />}
            <span>
              异构 2 轮终审门禁（最多 2 轮熔断防死循环）：
              {group.adoptedOption
                ? `已拍板方案 ${group.adoptedOption}，可进入合并与质检`
                : '等待用户拍板方案 A 或方案 B'}
            </span>
          </span>
          <span className="coco-v2-item-meta">状态：{group.status}</span>
        </div>
      </div>

      {roleMenu ? (
        <div
          ref={menuRef}
          className="coco-v2-popover"
          style={{ left: roleMenu.left, top: roleMenu.top, minWidth: 204 }}
          role="menu"
        >
          <div className="coco-v2-popover-title">指派代理</div>
          {allAgents.map((agent) => {
            const selectedName = group[roleMenu.role]
            return (
              <button
                key={agent.id}
                type="button"
                className="coco-v2-popover-btn"
                onClick={() => {
                  updateTeamRole(group.id, roleMenu.role, agent.name)
                  setRoleMenu(null)
                }}
              >
                <span className="coco-v2-item-main">
                  <CocoAgentIcon agent={agent} />
                  <span className="coco-v2-item-title">{agent.name}</span>
                </span>
                {selectedName === agent.name ? <Check size={14} /> : null}
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
