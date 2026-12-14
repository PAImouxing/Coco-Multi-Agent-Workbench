# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-14` | 基线：`v1.4` | 状态：`#119`

## 1. 当前状态快照

- **基线** `main`（`1c01d5688a3`，基于 `v1.2.27` 演进，已于本机完成全新干净装机；线上 Latest 仍为 `v1.2.27`，壁纸在 `stash@{0}`）。
- **本轮 #119** 完成：① `BotMark` 升级 60 FPS + `rAF`；② 修复群组归一化丢 `nativeBotGroupId`/`chatReplyMode`/`maxAutoHops` 导致群聊进不去；③ 侧栏常驻动态 Bot、AI 图标选择器去重仅留 19 个真动态 Bot；④ 修复主页切回白屏并补顶栏「返回对话」；⑤ 底栏复用 Orca `ProviderDetailsMenu`、设置唤起 Orca 原生设置窗（按推荐隐藏 7 项、去 Star Orca 穿帮）；⑥ Gemini 升级官方 `@google/gemini-cli`（干净 Windows `winget` 兜底 + `gemini-web` 迁移）；⑦ 去 AI 味重写中英文 README 与 `CHANGELOG.md`，加固干净 Windows 铁律至 `AGENTS.md`。
- **下一步** 用户实测全新装机版本；确认无新增调整后可按需发版 `v1.2.28` 至 `PAImouxing/Coco-Releases`。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令与子代理分界(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读 UI 实拍);**研发按 `AGENTS.md` 用 `research(flash)` 瘦调研,写码默认不自动派子代理,原型拍板后切窗保额度**。
- **2026 防封 ToS**:禁提取/转发订阅 OAuth Token/Cookie;订阅仅本机原样拉起未改官方 CLI/原生会话;定时任务必走官方 API Key;网页端仅内置浏览器人工访问。
- **隔离与流程**:禁碰 Orca;**一切改动强制站「干净 Windows」视角**;开发必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`;装机前必清 `%APPDATA%\coco` 保证全新状态;首轮禁改+先原型后封装;禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **Coco 独立门禁(收口真源)**：`corepack pnpm check:coco`（发版后 `check:coco:release`）；快检：`corepack pnpm gate:coco`；**多态实拍**：`node config/scripts/preflight/coco-visual-grid.mjs`
- **研发派活**：边界清晰 `>=3` 文件/`>=80` 行重活先 `geminidock-win:check` + **`gembridge status` 核 `/health: 200`** → 派桌面 2（`allowed_files` + `coco-*`）→ 主窗审 `audit` + 全量 `diff` + `check:coco`；高危/发版预授权 1 轮只读 `codex exec -s read-only --ephemeral`。
- **单跑兜底**：`node config/scripts/compliance/coco-compliance-check.mjs --online`；`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：导 `vcvars64.bat` 后 `corepack pnpm run build:win`；停 `*\Programs\coco\*` 并清 `%APPDATA%\coco` 后 `dist\coco-windows-setup.exe /S`；推代码代理冲突用 `-c remote.coco.proxy=http://127.0.0.1:10810`。

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\AGENTS.md 和 HANDOFF.md，首行标「已核验 HANDOFF（Coco #119）」。禁预载归档，禁碰正式版 Orca，守 2026 防封 ToS 和干净 Windows 视角。严禁用 Coco 客户端向真实 AI 发对话或派真实子代理测试，仅 Vitest、Mock、静态门禁和不发消息的只读实拍。
当前基线 v1.2.27+（#119 已提交：60 FPS BotMark、群聊/白屏修复、19 动态 Bot、Orca 底栏与设置、Gemini CLI 原生接入与干净 Windows 加固、去 AI 味文档重写，13/13 全绿并已干净装机）。请等我说明下一阶段目标。
```
