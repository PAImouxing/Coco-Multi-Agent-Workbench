<h1 align="center">
  <a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench"><img src="../../resources/build/icon.png" alt="Coco" width="64" valign="middle" /></a> Coco
</h1>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-08C?style=flat" alt="许可证: MIT" />
  <img src="https://img.shields.io/badge/Windows-x64-4493F8?style=flat" alt="支持平台：Windows x64" />
  <img src="https://img.shields.io/badge/%E5%90%88%E8%A7%84%E9%A2%9D%E5%BA%A6%E7%9C%8B%E6%9D%BF-ToS--Compliant-10B981?style=flat" alt="合规额度看板" />
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <strong>简体中文</strong></sub>
</p>

<h2 align="center">面向 Windows 的独立多智能体编程工作台</h2>

<p align="center">
  <strong>Coco</strong> 是基于 <a href="https://github.com/stablyai/orca">Orca</a> 并结合
  <a href="https://github.com/pingdotgg/t3code">T3 Code</a> 理念定制的独立桌面客户端。
  直接使用你本机已登录的编码智能体（Antigravity、Codex、Claude Code 等任意 CLI 代理），
  在同一工作台中完成多 Worktree 并行开发、原生 Diff 审阅、合规额度观测与本机离线 Token 消耗分析。
</p>

<h3 align="center">
  <a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases"><ins>下载 Windows 安装包</ins></a>
</h3>

---

## 核心特性

| 特性                             | 说明                                                                                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **顶部常驻自适应额度看板**       | 独立固定在右侧栏顶部（原「文件 / 代理会话历史」区域整体下移），支持一键折叠/展开、底部水平分隔线自由拖拽调高度，并随右侧栏宽度自动响应式重排，窄栏不溢出、宽栏自动舒展。 |
| **严格遵循官方条款（ToS 合规）** | 彻底切断伪造 `User-Agent` 与未公开私有接口抓取；仅通过官方 CLI（`agy`）、官方本地 RPC（`codex app-server`）或会话被动回传观测额度，并提供官方账单页直达入口。            |
| **纯离线本机 Token 消耗趋势**    | 借鉴 `ccusage` 思路，零额外扫盘开销直接汇总本机会话日志，展示今日 / 近 7 日 Token 与会话统计、7 日柱状图及按模型 Top 5 分布。                                            |
| **多智能体并行 Git Worktree**    | 一键将不同任务拆分到隔离的 Git Worktree 中，让多个编码智能体并行开发、构建与测试，互不干扰。                                                                             |
| **Chat UI 与原生终端无缝切换**   | 既可在结构化对话界面中操控智能体，也可随时切回原始 CLI 终端，上下文完整保留。                                                                                            |
| **原生 Diff 审阅与 Git 闭环**    | 直接在客户端内审阅变更代码、按行批注并回传智能体修复，支持快速生成 Commit 与 PR。                                                                                        |
| **自由分屏与内置浏览器拾取**     | 智能体、终端、代码编辑器、Diff 与内置浏览器任意分屏组合，支持 Design Mode 拾取页面元素与样式发给智能体。                                                                 |
| **完全独立的 Windows 客户端**    | 独立安装目录（`%LOCALAPPDATA%\Programs\coco`）、独立应用身份（`com.coco.desktop`）、独立数据目录（`%APPDATA%\Coco`）与独立更新源，与本机其他客户端零冲突。               |

---

## Coco 专属定制亮点

相比上游默认版本，Coco 重点强化了 Windows 体验与合规可控性：

- **独立常驻额度分栏**：打开右侧栏即可直接查看额度与消耗趋势，自动记忆折叠状态与面板高度。
- **合规底座加固**：移除 Claude / Codex 两条非官方私有接口主动轮询路径，所有数据来源透明可审计。
- **品牌与运行环境彻底隔离**：完全切断与上游仓库的自动更新、外链与 Windows 应用标识耦合。
- **设置项精简去噪**：清理 Windows 独立构建下缺少服务端模板而报错的实验性开关（如不可用的 WSL 主机项）。

---

## 支持的编码智能体

兼容你本机安装的**任意终端 CLI 编码智能体**：

<p>
  <a href="https://antigravity.google/docs/getting-started?tab=cli"><kbd>Antigravity</kbd></a> &nbsp;
  <a href="https://github.com/openai/codex"><kbd>Codex</kbd></a> &nbsp;
  <a href="https://docs.anthropic.com/claude/docs/claude-code"><kbd>Claude Code</kbd></a> &nbsp;
  <a href="https://cursor.com/cli"><kbd>Cursor CLI</kbd></a> &nbsp;
  <a href="https://opencode.ai/docs/cli/"><kbd>OpenCode</kbd></a> &nbsp;
  <a href="https://docs.cline.bot/cline-cli/overview"><kbd>Cline</kbd></a> &nbsp;
  <a href="https://github.com/QwenLM/qwen-code"><kbd>Qwen Code</kbd></a> &nbsp;
  <a href="https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli"><kbd>GitHub Copilot CLI</kbd></a> &nbsp;
  <kbd>+ 任意终端 CLI 智能体</kbd>
</p>

---

## 安装方式

### Windows（x64）

1. 前往 [Releases 页面](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases) 下载 `coco-windows-setup.exe`。
2. 双击运行安装（或使用 `/S` 参数静默覆盖升级）。
3. 默认安装至 `%LOCALAPPDATA%\Programs\coco\Coco.exe`，配置与数据保存在 `%APPDATA%\Coco`。

---

## 本地开发与校验

### 环境依赖

- **Windows 10/11（x64）**
- **Node.js `v24.x`**（实测 `v24.22.3`）+ **pnpm**（Corepack）
- **Visual Studio 2022 Build Tools**（C++ 组件）与 **Python 3.12**（编译原生模块）

### 常用命令

```powershell
# 安装依赖
corepack pnpm install

# 全量 TypeScript 类型检查
corepack pnpm run typecheck

# 精准运行额度看板单元测试（控制并发与内存）
.\node_modules\.bin\vitest.cmd run src/renderer/src/components/right-sidebar/quota --maxWorkers=1
```

> **隔离提示**：在本机同时存在安装版 Coco 时，开发态启动请务必附带 `--user-data-dir=".coco-dev-profile"`，避免污染日常使用数据。

---

## 致谢与开源协议

- 基于 [Orca](https://github.com/stablyai/orca) 并参考 [T3 Code](https://github.com/pingdotgg/t3code) 魔改。
- 离线 Token 消耗趋势模块设计灵感参考自 [ccusage](https://github.com/ryoppippi/ccusage)。
- 遵循 [MIT License](../../LICENSE) 开源协议，上游代码版权归原作者所有。
