# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-13` | 基线：`v1.4` | 状态：`#116`

## 1. 当前状态快照

- **基线与发版** 线上 `PAImouxing/Coco-Releases` Latest 为 **`v1.2.26`**（已推 `coco/main`；本机已装 `Coco.exe 1.2.26.0`，`app.asar` 零泄漏；旧壁纸仍在 `stash@{0}`）。
- **本轮 #116（协作三大板块重构 + 仿 Orca 视觉精修 + `v1.2.26` 正式发版）** ① 历经 Claude Opus 5.5 + Codex 双独立评审定稿高保真原型 `proto-src/17-collab-v2.*`；② 正式源码重构左侧「协作」为「多模型协作 | Bot 团队 | 定时任务」，落地全宽新建按钮、28px 柔和色头像双行抽屉成员、右键删除、26px 仿 Orca 底部状态条；③ 新增静态双轨大白话协议 `plain-human-tone.ts`（对内专业、对外大白话，不破缓存）并升级时间线为精确 90° 圆角地铁轨，补齐 Bot 团队高危丢弃二次确认与定时任务托盘/API Key 提示；④ `check:coco` 13/13 全绿并完成 `v1.2.26` 打包、装机与线上发布。
- **下一步** 下一窗可基于 `v1.2.26` 深化多模型协作自动拉人运行时（实时两池同步 + 成果置顶面板）与定时任务挂载 Bot 团队真 Dry-Run 通道校验，或开展本地只读多态视觉精调。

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
请先读 D:\软件\coco\AGENTS.md 和 HANDOFF.md，首行标「已核验 HANDOFF（Coco #116）」。禁预载归档，禁碰正式版 Orca，守 2026 防封 ToS 和干净 Windows 视角。严禁用 Coco 客户端向真实 AI 发对话或派真实子代理测试，仅 Vitest、Mock、静态门禁和不发消息的只读实拍。
线上 Coco-Releases Latest 为 v1.2.26（本机已装 1.2.26.0），协作三大板块（多模型协作/Bot 团队/定时任务）重构、仿 Orca 纸感侧栏、内置双轨大白话协议与 90° 圆角时间线已封装发版且 check:coco:release 全绿，工作区干净。请待我说明下一阶段目标后按三卡口/四问先对齐计划。
```
