# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-12` | 基线：`v1.4` | 状态：`#108`

## 1. 当前状态快照

- **基线与发版** 线上 `PAImouxing/Coco-Releases` Latest 为 **`v1.2.23`**（`coco/main` 已推至 `3f38fccd866` 及本记忆收口提交，本机已装 `Coco.exe` `1.2.23.0`，安装包 `159,437,273 B` / `152.05 MB`，较 `v1.2.22` 减重 `1.67 MB`）。
- **本轮 #108（方案 3 精修 + v1.2.23 发版）** ① 删 2 处真死导出（`readWorkspaceGitDiffReadOnly`、`findLatestStructuredTabInWorktree`）与 `gate:coco:full`；② 接活 `clampPipelineTimeout` 至保存/执行双层入口并补边界单测；③ 同步双语 README 至 `v1.2.23` 并纳入 `coco-compliance-check.mjs`；④ 完成 `build:win`、静默装机、三件套发布与 `check:coco:release` 线上验收。工作区洁净，旧壁纸仍在 `stash@{0}`。
- **研发外挂** `PAImouxing/geminidock-win`（零抢焦+任务模式）实测稳定，4 条铁律已置顶 `GemBridge`。
- **下一步备选** 可评估 `settings/appearance/themes/` 遗留 `v1.1.x` 零引用组件（关联 `stash@{0}` 旧壁纸需先确认去留），或直接进入新需求（推送如遇 `10809` 代理冲突，用 `-c remote.coco.proxy=http://127.0.0.1:10810`）。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令与子代理分界(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读实拍);**研发按 `AGENTS.md` 用 `research(flash)` 瘦调研,写码默认不自动派子代理,原型拍板后切窗保额度**。
- **2026 防封 ToS**:禁提取/转发订阅 OAuth Token/Cookie;订阅仅本机原样拉起未改官方 CLI/原生会话;定时任务必走官方 API Key;网页端仅内置浏览器人工访问。
- **隔离与流程**:禁碰 Orca;干净 Windows 视角;开发必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`;首轮禁改+三卡口/四问;先原型后封装;禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **Coco 独立门禁(收口唯一真源)**：`corepack pnpm check:coco`（含 6 项白名单护栏 + 离线合规 + 记忆严检，已脱钩上游 Orca 噪声；发版后核验线上 Release 跑 `corepack pnpm check:coco:release`）；快检：`corepack pnpm gate:coco`；**多态拼图实拍**：`node config/scripts/preflight/coco-visual-grid.mjs`（`--preset=core|bot-team|subpages`）
- **研发派活**：≥3文件/重活先 `geminidock-win:check` → 派桌面2 Gemini(`GemBridge`) → 主窗审 `diff`+`check:coco`。
- **单跑兜底**：`node config/scripts/compliance/coco-compliance-check.mjs --online`；`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：导 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；停 `*\Programs\coco\*` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\AGENTS.md 和 HANDOFF.md，首行标「已核验 HANDOFF（Coco #108）」。禁预载归档，禁碰正式版 Orca，守 2026 防封 ToS 和干净 Windows 视角。严禁用 Coco 客户端向真实 AI 发对话或派真实子代理测试，仅 Vitest、Mock、静态门禁和不发消息的只读实拍。
线上 Coco-Releases Latest 为 v1.2.23（已合入架构体检方案 1+2+3，安装包 152.05 MB，本机已装 Coco.exe 1.2.23.0，双语 README 版本一致性已纳入离线合规门禁，均已过 check:coco:release 线上全项验收），工作区干净，旧壁纸仍在 stash@{0}，请待命接收下一阶段任务。
```
