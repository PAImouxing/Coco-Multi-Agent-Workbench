# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-10` | 基线：`v1.4` | 状态：`#86`

## 1. 当前状态快照

- **版本与提交**：`main` 最新业务提交 **`fbd7d847540`**（未推 `coco/main` 与未发 `v1.2.12`）；本机 `Coco.exe` 已静默装机（`153.62 MB`，最后 3 处 pre-commit 护栏微调在装机后提交，发版前需重打）；旧动态壁纸在 `git stash`。
- **本轮已交付升级（`#86`）**：
  - **画布与 55 图标识别**：欢迎空态改为对应代理图标（`22px`）+ 无下划线标题；补齐 14 主流离线 PNG + 仓库 5 图标，`coco-agent-icon-resolver.ts` 按域名/CLI/别名全站识别（主对话 7 处 + 多 Bot 3 处，单色暗色反色）。
  - **协同抽屉与 P1.5**：左树点群进群设置、点总管/群员滑出 `420px` `CocoTeamMemberDrawer`（头像/13 预设/代理模型/只读/红线/总管防删），主画布新增全成员芯片区双向联动。
  - **P0/P1/P2 升级**：P0 `coco-automation-guard.ts` 接入主进程强校验 API Key、连败熔断与 `--max-turns`；P1 主输入框接入 `/` 本机技能补全（`CocoSlashSkillMenu`）与 CLI 就绪态；P2 接入全局 `Ctrl+K` `CocoCommandPalette`（含 IME 护栏）。
  - **验收**：husky pre-commit 全绿、5 TS 工程 0 错、Vitest 10 套 52/52 全绿。
- **后续方向**：确认体验无误后 `git push coco main`、升 `v1.2.12` 重打 `build:win` 覆盖装机并发 `PAImouxing/Coco-Releases` Latest，补做隔离态亮/暗只读截屏实拍。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令（最高红线）**：**严禁使用 Coco 客户端向任何真实 AI 代理发送对话测试**（仅限 Vitest 单测/Mock、静态门禁与不发消息的只读 UI 实拍）。
- **2026 三厂防封 ToS**：禁提取/转发消费订阅 OAuth Token/Cookie；订阅仅本机原样拉起未修改官方 CLI/原生会话；定时任务必走官方 API Key；网页端仅内置浏览器人工访问。
- **隔离与流程**：严禁触碰正式版 Orca；开发态必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`；新需求首轮禁改 + 重述目标与深入四问；改界面先原型再封装；禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **质检**：`.\node_modules\.bin\oxlint.cmd -c config/oxlint-design-system.json <files>`；`node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs`；`npx vitest run -c config/vitest.config.ts src/renderer/src/components/coco-codex-shell/ src/shared/automations/coco-automation-guard.test.ts`
- **记忆自检**：`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：导入 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；仅停 `*\Programs\coco\Coco.exe` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #86）」，严格遵守防封 ToS 红线、严禁用 Coco 客户端向任何真实代理发对话测试及全局双栏卡口（【挑刺与盲区】+【配套补齐】）。
当前进度：Coco 业务升级已提交 main（fbd7d847540），含欢迎画布代理图标+55离线AI图标全站识别+多Bot树形分流与420px群员抽屉+群主画布全成员卡片+P0定时主进程硬熔断+P1主输入框/技能补全与CLI健康态+P2全局Ctrl+K面板，5 TS工程0错、Vitest 10套52/52全绿、husky pre-commit全绿。待推送 coco/main 并按需发 v1.2.12 装机包。
```
