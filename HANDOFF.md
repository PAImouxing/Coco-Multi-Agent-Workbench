# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-11` | 基线：`v1.4` | 状态：`#99`

## 1. 当前状态快照

- **版本与工作区**：线上为 **`v1.2.20`（Latest）**，本机已装 `1.2.20.0`；`coco/main` 已推至 **`98c473a3803`**（含方案 A+B 待发 `v1.2.21`，工作区干净）；旧壁纸在 `git stash`。
- **本轮落地（`#99` / 方案 A+B，已推 `coco/main` 待发版）**：
  - **CLI 护栏与只读双保险（`98c473a3803`）**：`pipeline-cli-guardrails.ts` 清洗 7 项父会话环境变量 + `COCO_PIPELINE_ACTIVE=1` 防递归 + 鉴权登录引导 + 只读步骤前后工作区指纹比对防越权篡改。
  - **TS 原生 ACP 与 14 CLI 注册表**：零 Python 依赖 `pipeline-acp-executor.ts`（JSON-RPC 2.0 stdio + 只读拦截写权限 + `await` 释放 Windows 句柄锁）；`pipeline-cli-registry.ts` 按本机实装动态支持 Gemini/Qwen/Kimi/DeepSeek Harness/CodeBuddy/MiniMax/OpenCode/Grok/Hermes/pi 等 10 个 ACP CLI 与 4 个无头 CLI。
  - **模板与目标助手**：`pipeline-templates.ts` 融入分级审查/二轮禁翻旧账/防 `.skip` 红线，`CocoBotTeamGoalBox` 新增「插入结构化目标模板」按钮；8 套 Vitest（26/26，含真实 Node stdio Mock ACP）与 `coco-silent-gate --full --online` 全绿。
- **下一步**：决定是否直接升版打包发布 **`v1.2.21`**，或继续叠加方案 C（单聊一键跨模型评审）后再统一发版。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令与子代理分界(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读实拍);**研发按 `AGENTS.md` 用 `research(flash)` 瘦调研,写码默认不自动派子代理,原型拍板后切窗保额度**。
- **2026 防封 ToS**:禁提取/转发订阅 OAuth Token/Cookie;订阅仅本机原样拉起未改官方 CLI/原生会话;定时任务必走官方 API Key;网页端仅内置浏览器人工访问。
- **隔离与流程**:禁碰 Orca;干净 Windows 视角;开发必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`;首轮禁改+三卡口/四问;先原型后封装;禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **静音门禁(首选)**：`node config/scripts/preflight/coco-silent-gate.mjs`（收口加 `--full` 聚合全检；`pnpm run gate:coco`）；**多态拼图实拍**：`node config/scripts/preflight/coco-visual-grid.mjs`（`--preset=core|bot-team|subpages` 或 `--images=...` 拼成 1 图单读）
- **单跑兜底**：`node config/scripts/compliance/coco-compliance-check.mjs --online`；`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：导 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；停 `*\Programs\coco\*` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\HANDOFF.md（禁预载归档），首行标「已核验 HANDOFF（Coco #99）」，守防封 ToS、严禁用 Coco 客户端向真实代理发对话/派真实子代理测试（研发用 research(flash) 瘦调研，原型拍板后切窗保额度）、干净 Windows 视角与全局三卡口。
进度：线上为 v1.2.20；coco/main 已推至 98c473a3803（落地 TS 原生 ACP 10+ 国产/开源 CLI 引擎 + CLI 环境清洗/防递归/只读防篡改护栏 + 分级审查与结构化目标模板，全门禁与 8 套 Vitest 26/26 全绿）。
下一步：由我决定是否直接升版打包发布 v1.2.21，或先叠加方案 C（单聊一键跨模型评审）后再统一发版。
```
