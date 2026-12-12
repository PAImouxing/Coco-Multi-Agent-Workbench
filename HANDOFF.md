# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-12` | 基线：`v1.4` | 状态：`#105`

## 1. 当前状态快照

- **基线与装机** 线上 v1.2.21（`debfb5eae00`）。本机 `main` 已封存 B+C（`d768c0c98d3`）、#104（`b5d5413c24c`）、#105 异步化与 v1.2.22（`21ea3d8c876`）及门禁脱钩（`068274bb33a`，均过 `lint-staged`）。已出 `dist/coco-windows-setup.exe`（153.72 MB）并静默装机 `Coco.exe` `1.2.22.0`。仅留 `.codex/coco-rules.md`，旧壁纸在 stash。**未推送或发 Release**。
- **本轮 #105（主进程 21 文件 sync-fs 归零 + v1.2.22）** 新增 `coco-async-file-io.ts`（路径串行写队列 + 唯一 tmp 原子替换 + Windows `EPERM`/`EBUSY` 重试）；`coco-credential-dir` 拆为纯路径 + 启动早期单飞异步迁移（零改 10 个上游凭证模块）；`pipelines`(11)、`skills/marketplace`(4)、`team-group`/`rate-limits`(3)、`custom-api-token-store`、`browser-cookie-detection` 全量异步化并修跨模型评审占锁竞态。
- **验证** `check-main-sync-fs-ratchet` exit 0（基线收紧至 1912，155 处超额 + 2 处基线归零）；`changed-code quality` 0 findings；`coco-silent-gate --full --online` 全绿（21 Vitest/在线合规/记忆严检）；`build:win` 全量校验绿并静默装机验收。
- **未决与后续** 如需公开发版，待确认后执行 `git push` 与 `PAImouxing/Coco-Releases` 发布；或开启下一阶段专项。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令与子代理分界(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读实拍);**研发按 `AGENTS.md` 用 `research(flash)` 瘦调研,写码默认不自动派子代理,原型拍板后切窗保额度**。
- **2026 防封 ToS**:禁提取/转发订阅 OAuth Token/Cookie;订阅仅本机原样拉起未改官方 CLI/原生会话;定时任务必走官方 API Key;网页端仅内置浏览器人工访问。
- **隔离与流程**:禁碰 Orca;干净 Windows 视角;开发必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`;首轮禁改+三卡口/四问;先原型后封装;禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **Coco 独立门禁(收口唯一真源)**：`corepack pnpm check:coco`（含 6 项白名单护栏 + 离线合规 + 记忆严检，已脱钩上游 Orca 噪声；发版后核验线上 Release 跑 `corepack pnpm check:coco:release`）；快检：`corepack pnpm gate:coco`；**多态拼图实拍**：`node config/scripts/preflight/coco-visual-grid.mjs`（`--preset=core|bot-team|subpages`）
- **单跑兜底**：`node config/scripts/compliance/coco-compliance-check.mjs --online`；`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：导 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；停 `*\Programs\coco\*` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\AGENTS.md 和 HANDOFF.md，首行标「已核验 HANDOFF（Coco #105）」。禁预载归档，禁碰正式版 Orca，守 2026 防封 ToS 和干净 Windows 视角。严禁用 Coco 客户端向真实 AI 发对话或派真实子代理测试，仅 Vitest、Mock、静态门禁和不发消息的只读实拍。
本机 main 已封存 B+C（d768c0c98d3）、#104 清债（b5d5413c24c）、#105 主进程 21 文件 sync-fs 全量异步化与 v1.2.22 发版（21ea3d8c876）及 Coco 独立门禁脱钩（068274bb33a），corepack pnpm check:coco 全项 PASS，已完成 build:win 并本机静默装机落盘 Coco.exe 1.2.22.0。工作区干净仅留 .codex/coco-rules.md，尚未推送远端或发布 GitHub Release，请待命确认下一步。
```
