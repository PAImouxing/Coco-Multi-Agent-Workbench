import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Blocks,
  Clock,
  Home,
  MessageSquarePlus,
  Plus,
  Radar,
  Search,
  Settings,
  Sparkles,
  Users
} from 'lucide-react'
import { toast } from 'sonner'
import { normalizeMultiModelTeamWorkspace } from '../../../../shared/orchestration/multi-model-team-groups'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { useAppStore } from '@/store/index'
import { CocoAgentIcon } from './CocoAgentIcons'
import { useCocoVisibleAgents } from './coco-agent-capability-routing'
import { openCocoGeneralSettings } from './coco-api-tokens-client'
import { useCocoCodexShellStore } from './coco-codex-shell-store'

type PaletteCommand = {
  id: string
  group: '导航与动作' | '切换代理' | '多 Bot 协同群组' | '最近对话'
  title: string
  subtitle?: string
  keywords: string
  icon: React.ReactNode
  run: () => void
}

export function CocoCommandPalette(): React.JSX.Element | null {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const recentSessions = useCocoCodexShellStore((s) => s.recentSessions)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const setActiveCustomizeTab = useCocoCodexShellStore((s) => s.setActiveCustomizeTab)
  const setActiveDrawer = useCocoCodexShellStore((s) => s.setActiveDrawer)
  const setActiveAgentId = useCocoCodexShellStore((s) => s.setActiveAgentId)
  const setSelectedTeamMemberId = useCocoCodexShellStore((s) => s.setSelectedTeamMemberId)
  const openAddAgentModal = useCocoCodexShellStore((s) => s.openAddAgentModal)
  const setOnboardingDetectModalOpen = useCocoCodexShellStore((s) => s.setOnboardingDetectModalOpen)
  const createSession = useCocoCodexShellStore((s) => s.createSession)
  const selectSession = useCocoCodexShellStore((s) => s.selectSession)

  const rawTeamWorkspace = useAppStore((s) => s.settings?.multiModelTeamWorkspace)
  const updateSettings = useAppStore((s) => s.updateSettings)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const isModK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k'
      if (isModK) {
        const shellState = useCocoCodexShellStore.getState()
        if (!open && (shellState.onboardingDetectModalOpen || shellState.customAgentModalOpen)) {
          return
        }
        event.preventDefault()
        setOpen((prev) => {
          const next = !prev
          if (next) {
            setQuery('')
            setActiveIndex(0)
          }
          return next
        })
        return
      }
      if (event.key === 'Escape' && open) {
        event.preventDefault()
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const teamWorkspace = useMemo(
    () => normalizeMultiModelTeamWorkspace(rawTeamWorkspace),
    [rawTeamWorkspace]
  )
  const allAgents = useCocoVisibleAgents()

  const allCommands = useMemo<PaletteCommand[]>(() => {
    const navCommands: PaletteCommand[] = [
      {
        id: 'nav:new-chat',
        group: '导航与动作',
        title: '新建对话',
        subtitle: allAgents.length > 0 ? '在当前代理下开启空白会话' : '请先检测并添加至少一个代理',
        keywords: 'new chat session 新建 对话',
        icon: <MessageSquarePlus size={14} />,
        run: () => {
          setActiveDrawer(null)
          if (allAgents.length === 0) {
            setOnboardingDetectModalOpen(true)
            toast.info('请先添加至少一个代理后再新建对话')
            return
          }
          const latestActive = useCocoCodexShellStore.getState().activeAgentId
          if (!allAgents.some((item) => item.id === latestActive)) {
            setActiveAgentId(allAgents[0].id)
          }
          createSession()
        }
      },
      {
        id: 'nav:chat',
        group: '导航与动作',
        title: '前往主页对话',
        subtitle: '切换回主对话工作区',
        keywords: 'home chat 主页 对话',
        icon: <Home size={14} />,
        run: () => setActiveSection('chat')
      },
      {
        id: 'nav:team',
        group: '导航与动作',
        title: '前往多 Bot 协同',
        subtitle: '查看与配置多模型协同群组',
        keywords: 'team bot group 多模型 协同 群组',
        icon: <Users size={14} />,
        run: () => {
          setSelectedTeamMemberId(null)
          setActiveSection('team')
        }
      },
      {
        id: 'nav:automations',
        group: '导航与动作',
        title: '前往定时任务总控',
        subtitle: '管理后台定时调度与主进程安全熔断',
        keywords: 'automation cron schedule 定时 任务',
        icon: <Clock size={14} />,
        run: () => setActiveSection('automations')
      },
      {
        id: 'nav:customize-skills',
        group: '导航与动作',
        title: '自定义 · 技能（Skills）',
        subtitle: '查看本机代理目录扫描技能与宿主托管技能',
        keywords: 'customize skill skills 自定义 技能 托管',
        icon: <Sparkles size={14} />,
        run: () => {
          setActiveCustomizeTab('skills')
          setActiveSection('customize')
        }
      },
      {
        id: 'nav:customize-plugins',
        group: '导航与动作',
        title: '自定义 · 插件与主题',
        subtitle: '管理本机已安装的宿主插件与配色主题扩展',
        keywords: 'customize plugin theme 自定义 插件 主题',
        icon: <Blocks size={14} />,
        run: () => {
          setActiveCustomizeTab('plugins')
          setActiveSection('customize')
        }
      },
      {
        id: 'nav:settings',
        group: '导航与动作',
        title: '打开客户端设置',
        subtitle: '网络、模型、外观与工作区配置',
        keywords: 'settings preferences 设置',
        icon: <Settings size={14} />,
        run: () => openCocoGeneralSettings()
      },
      {
        id: 'nav:detect-local-agents',
        group: '导航与动作',
        title: '检测本机 AI 代理',
        subtitle: '扫描本机已安装的 44 个内置工具并按需加入侧栏',
        keywords: 'detect scan onboard local agent 检测 扫描 本机 代理',
        icon: <Radar size={14} />,
        run: () => setOnboardingDetectModalOpen(true)
      },
      {
        id: 'nav:add-agent',
        group: '导航与动作',
        title: '添加代理',
        subtitle: '接入本机代理或配置官方 / 中转站 API 令牌',
        keywords: 'add custom agent api token 自定义 添加 代理 令牌 模型',
        icon: <Plus size={14} />,
        run: () => openAddAgentModal('builtin')
      }
    ]

    const agentCommands: PaletteCommand[] = allAgents.map((agent) => ({
      id: `agent:${agent.id}`,
      group: '切换代理',
      title: agent.name,
      subtitle:
        agent.kind === 'web'
          ? '网页端 · 人工访问'
          : agent.kind === 'api'
            ? `API 直连 · ${agent.commandOrUrl || '加密令牌'}`
            : agent.commandOrUrl || '本机 CLI',
      keywords: `${agent.id} ${agent.name} ${agent.commandOrUrl || ''} agent 代理`,
      icon: <CocoAgentIcon agent={agent} size={15} />,
      run: () => {
        setActiveAgentId(agent.id)
        setActiveDrawer(null)
        setActiveSection('chat')
      }
    }))

    const groupCommands: PaletteCommand[] = teamWorkspace.groups.map((group) => ({
      id: `group:${group.id}`,
      group: '多 Bot 协同群组',
      title: group.name,
      subtitle: group.projectDir || `总管：${group.commanderAgent}`,
      keywords: `${group.name} ${group.commanderAgent} ${group.projectDir || ''} group 群`,
      icon: <Users size={14} />,
      run: () => {
        setSelectedTeamMemberId(null)
        void updateSettings({
          multiModelTeamWorkspace: { ...teamWorkspace, activeGroupId: group.id }
        })
        setActiveSection('team')
      }
    }))

    const sessionCommands: PaletteCommand[] = recentSessions
      .filter((s) => !s.archived)
      .slice(0, 6)
      .map((session) => ({
        id: `session:${session.id}`,
        group: '最近对话',
        title: session.title,
        subtitle: session.branch || session.agentId,
        keywords: `${session.title} ${session.agentId} ${session.branch || ''} session 对话`,
        icon: <MessageSquarePlus size={14} />,
        run: () => {
          setActiveDrawer(null)
          selectSession(session.id)
          setActiveSection('chat')
        }
      }))

    return [...navCommands, ...agentCommands, ...groupCommands, ...sessionCommands]
  }, [
    allAgents,
    createSession,
    recentSessions,
    selectSession,
    setActiveAgentId,
    setActiveCustomizeTab,
    setActiveDrawer,
    setActiveSection,
    openAddAgentModal,
    setOnboardingDetectModalOpen,
    setSelectedTeamMemberId,
    teamWorkspace,
    updateSettings
  ])

  const filteredCommands = useMemo(() => {
    const kw = query.trim().toLowerCase()
    if (!kw) {
      return allCommands
    }
    return allCommands.filter(
      (cmd) =>
        cmd.title.toLowerCase().includes(kw) ||
        (cmd.subtitle && cmd.subtitle.toLowerCase().includes(kw)) ||
        cmd.keywords.toLowerCase().includes(kw)
    )
  }, [allCommands, query])

  if (!open) {
    return null
  }

  const executeCommand = (cmd: PaletteCommand): void => {
    setOpen(false)
    cmd.run()
  }

  return (
    <div
      className="coco-v2-modal-backdrop coco-v2-palette-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="全局命令面板"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          setOpen(false)
        }
      }}
    >
      <div className="coco-v2-palette-modal">
        <div className="coco-v2-palette-search">
          <Search size={15} className="coco-v2-palette-search-icon" />
          <input
            ref={inputRef}
            type="text"
            className="coco-v2-palette-input"
            placeholder="搜索代理、协同群组、板块或最近对话…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={(event) => {
              if (isImeOwnedKeyboardEvent(event) || filteredCommands.length === 0) {
                return
              }
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setActiveIndex((prev) => (prev + 1) % filteredCommands.length)
                return
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                setActiveIndex(
                  (prev) => (prev - 1 + filteredCommands.length) % filteredCommands.length
                )
                return
              }
              if (event.key === 'Enter') {
                event.preventDefault()
                const picked = filteredCommands[activeIndex] ?? filteredCommands[0]
                if (picked) {
                  executeCommand(picked)
                }
              }
            }}
          />
          <kbd className="coco-v2-kbd">Esc</kbd>
        </div>

        <div className="coco-v2-palette-list" role="listbox">
          {filteredCommands.length === 0 ? (
            <div className="coco-v2-palette-empty">未找到匹配指令，试试输入代理名或板块关键词</div>
          ) : (
            filteredCommands.map((cmd, idx) => {
              const showGroupHead = idx === 0 || filteredCommands[idx - 1]?.group !== cmd.group
              return (
                <React.Fragment key={cmd.id}>
                  {showGroupHead ? <div className="coco-v2-palette-group">{cmd.group}</div> : null}
                  <button
                    type="button"
                    role="option"
                    aria-selected={idx === activeIndex}
                    className="coco-v2-palette-item"
                    data-active={idx === activeIndex ? 'true' : 'false'}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => executeCommand(cmd)}
                  >
                    <span className="coco-v2-palette-item-icon">{cmd.icon}</span>
                    <span className="coco-v2-palette-item-title">{cmd.title}</span>
                    {cmd.subtitle ? (
                      <span className="coco-v2-palette-item-sub">{cmd.subtitle}</span>
                    ) : null}
                  </button>
                </React.Fragment>
              )
            })
          )}
        </div>

        <div className="coco-v2-palette-foot">
          <span>↑↓ 选择 · Enter 执行 · Ctrl+K 随时唤起</span>
          <span>{filteredCommands.length} 项</span>
        </div>
      </div>
    </div>
  )
}
