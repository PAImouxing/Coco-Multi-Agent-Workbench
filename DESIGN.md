# Coco 视觉与交互设计规范（DESIGN.md）

> **唯一视觉真源（SSOT）**：全面对齐 `stablyai/orca` 原生设计系统（[docs/STYLEGUIDE.md](./docs/STYLEGUIDE.md) + `src/renderer/src/assets/main.css`），已正式废止旧版 `CocoCodexShell` 视觉规范。

## 1. 架构与视觉体系

- **主工作台**：直接运行原生 `AppWorkspaceShell`（一体纸感侧栏 + 纯白/深色圆角主画布 + 独立保活终端/浏览器/编辑器工作台 + 原生右侧栏 Diff/文件树 + 全宽底部 `StatusBar`）。
- **颜色与主题**：100% 使用 `main.css` 的 Tailwind v4 `@theme inline` 语义变量（`--background`、`--foreground`、`--sidebar`、`--card`、`--muted`、`--accent`、`--border`、`--primary`、`--destructive`、`--ring`），自动支持浅色、暗黑、跟随系统及主题包；零裸色由 `config/oxlint-design-system.json` 强制拦截。
- **组件原语**：优先使用 `src/renderer/src/components/ui/*`（`shadcn/ui`），图标统一 `lucide-react`，字体统一 `Geist` + `var(--font-mono)`。

## 2. 双模式渐进披露（简洁模式 ↔ 专业模式）

- **简洁模式（默认，面向普通用户）**：左侧栏仅露出高频入口（搜索、任务中心、协作中心、自动化、Bots、项目），设置页仅展示常用核心分区；底部状态条与设置侧栏提供一键切换。
- **专业模式**：一键展开完整 Orca 开发工作台（全量 16+ 项设置、Skills / Artifacts / Marketplace / 高级 Worktree 工具）。

## 3. Coco 独有核心能力保留与融合

- **协作中心**（`CocoCollaborationHubPage`）：下划线 Tab 承载「多模型协作 0→1 | Bot 团队 1→N | 群组规则与成员」，完整保留双轨大白话协议（`plain-human-tone.ts`）与 90° 圆角 SVG 地铁图。
- **统一任务中心**（`CocoUnifiedTasksPage`）：融合 Coco 因果轨地铁图、脱敏复核与原生工作区任务清单。
- **自动化 / 定时任务**（`AutomationsPage`）：采用原生 Orca 模板与运行台界面，强制叠加 Coco 2026 防封安全守护（仅官方 API Key、禁登录态 CLI、托盘常驻、高危挂起进任务中心）。
- **底部全局状态条**（`StatusBar` + `CocoUsageStatusSegment`）：常驻展示多模型安全缓存配额、健康中心入口与「简洁 / 专业模式」切换。
