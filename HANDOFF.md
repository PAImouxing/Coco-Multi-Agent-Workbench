# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-11` | 基线：`v1.4` | 状态：`#92`

## 1. 当前状态快照

- **版本与提交**：`v1.2.17` 已发布（原位对话/双 Tab `40db7b23a30`，上下文瘦身 **`216e776f9e3`**，均推 `coco/main`）；本机已重置 `%APPDATA%\Coco`/`%LOCALAPPDATA%\Coco`/`coco-updater`（未碰 Orca）并静默装机 `1.2.17.0`（`161,098,816 B`）；`PAImouxing/Coco-Releases` `v1.2.17`（`Latest`）3 资产 SHA256 一致；旧动态壁纸仍在 `git stash`。
- **最新能力（`v1.2.16`–`v1.2.17` / `#91`–`#92`）**：
  - **原位对话**：Antigravity/Claude/Codex 经 `CocoEmbeddedNativeChat` 原位留在 Coco 画布承载流式回复与审批卡，取消跳多标签工作台；唯一胶囊输入框接管续发、停止、中途同步与实时上下文。
  - **双 Tab 浮层与上下文瘦身**：底栏补「上下文」胶囊，与时钟共用 `额度 | 上下文与统计`（TTL、临期提醒、交接简报、底座说明、分项、一键 `/compact` 及可选 `agy-dart` 节省/护栏）；Claude Code 默认 `ENABLE_TOOL_SEARCH=auto`，精简 `nativeChatVisualsSection`。
  - **验真**：`oxfmt`/`oxlint`/设计系统 0 错 0 警、5 TS 工程 0 错、Vitest 11 套 64/64 全绿、亮/暗只读实拍 0 穿帮。
- **后续方向**：按用户重置后 `v1.2.17` 体验反馈继续迭代；推 `coco/main` 用 `git -c remote.coco.proxy= push coco main`。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令（最高红线）**：**严禁使用 Coco 客户端向任何真实 AI 代理发送对话测试**（仅限 Vitest 单测/Mock、静态门禁与不发消息的只读 UI 实拍）。
- **2026 三厂防封 ToS**：禁提取/转发消费订阅 OAuth Token/Cookie；订阅仅本机原样拉起未修改官方 CLI/原生会话；定时任务必走官方 API Key；网页端仅内置浏览器人工访问。
- **隔离与流程**：严禁触碰正式版 Orca；开发态必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`；新需求首轮禁改 + 重述目标与深入四问；改界面先原型再封装；禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **质检与合规**：`.\node_modules\.bin\oxlint.cmd -c config/oxlint-design-system.json <files>`；`node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs`；`.\node_modules\.bin\vitest.cmd run --maxWorkers=1 -c config/vitest.config.ts src/renderer/src/components/coco-codex-shell/ src/shared/automations/coco-automation-guard.test.ts`；`node config/scripts/compliance/coco-compliance-check.mjs --online`
- **记忆自检**：`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：导入 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；仅停 `*\Programs\coco\*` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #92）」，严格遵守防封 ToS 红线、严禁用 Coco 客户端向任何真实代理发对话测试、干净 Windows 发行版视角及全局双栏卡口（【挑刺与盲区】+【配套补齐】）。
当前进度：Coco v1.2.17 已发布（功能提交 40db7b23a30 + 216e776f9e3，均已推 coco/main，PAImouxing/Coco-Releases Latest 3 资产 SHA256 一致，本机已重置 Coco 数据并静默装机 1.2.17.0），含一镜到底原位结构化对话、唯一底部胶囊输入框接管续发/停止/中途同步/实时上下文、统一「额度 | 上下文与统计」双 Tab 浮层、Claude Code 默认 ENABLE_TOOL_SEARCH=auto 与一键 /compact。待按用户 v1.2.17 体验反馈继续迭代。
```
