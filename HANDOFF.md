# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-14` | 基线：`v1.4` | 状态：`#118`

## 1. 当前状态快照

- **基线** `main`（`253922befd2`，`v1.2.27`），线上与本机均 **`v1.2.27`**（壁纸在 `stash@{0}`）。
- **本轮 #118（Orca 纯净浅色壳层 + `BotMark` 正式封装与发版 `v1.2.27`）** 永锁 `CocoCodexShell` 纯净浅色壳，完整移植 `agent-hud-open`（Apache-2.0）`BotMark` 动效图标引擎（含 12 扩展代理 PNG + Gemini SVG），封装 236px `#F5F5F5` 一体化侧栏 + 扁平 5 导航 + 10px 圆角纯白画布 + Orca 顶栏与视图历史 + 26px 底栏 + 主页纯聊天探讨与五页统一标尺；`vitest` 79/79、`check:coco` 13/13、隔离态 6 页实拍 0 错与 `codex` 只读点审 `NO_BLOCKER` 全绿发版。
- **下一步** 待用户确认下一阶段演进目标（如深化多模型协作自动拉人运行时、定时挂载 Bot 团队真 Dry-Run 通道校验等）。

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
请先读 D:\软件\coco\AGENTS.md 和 HANDOFF.md，首行标「已核验 HANDOFF（Coco #118）」。禁预载归档，禁碰正式版 Orca，守 2026 防封 ToS 和干净 Windows 视角。严禁用 Coco 客户端向真实 AI 发对话或派真实子代理测试，仅 Vitest、Mock、静态门禁和不发消息的只读实拍。
当前基线 v1.2.27（永锁 CocoCodexShell 纯净浅色壳，已落地 Orca 视觉壳层与全站 agent-hud-open BotMark 动效图标，13/13 门禁与 6 页实拍 0 错全绿）。请等我说明下一阶段目标。
```
