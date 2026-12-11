# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-11` | 基线：`v1.4` | 状态：`#94`

## 1. 当前状态快照

- **版本与工作区**：`v1.2.18`（已落地方向 3·阶段一 + 设计 X 总指挥熔断收口/放行真续跑 + 成员胶囊防误触）；旧壁纸在 `git stash`。
- **本轮落地（`#94` / `v1.2.18`）**：
  - **阶段一**：`coco-t3-prototype.html` v5；`emp.readOnly` 强制 `permissionMode='ask'`；二次同步刷 `SOUL.md`；短名去前缀；`last`/`sequential`、`NO_REPLY`、Stop 防误续跑、默认 3 轮硬熔断、`resetMember`；`CocoTeamRoomView` 原位挂 `BotGroupChat`。
  - **设计 X + 防误触**：`commanderBotId` 置顶 `botIds[0]`；非总指挥触顶自动派发 1 次物理禁 `@` 总指挥诊断收口（`hopEscalation`）；盘活 `resumeBotGroupHops` 幂等加额度并真正唤醒总指挥（`hopResume`）；`CocoTeamCommandBar` 拆为点主体开抽屉 + 尾部重置 3s 二次确认 + 超 4 人 `+N`。
  - **验真**：`oxfmt`/`oxlint`（172 规则）/设计系统 0 错 0 警、5 TS 工程 0 错、Vitest 全绿、隔离 `.coco-dev-profile` 只读实拍读图 0 错、合规与记忆严检 PASS。
- **下一步**：① 完成 `v1.2.18` 打包静默装机与 `Coco-Releases` 发布核验；② 阶段二单开**独立无状态 Pipeline**。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令（最高红线）**：**严禁使用 Coco 客户端向任何真实 AI 代理发送对话测试**（仅限 Vitest/Mock、静态门禁与不发消息只读 UI 实拍）。
- **2026 三厂防封 ToS**：禁提取/转发订阅 OAuth Token/Cookie；订阅仅本机原样拉起未修改官方 CLI/原生会话；定时任务必走官方 API Key；网页端仅内置浏览器人工访问。
- **隔离与流程**：禁碰正式版 Orca；开发态必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`；首轮禁改 + 三卡口与四问；先原型后封装；禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **质检**：`.\node_modules\.bin\oxlint.cmd -c config/oxlint-design-system.json <files>`；`node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs`；`.\node_modules\.bin\vitest.cmd run --maxWorkers=1 -c config/vitest.config.ts src/renderer/src/components/coco-codex-shell/ src/shared/automations/coco-automation-guard.test.ts src/shared/orchestration/team-group-native-room-sync.test.ts src/main/bots/bot-group-collab-guards.test.ts`
- **合规/记忆**：`node config/scripts/compliance/coco-compliance-check.mjs --online`；`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：导 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；停 `*\Programs\coco\*` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #94）」，严格遵守防封 ToS 红线、严禁用 Coco 客户端向任何真实代理发对话测试、干净 Windows 发行版视角及全局三卡口。
当前进度：方向 3 · 阶段一 + 设计 X 总指挥熔断自动收口/放行真续跑 + 成员胶囊防误触已落地并完成隔离态只读实拍与全门禁验真，已升 v1.2.18 并推送 coco/main。下一步请确认：检查/完成 v1.2.18 Windows 打包发布，或正式开启方向 3 · 阶段二（独立无状态 Pipeline）。
```
