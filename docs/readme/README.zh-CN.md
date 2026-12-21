<h1 align="center">
  <a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench"><img src="../../resources/build/icon.png" alt="Coco" width="64" valign="middle" /></a> Coco
</h1>

<p align="center">
  <a href="https://github.com/PAImouxing/Coco-Releases/releases/latest"><img src="https://img.shields.io/badge/release-v1.2.35-2563EB?style=flat" alt="最新版本：v1.2.35" /></a>
  <img src="https://img.shields.io/badge/platform-Windows%20x64-4493F8?style=flat" alt="支持平台：Windows x64" />
  <img src="https://img.shields.io/badge/ToS-2026%20%E5%90%88%E8%A7%84-10B981?style=flat" alt="2026 合规" />
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-08C?style=flat" alt="许可证：MIT" /></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <strong>简体中文</strong></sub>
</p>

<p align="center">
  面向 Windows 的独立桌面工作台，把本机 CLI 编程智能体、多模型群聊和定时任务收进同一个浅色界面里。
</p>

<p align="center">
  <a href="https://github.com/PAImouxing/Coco-Releases/releases/latest"><ins>下载 Windows 安装包（v1.2.35）</ins></a>
  &nbsp;·&nbsp;
  <a href="#主要功能">主要功能</a>
  &nbsp;·&nbsp;
  <a href="#支持的智能体">支持的智能体</a>
  &nbsp;·&nbsp;
  <a href="#安装方式">安装方式</a>
  &nbsp;·&nbsp;
  <a href="#本地开发">本地开发</a>
  &nbsp;·&nbsp;
  <a href="../../CHANGELOG.md">更新日志</a>
</p>

---

## 简介

Coco 基于 [Orca](https://github.com/stablyai/orca) 定制，采用独立精简的浅色壳层（`CocoCodexShell`）。它直接调用你电脑上已安装的官方 CLI 工具，不做订阅反代，安装路径和用户数据都与正式版 Orca 完全隔离，在没有开发环境的干净 Windows 电脑上也能直接安装使用。

## 主要功能

- **统一聊天画布**：在一个输入框里切换 Claude Code、Codex、Antigravity、Gemini CLI 或自定义 CLI。结构化对话直接留在主画布内，不会跳转进多层嵌套标签页。
- **多模型协作群聊**：把多个智能体拉进同一个房间，分配总指挥、军师、执行等角色，各自指定模型和思考深度。内置 3 轮自动 `@` 熔断和项目级 `.project-memory/` 记忆文件。
- **Bot 团队流水线**：按顺序执行多步开发与审查任务，写代码时自动隔离到独立 Git worktree（非 Git 目录降级为快照沙箱），改动先看 Diff 再决定合并或丢弃。
- **定时任务**：支持 RRULE 周期调度。后台定时任务只允许使用官方 API Key（通过 Windows DPAPI 加密存储），不触碰个人订阅登录态。
- **技能、MCP 与设置**：管理本机和宿主托管的 Agent Skills、配置 MCP 服务器，并在设置弹窗里配置独立客户端代理（支持 HTTP/HTTPS/SOCKS5 与出口 IP 检测，不改系统代理）。
- **底栏额度与统计**：底部状态条直接展示各平台 5h / 周额度进度条，点击展开分模型池详情与重置倒计时，同时汇总 Claude Code 与 Codex 的本机离线 Token 和缓存命中数据。

## 支持的智能体

兼容常见 Windows CLI 编码智能体，也支持通过内置浏览器手动访问网页端：

- [Claude Code](https://docs.anthropic.com/claude/docs/claude-code)（`claude`）
- [Codex](https://github.com/openai/codex)（`codex`）
- [Antigravity](https://antigravity.google/docs/getting-started?tab=cli)（`agy`）
- [Gemini CLI](https://github.com/google-gemini/gemini-cli)（`gemini`，支持干净 Windows 一键安装与 Google 账号登录）
- [Cursor CLI](https://cursor.com/cli)、[OpenCode](https://opencode.ai/docs/cli/)、[Cline](https://docs.cline.bot/cline-cli/overview)、[Qwen Code](https://github.com/QwenLM/qwen-code)、[GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli) 及自定义 CLI

## 合规边界

Coco 遵循 2026 年主流厂商服务条款要求：

1. 不提取、不转发、不反代任何消费级订阅的 OAuth Token 或浏览器 Cookie。
2. 订阅类智能体只在本机原样拉起未修改的官方 CLI。
3. 无人值守的定时任务必须使用官方 API Key。
4. 网页端助手仅通过内置浏览器人工操作。

## 安装方式

安装包与自动更新清单（`latest.yml`）托管在 [PAImouxing/Coco-Releases](https://github.com/PAImouxing/Coco-Releases/releases)。

1. 从 [最新发布页](https://github.com/PAImouxing/Coco-Releases/releases/latest) 下载 `coco-windows-setup.exe`。
2. 双击安装，或使用 `/S` 参数静默覆盖升级。
3. 如需静默安装或纯净重装到自定义目录，按 NSIS 约定将 `/D=` 放在参数末尾且路径不加引号；后续自动更新会自动延续注册表 `InstallLocation` 记录的目录：

```powershell
coco-windows-setup.exe /S /D=D:\软件\Coco
```

Windows 默认路径：

| 用途       | 路径                                    |
| ---------- | --------------------------------------- |
| 程序路径   | `%LOCALAPPDATA%\Programs\coco\Coco.exe` |
| 用户数据   | `%APPDATA%\coco`                        |
| 默认工作区 | `%USERPROFILE%\coco\workspaces`         |

Coco 使用独立应用标识（`com.coco.desktop`）和数据目录，安装、卸载或重装均不影响正式版 Orca。

## 本地开发

### 环境要求

- Windows 10/11（x64）
- Node.js 24.x 与 Corepack 管理的 pnpm
- Visual Studio 2022 Build Tools（C++ 桌面开发组件）与 Python 3.12

### 常用命令

```powershell
# 安装依赖
corepack pnpm install

# 启动开发模式
corepack pnpm run dev

# 运行 TypeScript 类型检查
corepack pnpm run typecheck

# 运行代码规范检查
corepack pnpm run lint

# 打包 Windows 安装包（需先加载 vcvars64.bat）
corepack pnpm run build:win
```

### 目录结构

- `src/` — Electron 主进程、预加载脚本、渲染层（`src/renderer/src/components/coco-codex-shell/`）、CLI 与共享模块
- `config/` — 打包配置、品牌配置（`config/coco-branding.cjs`）、TypeScript/Lint 规则与合规脚本
- `native/` — Windows 原生辅助程序与插件（终端宿主、Sidecar、通知、CLI 启动器、Agent Hook）
- `resources/` — 应用图标与内置资源
- `docs/` — 中文说明（[README.zh-CN.md](README.zh-CN.md)）、样式规范（[STYLEGUIDE.md](../STYLEGUIDE.md)）与分支说明
- `tests/` — Playwright E2E 与界面验收脚本

## 致谢与许可

- 基于 [Orca](https://github.com/stablyai/orca) 构建，界面交互参考了 [T3 Code](https://github.com/pingdotgg/t3code)。
- 动态代理图标引擎（`BotMark`）改编自 `agent-hud-open`（Apache-2.0），详见 [THIRD-PARTY-NOTICES.md](../../THIRD-PARTY-NOTICES.md)。
- 参与贡献：[.github/CONTRIBUTING.md](../../.github/CONTRIBUTING.md) · 安全反馈：[.github/SECURITY.md](../../.github/SECURITY.md)。
- 基于 [MIT License](../../LICENSE) 开源。
