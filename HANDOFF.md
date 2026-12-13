# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-13` | 基线：`v1.4` | 状态：`#114`

## 1. 当前状态快照

- **基线与发版** 线上 `PAImouxing/Coco-Releases` Latest 为 **`v1.2.24`**（`395fdbb6fcd`，已推 `coco/main`；本机已装 `Coco.exe 1.2.24.0`，安装包 `152.08 MB`，`app.asar` 零泄漏；旧壁纸仍在 `stash@{0}`）。
- **本轮 #114（`v1.2.24` 发版 + Phase 3 原型定稿）** ① 正式发布 `v1.2.24`（整合 `#110–#113` 群聊/工作流/定时任务统一时间线与零明文 API Key 探针），本机装机与线上合规验真全绿；② Phase 3 方向 A 原型定稿（`D:\软件\豆包\下载\Coco\proto-src\`，`sha256=189eeb954e05`）：清理 `connector` 死方言为 `task-audit`，任务中心右栏收敛 2-Tab「因果轨 | 来源详情」（`retry`/`pending`/`roundtrip`/`broken` 跨节点失效弧、只读回跳、脱敏复核清单与浅/深双态），`plan-c.cjs` 43/43 + `plan-b.cjs` 与 6 态读图全绿。
- **下一步** 新开窗推进 **Phase 3 任务中心源码封装**：清 `timeline-types.ts` 中 `connector` 为 `task-audit` 补构图单测；`CocoTaskCenterView` 接入 `CocoTimelineInspectorShell` 2-Tab「因果轨 | 来源详情」+ 只读回跳与脱敏复核清单。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令与子代理分界(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读实拍);**研发按 `AGENTS.md` 用 `research(flash)` 瘦调研,写码默认不自动派子代理,原型拍板后切窗保额度**。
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
请先读 D:\软件\coco\AGENTS.md 和 HANDOFF.md，首行标「已核验 HANDOFF（Coco #114）」。禁预载归档，禁碰正式版 Orca，守 2026 防封 ToS 和干净 Windows 视角。严禁用 Coco 客户端向真实 AI 发对话或派真实子代理测试，仅 Vitest、Mock、静态门禁和不发消息的只读实拍。
线上 Coco-Releases Latest 为 v1.2.24（395fdbb6fcd，本机已装 1.2.24.0），Phase 3 任务中心时间线原型已定稿（proto-src sha256=189eeb954e05：清理 connector 为 task-audit，右栏 2-Tab 因果轨|来源详情 + 失效断弧 + 只读回跳 + 脱敏复核清单，plan-c 43/43 与 6 态读图全绿），工作区干净。请按原型定稿推进 Phase 3 任务中心 Coco 源码封装（先对齐计划再落地）。
```
