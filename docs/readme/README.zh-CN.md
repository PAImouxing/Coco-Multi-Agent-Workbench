<h1 align="center">
  <a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench"><img src="../../resources/build/icon.png" alt="Coco" width="64" valign="middle" /></a> Coco
</h1>

<p align="center">
  <a href="https://github.com/PAImouxing/Coco-Releases/releases/latest"><img src="https://img.shields.io/badge/release-v1.2.27-2563EB?style=flat" alt="最新版本：v1.2.27" /></a>
  <img src="https://img.shields.io/badge/platform-Windows%20x64-4493F8?style=flat" alt="支持平台：Windows x64" />
  <img src="https://img.shields.io/badge/ToS--Compliant-2026%20%E5%90%88%E8%A7%84-10B981?style=flat" alt="2026 合规" />
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-08C?style=flat" alt="许可证：MIT" /></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <strong>简体中文</strong></sub>
</p>

<h2 align="center">面向 Windows 的清爽、独立多智能体编程工作台</h2>

<p align="center">
  <strong>Coco</strong> 是基于 <a href="https://github.com/stablyai/orca">Orca</a> 并结合
  <a href="https://github.com/pingdotgg/t3code">T3 Code</a> 理念定制的独立 Windows 桌面客户端。
  直接使用你本机已登录的编码智能体（Claude Code、Codex、Antigravity 等任意 CLI 代理），
  在同一工作台中完成并行 Git Worktree 开发、多 Bot 群组协同、技能与 MCP 插件管理、合规额度与上下文观测——快速、独立、开箱即用。
</p>

<h3 align="center">
  <a href="https://github.com/PAImouxing/Coco-Releases/releases/latest"><ins>下载 Windows 安装包（v1.2.27）</ins></a>
</h3>

<p align="center">
  <a href="#核心特性">核心特性</a> ·
  <a href="#支持的智能体">支持的智能体</a> ·
  <a href="#安装方式">安装方式</a> ·
  <a href="#本地开发与校验">本地开发与校验</a> ·
  <a href="#近期版本亮点">近期版本亮点</a> ·
  <a href="../../CHANGELOG.md">完整更新日志</a>
</p>

---

## 核心特性

| 特性                                 | 说明                                                                                                                                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **纯净亮/暗双模式工作台（Coco v2）** | 极简三层骨架（`52px` 左轨 + 可自由拖拽二级侧栏 + 无边框贴边主画布），完整支持浅色 / 深色 / 跟随系统、Windows 原生 5 步首次引导与精简 5 项内嵌设置中心。                                                                               |
| **并行 Git Worktree 与原生工程工具** | 一键拆分独立 Worktree 让多个智能体并行开发，右上角按需呼出原生 **Diff 审阅**、真 **PTY 终端**（自动适配 PowerShell / Git Bash / 可运行 WSL）与 **内置浏览器预览**。                                                                   |
| **多 Bot 树形群组协同**              | 支持树形群组与原生多 Bot 群聊，按成员自由覆盖岗位角色、具体模型与思考深度（`effort`），内置只读/可写权限红线与项目级独立记忆（`.project-memory/`）。                                                                                  |
| **自定义中心（技能、插件与规范）**   | 接入「本机发现 + 宿主托管」双源 Agent Skills 与整包安装（`SKILL.md` + `scripts/` + `references/`）、精选开源 MCP 插件与技能市场、输入框 `/` 补全及 134 套开源 `DESIGN.md` 设计规范库。                                                |
| **严格 2026 防封合规与观测**         | 严禁提取或反代消费级订阅 OAuth Token / Cookie；订阅模式仅本机原样拉起未修改官方 CLI，定时任务强制官方 API Key 确认；提供合规额度观测、离线 Token 统计与上下文压缩提示。                                                               |
| **专属客户端代理与环境体检中心**     | 支持统一锁定客户端专属代理（`http://`、`https://`、`socks5://`，系统级加密存储），同步覆盖客户端、内置浏览器、自动更新与终端/代理子进程并支持一键出口 IP 实测；内置「环境体检与自愈中心」排查 CLI、网络与冲突技能并导出脱敏诊断报告。 |
| **轻量高性能与完全环境隔离**         | 全面懒加载与空闲子进程自动回收；独立安装目录（`%LOCALAPPDATA%\Programs\coco`）、独立应用身份（`com.coco.desktop`）、独立数据目录（`%APPDATA%\Coco`）与默认工作区（`%USERPROFILE%\coco\workspaces`），与正式版 Orca 零冲突。           |

---

## 支持的智能体

兼容本机安装的**任意 Windows CLI 编码智能体**，同时支持在内置浏览器中人工访问网页端助手：

<p>
  <a href="https://docs.anthropic.com/claude/docs/claude-code"><kbd>Claude Code</kbd></a> &nbsp;
  <a href="https://github.com/openai/codex"><kbd>Codex</kbd></a> &nbsp;
  <a href="https://antigravity.google/docs/getting-started?tab=cli"><kbd>Antigravity</kbd></a> &nbsp;
  <kbd>Gemini 网页端（内置浏览器）</kbd> &nbsp;
  <a href="https://cursor.com/cli"><kbd>Cursor CLI</kbd></a> &nbsp;
  <a href="https://opencode.ai/docs/cli/"><kbd>OpenCode</kbd></a> &nbsp;
  <a href="https://docs.cline.bot/cline-cli/overview"><kbd>Cline</kbd></a> &nbsp;
  <a href="https://github.com/QwenLM/qwen-code"><kbd>Qwen Code</kbd></a> &nbsp;
  <a href="https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli"><kbd>GitHub Copilot CLI</kbd></a> &nbsp;
  <kbd>+ 自定义 CLI 智能体</kbd>
</p>

---

## 安装方式

所有公开 Windows 安装包与自动更新清单（`latest.yml`）统一托管于 **[PAImouxing/Coco-Releases](https://github.com/PAImouxing/Coco-Releases/releases)**。

### Windows（x64）

1. 前往 [最新发布页](https://github.com/PAImouxing/Coco-Releases/releases/latest) 下载 `coco-windows-setup.exe`。
2. 双击运行安装（或传入 `/S` 参数执行静默覆盖升级）。
3. 干净 Windows 机器上的默认路径：
   - **程序目录**：`%LOCALAPPDATA%\Programs\coco\Coco.exe`
   - **用户数据**：`%APPDATA%\Coco`
   - **默认工作区**：`%USERPROFILE%\coco\workspaces`

---

## 本地开发与校验

### 环境依赖

- **Windows 10/11（x64）**
- **Node.js `24.x`** + **pnpm**（Corepack）
- **Visual Studio 2022 Build Tools**（C++ 桌面开发组件）与 **Python 3.12**

### 常用命令

```powershell
# 安装依赖
corepack pnpm install

# 全量 TypeScript 类型检查（5 工程并行）
node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs

# 渲染器设计系统静态检查
.\node_modules\.bin\oxlint.cmd -c config/oxlint-design-system.json src/renderer

# 运行 Coco 外壳与定时任务合规单测（低内存并发）
npx vitest run --maxWorkers=1 -c config/vitest.config.ts src/renderer/src/components/coco-codex-shell/ src/shared/automations/coco-automation-guard.test.ts

# 运行 Coco 只读合规检查与 README 本地断链校验
node config/scripts/compliance/coco-compliance-check.mjs
node config/scripts/static-analysis/repository-layout/check-readme-local-links.mjs
```

> **开发态隔离提示**：在本机同时存在安装版 Coco 时，开发态启动务必附带 `--user-data-dir=".coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`（或直接使用仓库根目录的 `启动Coco.bat`），避免污染正式版 Coco 或 Orca 数据。

### 仓库结构速览

- `src/` — Electron 主进程、Preload 桥接、渲染器界面（`src/renderer/src/components/coco-codex-shell/`）、CLI 与共享协议
- `config/` — 打包配置、品牌单一真相源（`config/coco-branding.cjs`）、TS 配置、Lint 规则与合规门禁脚本
- `native/` — Windows 原生辅助程序与模块（系统通知、注册表、安全、终端宿主、Sidecar、CLI 启动器与代理钩子）
- `resources/` — 应用图标、内置技能/插件与运行时资源
- `docs/` — 中文说明（[README.zh-CN.md](README.zh-CN.md)）、样式指南（[STYLEGUIDE.md](../STYLEGUIDE.md)）与分叉说明
- `tests/` — Playwright E2E 与运行时校验工具

---

## 近期版本亮点

- **v1.2.27** — 全面回归原生 Orca `AppWorkspaceShell` 工作台与全宽底部 `StatusBar`，废止旧版硬编码浅色壳规范，全站与 90° 圆角地铁图统一映射至 `main.css` 动态亮暗语义 Token；新增「简洁模式（默认）↔ 专业模式」一键切换与跨窗口同步，融合协作中心、统一任务中心与原生自动化页面（叠加 2026 防封只读 API Key 守护），并清零 Bot 团队冷启动加载、任务深链与来源精准回跳等全部 P0 隐患。
- **v1.2.26** — 重构左侧「协作」三大板块为「多模型协作 | Bot 团队 | 定时任务」：落地仿 Orca 纸感侧栏、顶部全宽新建按钮、28px 柔和色头像双行抽屉成员、群聊/团队右键删除与底部 26px 轻量状态条；内置「对内专业、对外大白话」静态表达协议与 90° 圆角地铁图时间线弧线，补齐 Bot 团队不可撤回丢弃二次确认与定时任务托盘/官方 API Key 清晰提示。
- **v1.2.25** — 完成 Phase 3 任务中心因果时间线封装：将 `TimelineDialect` 中死方言 `'connector'` 清理为 `'task-audit'`，新增 `buildTaskAuditTimelineGraph` 构图器并补齐跨节点 `broken` 红色虚线失效断弧（`×` + `已过期` 胶囊，保留自环短断弧兼容）；任务中心接入常驻 2-Tab「因果轨 | 来源详情」壳层，支持零写盘只读回跳、缺失会话诚实降级与全路径/凭据二次清洗的只读脱敏复核清单导出（`buildTaskRedactedAuditMarkdown`）。
- **v1.2.24** — 协作三大模块全面接入统一右侧常驻可拉伸时间线壳层（`CocoTimelineInspectorShell`）：群聊补齐持久化实测耗时/取消态/零误报重试弧与无蓝框极简视觉精修；工作流接入 2-Tab「时间线 | 交付」（8 态 + 门禁回退三节点）；定时任务接入 2-Tab「运行轨 | 护栏」+ 运行卡片流与主进程零明文 API Key 布尔探针（`customApiTokens:inspectScheduledKey`）。
- **v1.2.23** — 清理永锁 Coco v2 壳层后 4 个渲染入口的 15 处不可达经典壳与死弹窗分支，渲染器产物实测减少 **376 个冗余 JS chunk（-20.7%）与 5.67 MB（-10.4%）**；统一流水线 26 键父会话环境清洗（含 Windows 大小写归一）、Windows 输出解码与 ACP 动态版本，接入 `clampPipelineTimeout` 保存/执行双层超时上下限与 `NaN` 护栏，并将双语 README 版本一致性纳入离线合规门禁。
- **v1.2.22** — 新增 `coco-async-file-io`（按路径串行写队列、原子临时文件替换与 Windows `EPERM`/`EBUSY` 退避重试）彻底清零主进程 21 个文件 155 处同步 FS 调用，默认将本地开发服务绑定至 `127.0.0.1`，深化任务中心共享状态机与异步轻索引，并将额度刷新迁至窗口可见性调度、流水线执行器统一迁至 `@orca/process-host`。
- **v1.2.21** — 交付零 Python 依赖的 TS 原生 ACP 多引擎（14 CLI 动态注册表）、CLI 环境变量清洗与只读工作区指纹防篡改护栏，以及单聊一键跨模型评审（支持手动点审 / 智能护航 / 全自动托管三档模式、本地 0 Token 确定性触发与每问 1 轮防死循环熔断）。
- **v1.2.20** — 新增 `coco-upstream-popup-policy` 白名单总闸，全面屏蔽 Coco 外壳下 12 类上游自动弹窗与推广浮卡，同时精准保留 Coco 首次引导、自动更新提示、关窗确认与所有用户主动触发弹窗。
- **v1.2.18–v1.2.19** — 多模型协同群升级原位指挥室并补齐 3 轮自动 `@` 熔断与总指挥接管闭环；上线无状态 Bot 团队机械流水线（写码强制 `git-worktree` / `snapshot-sandbox` 隔离与人工 Diff 审阅应用）、系统级 DPAPI 加密自定义 API 令牌存储与定时任务防封补漏。
- **v1.2.17** — 结构化对话（Antigravity / Claude Code / Codex）一镜到底留在 Coco 画布内原位承接消息流与审批卡片，唯一底部双层胶囊输入框接管续发、停止、中途参数同步与实时上下文占用；底栏补齐「上下文」入口并升级共享浮层为 `额度 | 上下文与统计` 双 Tab（含底座说明、分项拆解与一键 `/compact` 压缩），同时为 Claude Code 默认开启 `ENABLE_TOOL_SEARCH=auto` 官方 MCP 延迟加载并精简宿主提示。
- **v1.2.16** — 重构输入框底栏额度为统一可点击 `5h / 周` 胶囊并原地展开全量模型池进度条与重置倒计时，打通离线历史统计并消除无历史噪音，补齐全站 8 处暗色穿帮，统一左侧代理状态口径、解除两处静默截断，并完成仓库瘦身与专属 `Coco Verify` CI。
- **v1.2.15** — 完成干净 Windows 首次引导同步（默认代理与打开方式直通 Coco v2）、亮/暗双模式视觉与滚动条清零、账户菜单与关于页双入口接入环境体检中心、全新默认工作区迁移至 `%USERPROFILE%\coco\workspaces` 以及仓库合规门禁收口。
- **v1.2.11–v1.2.14** — 落地定稿版 Coco v2 工作台（3 入口左轨 + 底栏定时总控条）、多 Bot 树形协同与右侧成员配置抽屉、自定义中心拆分「技能 / 插件与主题」并接入双源真实技能发现，以及响度归一化的通知音效。
- **v1.2.6** — 全栈极限瘦身与性能重构：Windows 安装包体积腰斩 **53.7%**（`331 MB → 153 MB`）、冷启动耗时降低 **47.6%**，侧栏新增桌面级 `Shift/Ctrl` 多选与右键批量归档/删除。
- **v1.2.0–v1.2.5** — 上线全新极简 Coco v2 工作台、100% 接入宿主真实后端（原生对话、多 Bot 协同、RRULE 定时任务与 2026 官方 API Key 硬闸门）、5 项内嵌设置页、侧栏自由拖拽调宽与全站悬停胶囊滚动条。

完整逐版本变更记录请查阅 [CHANGELOG.md](../../CHANGELOG.md)。

---

## 参与贡献、安全与开源协议

- **参与贡献**：请参阅 [.github/CONTRIBUTING.md](../../.github/CONTRIBUTING.md) 与 [DESIGN.md](../../DESIGN.md)。
- **安全反馈**：请通过 [.github/SECURITY.md](../../.github/SECURITY.md) 私密上报安全漏洞。
- **致谢**：基于 [Orca](https://github.com/stablyai/orca) 定制，交互理念参考 [T3 Code](https://github.com/pingdotgg/t3code)，离线 Token 统计思路借鉴 [ccusage](https://github.com/ryoppippi/ccusage)。
- **开源协议**：遵循 [MIT License](../../LICENSE)，上游原始版权归原作者所有。
