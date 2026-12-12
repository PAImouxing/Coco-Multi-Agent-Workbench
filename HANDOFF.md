# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-11` | 基线：`v1.4` | 状态：`#96`

## 1. 当前状态快照

- **版本与工作区**：线上已发 **`v1.2.19`（Latest）**，本机已静默装机 `1.2.19.0`；`coco/main` 已推至 `862130c5e1a`（干净）；旧壁纸在 `git stash`。
- **本轮落地（`#96` / `v1.2.19` 方向 3 · 阶段二收口）**：
  - **加密令牌与防封（`e2878cadbd3`）**：`custom-api-token-store.ts`（DPAPI 加密 + 多模型 + 自动清 `localStorage` 明文）、`CustomApiTokensSection.tsx`；`automation-terminal-launch.ts` 补 `evaluateCocoAutomationLaunchGuard` 及 `antigravity`/`agy` 校验。
  - **Bot 团队与发行版止血（`2d6033da589`）**：侧栏上「多模型协作群组」/下「Bot 团队」，原位挂 `CocoBotTeamView`；写码强制隔离 `git-worktree` / 非 Git 异步 `snapshot-sandbox`（2,000 文件/64 MB 硬限额 + 失败自清理）；补删除二次确认与运行中禁用、260ms 防抖防竞态与预检收敛；`coco-codex-shell-store.ts` 拆 `coco-codex-shell-session-actions.ts`。
  - **验真与发版（`862130c5e1a`）**：`coco-silent-gate --full --online` 全绿 0 错 0 警；10 套单测全绿；`build:win`（`161,139,527 B`）静默装机 `1.2.19.0` + 打包版冷启动验证通过；`Coco-Releases v1.2.19` Latest 3 资产 SHA256 一致。
- **下一步**：由你拍板下阶段方向（Bot 团队体验增强 / 方向 3 下阶段 / 线上反馈修复）。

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
请先读 D:\软件\coco\HANDOFF.md（禁预载归档），首行标「已核验 HANDOFF（Coco #96）」，守防封 ToS、严禁用 Coco 客户端向真实代理发对话/派真实子代理测试（研发用 research(flash) 瘦调研，原型拍板后切窗保额度）、干净 Windows 视角与全局三卡口。
进度：Coco v1.2.19（方向 3·阶段二：Bot 团队无状态流水线 + DPAPI 加密令牌 + 定时任务防封 + 侧栏上下分区 + 3 处发行版止血）已提交推送 coco/main、完成静默装机（1.2.19.0）并发布 Coco-Releases v1.2.19 Latest（3 资产 SHA256 一致）。
下一步：由我定下一阶段方向（Bot 团队体验增强 / 方向 3 下一阶段 / 线上反馈修复）。
```
