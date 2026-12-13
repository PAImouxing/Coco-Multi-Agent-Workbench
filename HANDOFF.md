# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-13` | 基线：`v1.4` | 状态：`#113`

## 1. 当前状态快照

- **基线与发版** 线上 `PAImouxing/Coco-Releases` Latest 为 **`v1.2.23`**（本机已装 `Coco.exe` `1.2.23.0`，安装包 `152.05 MB`；旧壁纸仍在 `stash@{0}`）。
- **本轮 #113（Phase 2 统一时间线壳层封装合入 `main`）** 提交 `0f9b0637584`（叠加 `#111` `f9d7bd6d174`、`#112` `34b9676c0aa` 未推送）：① 抽通用 `CocoTimelineInspectorShell`，瘦身 `CocoGroupTimelineInspector` 零回归；② `shared/timeline` 落地工作流 8 态+门禁回退三节点及定时任务 9 态单轨纯构图；③ 接入工作流 2-Tab「时间线|交付」（`zero-models` 不占右栏）与定时任务 2-Tab「运行轨|护栏」+运行卡片流（空列表不占右栏）+ 主进程零明文探针 `inspectScheduledApiKeyStatus`；④ 经只读 `codex` 点审加固 3 P1 + 2 P2，40/40 Vitest、`check:coco` 13/13、`build:desktop` 及无弹窗 4 态实拍全绿。
- **下一步备选** 推进 **`v1.2.24` 打包装机与发版**（`vcvars64.bat` → `build:win` → 静默装机 → 推送发版，代理冲突用 `-c remote.coco.proxy=http://127.0.0.1:10810`，发版后跑 `check:coco:release`）。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令与子代理分界(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读实拍);**研发按 `AGENTS.md` 用 `research(flash)` 瘦调研,写码默认不自动派子代理,原型拍板后切窗保额度**。
- **2026 防封 ToS**:禁提取/转发订阅 OAuth Token/Cookie;订阅仅本机原样拉起未改官方 CLI/原生会话;定时任务必走官方 API Key;网页端仅内置浏览器人工访问。
- **隔离与流程**:禁碰 Orca;干净 Windows 视角;开发必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`;首轮禁改+三卡口/四问;先原型后封装;禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **Coco 独立门禁(收口真源)**：`corepack pnpm check:coco`（6 项护栏 + 离线合规 + 记忆严检；发版后跑 `check:coco:release`）；快检：`corepack pnpm gate:coco`；**多态实拍**：`node config/scripts/preflight/coco-visual-grid.mjs`
- **研发派活**：边界清晰 `>=3` 文件/`>=80` 行重活先 `geminidock-win:check` + **`gembridge status` 核 `/health: 200`**（禁按进程名 grep 误判）→ 派桌面 2（`allowed_files` + `coco-*`）→ 主窗审 `audit` + 全量 `diff` + `check:coco`；高危/发版预授权 1 轮只读 `codex exec -s read-only --ephemeral`。
- **单跑兜底**：`node config/scripts/compliance/coco-compliance-check.mjs --online`；`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：导 `vcvars64.bat` 后 `corepack pnpm run build:win`；停 `*\Programs\coco\*` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\AGENTS.md 和 HANDOFF.md，首行标「已核验 HANDOFF（Coco #113）」。禁预载归档，禁碰正式版 Orca，守 2026 防封 ToS 和干净 Windows 视角。严禁用 Coco 客户端向真实 AI 发对话或派真实子代理测试，仅 Vitest、Mock、静态门禁和不发消息的只读实拍。
线上 Coco-Releases Latest 为 v1.2.23，#111–#113 已合入 Phase 1 深修（f9d7bd6d174）、群组精修（34b9676c0aa）及 Phase 2 工作流/定时任务统一时间线封装与 Codex 3 P1 加固（0f9b0637584，40/40 Vitest、check:coco 13/13、build:desktop 与无弹窗 4 态实拍全绿，未推送），工作区干净。请推进 v1.2.24 打包、本机装机与发版收口（或按需启动 Phase 3 规划）。
```
