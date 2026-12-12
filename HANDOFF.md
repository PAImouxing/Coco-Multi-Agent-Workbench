# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-11` | 基线：`v1.4` | 状态：`#104`

## 1. 当前状态快照

- **基线** 线上正式版 v1.2.21（`debfb5eae00`）。本机 `main` 已封存 B+C 本地提交 `d768c0c98d3`（73 文件）及本轮第 1 层高价值清债提交（14 文件，均过 `lint-staged`，零 `--no-verify`）。保留本机未跟踪 `.codex/coco-rules.md`，旧壁纸在 stash。未推送、打包或安装。
- **B+C 已验收交付** `dev-serve-config.ts` 默认绑定 `127.0.0.1` 解决 Windows 环回连接失败；B 与 C 任务中心均已完成完整隔离 Electron 四态只读实拍并读图（`.tmp/b-electron-live-grid.jpg`、`.tmp/c-electron-live-grid.jpg`，零报错）；C 共享状态机、全异步轻索引、只读 Git 指纹与左 Rail 独立浅色视图全部落地且按干净 Windows 视角兜底。
- **本轮 #104（第 1 层高价值清债）** 14 文件清零 3 项门禁与 10 个 Coco 壳组件退化：`QuotaDashboardPanel` 迁 `installWindowVisibilityInterval`（防隐藏轮询，加固 ToS）；`pipeline-isolation`/`pipeline-shell-executor` 迁 `@orca/process-host`；`CocoTeamRoomView`/`CocoLandingCommandHub` 改 `selectWorktreesByRepo`；新增 `coco-async-finally.ts` 清零 React Compiler bailout。
- **验证** `recurring-timer`、`process-host-imports`、`workspace-record-read` 均 exit 0；`changed-code quality` 0 findings；双端 `typecheck`、`oxlint`、设计系统门禁 0 错；Vitest `--maxWorkers=1` 12/12 全过。未改基线与无关模块；后续可选异步化 `main-sync-fs` 或直接 `build:win`。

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
请先读 D:\软件\coco\AGENTS.md 和 HANDOFF.md，首行标「已核验 HANDOFF（Coco #104）」。禁预载归档，禁碰正式版 Orca，守 2026 防封 ToS 和干净 Windows 视角。严禁用 Coco 客户端向真实 AI 发对话或派真实子代理测试，仅 Vitest、Mock、静态门禁和不发消息的只读实拍。
本机 main 已封存 B+C（d768c0c98d3）与第 1 层高价值清债提交（14 文件，3 项仓库门禁与 10 个 Coco 壳 React Compiler 退化清零，工作区干净仅留 .codex/coco-rules.md）。尚未推送、打包或安装，待确认下一步（直接合规校验+build:win 装机，或单开专项异步化主进程 main-sync-fs-ratchet）。
```
