# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-12` | 基线：`v1.4` | 状态：`#106`

## 1. 当前状态快照

- **基线与发版** 线上与本机 `main` 已同步（含 B+C/`#104`/`#105` v1.2.22 `21ea3d8c876`/门禁脱钩 `068274bb33a`/防污规则 `a2730caf5cc`）。`PAImouxing/Coco-Releases` 已公开发布 **`v1.2.22`（Latest）**（含 `coco-windows-setup.exe` 153.72 MB / `.blockmap` / `latest.yml`），本机已装 `Coco.exe` `1.2.22.0`。
- **本轮 #106（v1.2.22 正式发版与收口）** `.codex/` 与 `.gemini-task/` 已纳入 `.gitignore` 及打包防污；推送 `coco/main` 并发布 `Coco-Releases v1.2.22`；工作区洁净，旧壁纸仍在 `stash@{0}`。
- **研发外挂** 已开源 `PAImouxing/geminidock-win`（零抢焦+任务模式），4 条 Coco 铁律已置顶 `GemBridge`。
- **下一步** 随时可开启下一阶段需求或专项优化（注意 `.git/config` 中 `remote.coco.proxy` 指向 `10809`，若与本机活跃 HTTP 代理端口 `10810` 冲突，推送时用 `-c remote.coco.proxy=http://127.0.0.1:10810` 或按需更新）。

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
请先读 D:\软件\coco\AGENTS.md 和 HANDOFF.md，首行标「已核验 HANDOFF（Coco #106）」。禁预载归档，禁碰正式版 Orca，守 2026 防封 ToS 和干净 Windows 视角。严禁用 Coco 客户端向真实 AI 发对话或派真实子代理测试，仅 Vitest、Mock、静态门禁和不发消息的只读实拍。
Coco v1.2.22 已完成正式发版（coco/main 已同步，PAImouxing/Coco-Releases Latest 为 v1.2.22，corepack pnpm check:coco:release 验收通过，本机已装 Coco.exe 1.2.22.0，旧壁纸仍在 stash@{0}），工作区干净，请待命接收下一阶段任务。
```
