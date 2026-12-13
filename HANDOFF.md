# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-13` | 基线：`v1.4` | 状态：`#115`

## 1. 当前状态快照

- **基线与发版** 线上 `PAImouxing/Coco-Releases` Latest 为 **`v1.2.25`**（`9f6222dd5d2`，已推 `coco/main`；本机已装 `Coco.exe 1.2.25.0`，安装包 `152.08 MB`，`app.asar` 零泄漏；旧壁纸仍在 `stash@{0}`）。
- **本轮 #115（Phase 3 任务中心源码封装 + `v1.2.25` 正式发版）** ① 桌面 2 白名单交付波次 1 构图/投影（清 `connector` 为 `task-audit`，补通 `relatedReviewId`/`sourceSessionId`/`reviewVerdict`）；② 主窗落地跨节点 `broken` 断弧（`×` + `已过期`）、`CocoTaskCenterView` 2-Tab「因果轨 | 来源详情」+ 只读回跳与 4 态无弹窗实拍读图；③ 1 轮只读 `codex` 点审闭环 3 P1 + 3 P2（零写盘回跳、全路径/UNC/`Authorization: Basic` 脱敏、缺失会话降级、非法时间戳与剪贴板防错）；④ `check:coco` 13/13 全绿并完成 `v1.2.25` 打包、装机与线上发布。
- **下一步** 统一时间线 Phase 1–3（群聊 / 工作流 / 定时任务 / 任务中心）已全线封装发版完毕；下一窗可按需开展下一阶段需求调研、原型设计或性能/体验深化。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令与子代理分界(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读 UI 实拍);**研发按 `AGENTS.md` 用 `research(flash)` 瘦调研,写码默认不自动派子代理,原型拍板后切窗保额度**。
- **2026 防封 ToS**:禁提取/转发订阅 OAuth Token/Cookie;订阅仅本机原样拉起未改官方 CLI/原生会话;定时任务必走官方 API Key;网页端仅内置浏览器人工访问。
- **隔离与流程**:禁碰 Orca;干净 Windows 视角;开发必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`;首轮禁改+三卡口/四问;先原型后封装;禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **Coco 独立门禁(收口真源)**：`corepack pnpm check:coco`（6 项护栏 + 离线合规 + 记忆严检；发版后 `check:coco:release`）；快检：`corepack pnpm gate:coco`；**多态实拍**：`node config/scripts/preflight/coco-visual-grid.mjs`
- **研发派活**：边界清晰 `>=3` 文件/`>=80` 行重活先 `geminidock-win:check` + **`gembridge status` 核 `/health: 200`**（禁进程名 grep）→ 派桌面 2（`allowed_files` + `coco-*`）→ 主窗审 `audit` + 全量 `diff` + `check:coco`；高危/发版预授权 1 轮只读 `codex exec -s read-only --ephemeral`。
- **单跑兜底**：`node config/scripts/compliance/coco-compliance-check.mjs --online`；`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：导 `vcvars64.bat` 后 `corepack pnpm run build:win`；停 `*\Programs\coco\*` 后 `dist\coco-windows-setup.exe /S`；推代码代理冲突用 `-c remote.coco.proxy=http://127.0.0.1:10810`。

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\AGENTS.md 和 HANDOFF.md，首行标「已核验 HANDOFF（Coco #115）」。禁预载归档，禁碰正式版 Orca，守 2026 防封 ToS 和干净 Windows 视角。严禁用 Coco 客户端向真实 AI 发对话或派真实子代理测试，仅 Vitest、Mock、静态门禁和不发消息的只读实拍。
线上 Coco-Releases Latest 为 v1.2.25（9f6222dd5d2，本机已装 1.2.25.0），统一时间线 Phase 1–3（群聊/工作流/定时任务/任务中心因果轨与脱敏复核清单）已全线封装发版且 check:coco:release 全绿，工作区干净。请待我说明下一阶段目标后按三卡口/四问先对齐计划。
```
