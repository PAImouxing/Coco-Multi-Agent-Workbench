# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-14` | 基线：`v1.4` | 状态：`#120`

## 1. 当前状态快照

- **基线** `main` HEAD `aeaf4f6e444`（`v1.2.27`）；工作区含 `#120` + 本轮改动（66 文件，已过 `check:coco` 13/13 全绿并清 `%APPDATA%\coco` 全新装机 `06:59`，待实测后 `git commit`；壁纸在 `stash@{0}`）。
- **本轮累计**：① `#120`（Gemini ACP、切代理直进新对话、去首启弹窗/多标签穿帮、设置白名单）；② 弹窗去「本机统计」与顶 Tab、仅当前会话、修 `2.61M/272K` 误报、适配 `agy-dart v1.21.25`；③ 根治主页跳 `agy -p`（默认 `'chat'`、45 代理能力分流与左侧栏联动、去 `orca.cmd`、秒绑 `nativeTabId`、零阻塞发送、WinINET 代理透传）；④ 规则升级分厂商并落地 `.agents/hooks.json` 护栏（过 Codex 审 diff 与单测）。
- **下一步** 实测 `06:59` 新装机版，确认后更 `STATE_LOG`、`git commit` 并按需发 `v1.2.28`。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读 UI 实拍);研发用 `research(flash)` 瘦调研,写码默认不自动派子代理。
- **强制对齐、X/GitHub调研、联动与双路 Codex(每次必做)**:首轮禁改核心文件;出方案前必**先搜 X/GitHub** + **查全客户端联动波及面** + 复述原话意图与四维对齐 + 原话直传只读 Codex(`gpt-6.3-astra`/`low`)双路出方案;**每次改完收口前必再叫 Codex(`gpt-6.3-astra`/`low`)只读审一遍 diff**。
- **代理接入与账户安全 & 隔离**:分厂商按最新官方条款接入(优先官方 SDK/App Server/ACP/官方 CLI 与授权 OAuth,禁未授权偷提/转发订阅 Token/Cookie);禁碰 Orca;**一切改动强制站「干净 Windows」视角**;装机前必清 `%APPDATA%\coco`;禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **门禁**：`corepack pnpm check:coco`（发版后 `check:coco:release`）；快检 `gate:coco`；记忆严检 `node .project-memory/compact-memory.mjs --check --strict`
- **研发派活**：`>=3` 文件/`>=80` 行重活先 `geminidock-win:check` + `gembridge status` 核 `/health: 200` → 派桌面 2（`allowed_files` + `coco-*`）→ 主窗审 `audit` + `diff` + Codex 审 diff + `check:coco`。
- **打包装机**：导 `vcvars64.bat` 后 `corepack pnpm run build:win`；停 `*\Programs\coco\*` 清 `%APPDATA%\coco` 后 `dist\coco-windows-setup.exe /S`；推代码代理冲突用 `-c remote.coco.proxy=http://127.0.0.1:10810`。

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\AGENTS.md 和 HANDOFF.md，首行标「已核验 HANDOFF（Coco #120）」。禁预载归档，禁碰正式版 Orca，严守「干净 Windows」视角与分厂商代理接入安全底线。
【每次必做硬流程】① 新需求出方案前必先搜 X/GitHub 调研最新动态与坑；② 必排查改动对客户端其余模块的联动波及面（不只改字面点位）；③ 首轮禁改核心文件，必复述原话意图+四维对齐+原话直传只读 Codex(gpt-6.3-astra/low)双路出方案（仅简单确认类回复免调 Codex）；④ 改完收口前必交只读 Codex(gpt-6.3-astra/low)审 diff + 过 check:coco 13/13；⑤ 严禁用 Coco 向真实 AI 发对话测试。
当前基线 v1.2.27+（工作区含 #120 + 上下文单视图/agy-dart v1.21.25 + 主页直进原生聊天/45代理分流联动/Windows代理透传 + .agents/hooks.json 护栏，已过 check:coco 13/13 并完成 06:59 全新装机，待实测后收口提交）。
```
