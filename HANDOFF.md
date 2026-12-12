# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-11` | 基线：`v1.4` | 状态：`#97`

## 1. 当前状态快照

- **版本与工作区**：线上为 **`v1.2.19`（Latest）**，本机已装 `1.2.19.0`；`coco/main` 已推进至 **`a0be92613e5`**（含净屏热修待发 `v1.2.20`，工作区干净）；旧壁纸在 `git stash`。
- **本轮落地（`#97` / 净屏治理，已推 `coco/main` 待发版）**：
  - **上游自动弹窗白名单总闸（`a0be92613e5`）**：新增 `coco-upstream-popup-policy.ts` 与回归单测；在 Coco 外壳下全面屏蔽全部 12 类上游 Orca 自动弹窗/浮卡（6 个 `FeatureTipsModal` 含「搜索所有智能体会话」与右下角 `ChatUiHereCornerCard`、`FeatureWallModal`、`SetupGuideModal`、`ContextualTourOverlay`、`TelemetryFirstLaunchSurface`、`SkillFreshnessNudge`、`AgentHookConsentCard`、`CodexSharedSettingsNoticeCard`、`McpStaleTerminalsStartupOffer`、`LanguagePackDiscoveryHost`、`UnexpectedSignoutCard`）；完整保留 Coco 首次引导、`UpdateCard`、关窗确认与用户主动点开的业务弹窗。
  - **验真**：`coco-upstream-popup-policy.test.ts`（2/2）与 `coco-silent-gate --full --online` 全项 PASS（0 错 0 警）。
- **上轮基线（`#96` / `v1.2.19` 已发版）**：方向 3 · 阶段二（Bot 团队无状态流水线 + DPAPI 加密令牌 + 定时任务防封 + 侧栏上下分区 + 3 处发行版止血）已发布 `Coco-Releases v1.2.19` Latest。
- **下一步**：决定是否立刻基于 `a0be92613e5` 打包静默装机并发布 **`v1.2.20`** 净屏热修版，或先继续叠加其他体验优化再统一发版。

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
请先读 D:\软件\coco\HANDOFF.md（禁预载归档），首行标「已核验 HANDOFF（Coco #97）」，守防封 ToS、严禁用 Coco 客户端向真实代理发对话/派真实子代理测试（研发用 research(flash) 瘦调研，原型拍板后切窗保额度）、干净 Windows 视角与全局三卡口。
进度：线上为 v1.2.19；coco/main 已推至 a0be92613e5（落地 Coco 壳上游自动弹窗白名单总闸，全面屏蔽 12 类上游 Orca 推广弹窗/浮卡/Nudge，全门禁 0 错 0 警）。
下一步：由我决定是立刻打包发 v1.2.20 净屏热修版，还是继续叠加其他改进再统一发版。
```
