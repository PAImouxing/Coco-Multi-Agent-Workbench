import React, { Suspense, useState } from 'react'
import { Check, Copy, ShieldAlert } from 'lucide-react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'

const AutomationsPage = lazy(() => import('@/components/automations/AutomationsPage'))

type AutomationTemplate = {
  title: string
  desc: string
  schedule: string
  cron: string
  prompt: string
}

const AUTOMATION_TEMPLATES: AutomationTemplate[] = [
  {
    title: '每日依赖与安全巡检',
    desc: '定时检查仓库依赖更新与潜在漏洞，生成中文摘要报告。',
    schedule: '每天 09:00',
    cron: '0 9 * * *',
    prompt: '请检查当前仓库过期的依赖包与安全公告，仅做只读扫描并输出中文摘要。'
  },
  {
    title: 'PR 与分支变更汇总',
    desc: '汇总近 24 小时提交与未合并 Worktree 状态，输出交接简报。',
    schedule: '工作日 18:30',
    cron: '30 18 * * 1-5',
    prompt: '请汇总过去 24 小时的 git log、未合并分支与风险点，输出简短中文日报。'
  },
  {
    title: '回归单测自动守门',
    desc: '在指定分支静默跑核心单测，仅失败时推送提醒。',
    schedule: '每晚 22:00',
    cron: '0 22 * * *',
    prompt: '请运行项目核心 Vitest 回归测试与类型检查，如存在失败请给出报错定位。'
  },
  {
    title: '设计系统门禁巡查',
    desc: '检查新增组件是否存在裸色或越界样式，保持界面纯净。',
    schedule: '每周一 10:00',
    cron: '0 10 * * 1',
    prompt: '请运行 oxlint 设计系统门禁检查，汇总所有样式违规文件与修复建议。'
  },
  {
    title: '构建产物与日志清理',
    desc: '定期清理过期临时目录与超大日志，释放磁盘空间。',
    schedule: '每周日 03:00',
    cron: '0 3 * * 0',
    prompt: '请统计项目临时目录与过期构建产物占用，列出可安全清理的文件清单。'
  },
  {
    title: '竞品与技术周报整理',
    desc: '按设定关键词汇总公开文档更新，归档至本地笔记。',
    schedule: '每周五 17:00',
    cron: '0 17 * * 5',
    prompt: '请整理本周仓库变更与里程碑进展，生成一份可直接发给团队的中文周报。'
  }
]

export function CocoAutomationsView(): React.JSX.Element {
  const [showNative, setShowNative] = useState(false)
  const [selectedTpl, setSelectedTpl] = useState<AutomationTemplate | null>(null)
  const [copied, setCopied] = useState(false)

  if (showNative) {
    return (
      <div className="coco-v2-embedded-surface">
        <div className="coco-v2-compliance-banner">
          <span>正在管理 Orca 原生定时任务调度器（请确保仅绑定官方 API Key）</span>
          <button
            type="button"
            className="coco-v2-btn-secondary"
            onClick={() => setShowNative(false)}
          >
            返回极简模板页
          </button>
        </div>
        <Suspense fallback={null}>
          <AutomationsPage />
        </Suspense>
      </div>
    )
  }

  return (
    <div className="coco-v2-page-scroll">
      <div className="coco-v2-page-inner">
        <div className="coco-v2-page-header">
          <div>
            <h1 className="coco-v2-page-title">定时任务</h1>
            <p className="coco-v2-page-subtitle">
              从常用模板快速预填自动化任务，或在底层调度器中配置触发规则
            </p>
          </div>
          <button type="button" className="coco-v2-btn-primary" onClick={() => setShowNative(true)}>
            打开原生调度管理
          </button>
        </div>

        {/* 2026 防封 ToS 强制合规横幅 */}
        <div className="coco-v2-compliance-banner">
          <span className="coco-v2-item-main">
            <ShieldAlert size={15} />
            <span>
              防封红线：无人值守定时任务仅允许使用各平台官方 API Key（Console / OpenAI API / AI
              Studio），严禁复用个人消费级订阅 OAuth。
            </span>
          </span>
        </div>

        <div className="coco-v2-grid-3">
          {AUTOMATION_TEMPLATES.map((tpl) => (
            <div key={tpl.title} className="coco-v2-flat-card">
              <div>
                <h3 className="coco-v2-card-title">{tpl.title}</h3>
                <p className="coco-v2-card-desc">{tpl.desc}</p>
              </div>
              <div className="coco-v2-card-foot">
                <span>{tpl.schedule}</span>
                <button
                  type="button"
                  className="coco-v2-btn-secondary"
                  onClick={() => {
                    setCopied(false)
                    setSelectedTpl(tpl)
                  }}
                >
                  使用模板
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {selectedTpl ? (
        <div
          className="coco-v2-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="使用定时任务模板"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedTpl(null)
            }
          }}
        >
          <div className="coco-v2-modal">
            <h2 className="coco-v2-modal-title">{selectedTpl.title}</h2>
            <p className="coco-v2-modal-desc">
              推荐周期：{selectedTpl.schedule}（Cron: {selectedTpl.cron}
              ）。进入原生调度器创建时，请务必绑定官方 API Key。
            </p>
            <div className="coco-v2-field">
              <span className="coco-v2-field-label">预填执行提示词</span>
              <textarea
                className="coco-v2-input"
                style={{ height: 84, paddingTop: 8, paddingBottom: 8, resize: 'none' }}
                readOnly
                value={selectedTpl.prompt}
              />
            </div>
            <div className="coco-v2-modal-footer">
              <button
                type="button"
                className="coco-v2-btn-secondary"
                onClick={() => {
                  void navigator.clipboard?.writeText(selectedTpl.prompt)
                  setCopied(true)
                }}
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                <span>{copied ? '已复制提示词' : '复制提示词'}</span>
              </button>
              <button
                type="button"
                className="coco-v2-btn-primary"
                onClick={() => {
                  void navigator.clipboard?.writeText(selectedTpl.prompt)
                  setSelectedTpl(null)
                  setShowNative(true)
                }}
              >
                复制并打开调度器
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
