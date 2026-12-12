# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-11` | 基线：`v1.4` | 状态：`#103`

## 1. 当前状态快照

- **基线** 正式版 v1.2.21，`main`/`coco/main` 指向 `debfb5eae00`（#100 收口），旧壁纸在 stash。工作区保留 B+C 全部未提交改动及 `.codex/coco-rules.md`，未提交、安装、打包或推送。
- **B 完整窗口闭环** 查明 `ERR_CONNECTION_REFUSED` 因 `dev-serve-config.ts` 仅设 `ORCA_DEV_RENDERER_PORT` 时启用 `host: '127.0.0.1'`，已改为 `serve` 默认绑定 `127.0.0.1`。隔离 `run-electron-vite-dev.mjs` 已完成 B 四态完整 Electron 只读实拍并读图（`.tmp/b-electron-live-grid.jpg`，零报错）。
- **本轮 #103（C 正式封装）** 用户拍板 C 原型、方案 A、左 Rail 入口及 `dev-serve-config.ts` 修复后已本机封装：共享类型与纯状态机（`src/shared/task-center/`）、全异步轻索引与只读 Git 指纹（`src/main/task-center/`，`node:fs/promises` + `@orca/process-host`，无 Git/非 Git 静默降级范围未知）、4 个只读/关联 IPC、评审/工作流/单聊被动脱敏采集，以及纯净浅色 `CocoTaskCenterView`（无原型数据/场景菜单，打开刷新零模型与调度）。
- **验证** 定向 Vitest（`--maxWorkers=1`，`task-center` 9 + 评审回归 8 = 17/17）全绿；正式任务中心四态隔离 Electron 实拍读图通过（`.tmp/c-electron-live-grid.jpg`，零报错，已清临时索引与进程）；`check:changed --maxWorkers=1` 的 `format`、`oxlint`、`oxlint-design-system`、4 端 `typecheck`、`unit tests` 及 `changed-code quality`（复验 0 findings）均通过，C 在 14 项存量债务中 0 回归（未改基线绕过）。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令与子代理分界(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读实拍);**研发按 `AGENTS.md` 用 `research(flash)` 瘦调研,写码默认不自动派子代理,原型拍板后切窗保额度**。
- **2026 防封 ToS**:禁提取/转发订阅 OAuth Token/Cookie;订阅仅本机原样拉起未改官方 CLI/原生会话;定时任务必走官方 API Key;网页端仅内置浏览器人工访问。
- **隔离与流程**:禁碰 Orca;干净 Windows 视角;开发必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`;首轮禁改+三卡口/四问;先原型后封装;禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **静音门禁(首选)**：`node config/scripts/preflight/coco-silent-gate.mjs`（收口另跑 `corepack pnpm check:changed --maxWorkers=1`）；**多态拼图实拍**：`node config/scripts/preflight/coco-visual-grid.mjs`（`--preset=core|bot-team|subpages` 或 `--images=...` 拼成 1 图单读）
- **单跑兜底**：`node config/scripts/compliance/coco-compliance-check.mjs --online`；`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：导 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；停 `*\Programs\coco\*` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\AGENTS.md 和 HANDOFF.md，首行标「已核验 HANDOFF（Coco #103）」。禁预载归档，禁碰正式版 Orca，守 2026 防封 ToS 和干净 Windows 视角。严禁用 Coco 客户端向真实 AI 发对话或派真实子代理测试，仅 Vitest、Mock、静态门禁和不发消息的只读实拍。
B 完整 Electron 实拍与 C 任务中心本机封装已完成（保留全部未提交更改与 .codex/coco-rules.md）。实拍见 .tmp/b-electron-live-grid.jpg 与 .tmp/c-electron-live-grid.jpg，C 零新增门禁回归，跨仓 14 项存量债务未改基线。当前未提交、安装、打包或推送，待确认下一步。
```
