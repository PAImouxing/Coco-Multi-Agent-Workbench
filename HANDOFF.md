# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-11` | 基线：`v1.4` | 状态：`#98`

## 1. 当前状态快照

- **版本与工作区**：线上已发 **`v1.2.20`（Latest）**，本机已静默重装 `1.2.20.0`；`coco/main` 已推至 **`774c2f2bddd`**（干净）；旧壁纸在 `git stash`。
- **本轮落地（`#98` / `v1.2.20` 净屏热修正式发版）**：
  - **上游自动弹窗白名单总闸（`a0be92613e5`）**：新增 `coco-upstream-popup-policy.ts` 及单测；Coco 外壳下屏蔽全部 12 类上游自动弹窗/浮卡（6 个 `FeatureTipsModal` 含「搜索所有智能体会话」与 `ChatUiHereCornerCard`、`FeatureWallModal`、`SetupGuideModal`、`ContextualTourOverlay`、`TelemetryFirstLaunchSurface`、`SkillFreshnessNudge`、`AgentHookConsentCard`、`CodexSharedSettingsNoticeCard`、`McpStaleTerminalsStartupOffer`、`LanguagePackDiscoveryHost`、`UnexpectedSignoutCard`）；保留 Coco 首次引导、`UpdateCard`、关窗确认与主动业务弹窗。
  - **打包与发版（`774c2f2bddd`）**：`coco-silent-gate --full --online` 全绿；`build:win`（`161,140,529 B`）静默装机 `1.2.20.0` + 隔离冷启动验真；发布 `Coco-Releases v1.2.20` Latest（3 资产 SHA256 一致）。
- **上轮基线（`#96` / `v1.2.19`）**：方向 3 · 阶段二（Bot 团队无状态流水线 + DPAPI 加密令牌 + 定时任务防封 + 侧栏上下分区）。
- **下一步**：由你拍板下阶段方向（Bot 团队后续增强 / 方向 3 下阶段 / 真机体验反馈修复）。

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
请先读 D:\软件\coco\HANDOFF.md（禁预载归档），首行标「已核验 HANDOFF（Coco #98）」，守防封 ToS、严禁用 Coco 客户端向真实代理发对话/派真实子代理测试（研发用 research(flash) 瘦调研，原型拍板后切窗保额度）、干净 Windows 视角与全局三卡口。
进度：Coco v1.2.20 净屏热修版（Coco 壳 12 类上游自动弹窗白名单总闸）已提交推送 coco/main（774c2f2bddd）、静默重装 1.2.20.0 并发布 Coco-Releases v1.2.20 Latest（3 资产 SHA256 一致）。
下一步：由我定下一阶段方向（Bot 团队后续增强 / 方向 3 下一阶段 / 真机体验反馈修复）。
```
