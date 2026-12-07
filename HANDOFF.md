# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-07` | 基线：`v1.4` | 状态：`#74`

## 1. 当前状态快照

- **版本与分支**：`main` 最新业务提交 **`3b2b7c753ca`**（已推送 `coco/main`）；本机已静默安装最新干净签章包（`331.26 MB`）；公开仓 `PAImouxing/Coco-Releases` 当前最新为 `v1.2.2`（待按需发版）；旧动态壁纸改动存于 `git stash`。
- **「100% 真可用化」3 阶段全部完工并实测验收**：
  1. **阶段 1（`4e6e56930df`）**：主对话直连原生结构化引擎、动态模型目录、参数与附件路径透传、历史真续聊、零假回复。
  2. **阶段 2（`3b2b7c753ca`）**：协同页与侧栏统一接管 `multiModelTeamWorkspace`，清零假群组/假黑板/假方案 A/B，直连真实 `BASELINE.md`/`STATE_LOG.md`、真实 Git Worktree、启动总指挥与原生群聊；定时任务页直连 Runtime RPC（`automation.list/create/update/runNow/delete` + `onChanged`）+ T1 弹窗（标准 RRULE + 官方 API Key 防封闸门）。
  3. **阶段 3（`3b2b7c753ca`）**：自定义中心清零假插件/技能/伙伴，直连真插件、真技能、真 Bots（`useBots` + `openBotHomeTab` + `NewBotDialog`）及诚实空态；原型 [coco-t3-prototype.html](file:///D:/软件/豆包/下载/Coco/coco-t3-prototype.html) 已同步。
- **验收**：`oxfmt`/`oxlint` 172 规则/设计系统门禁/`tsconfig.tc.web.json` + Vitest 16/16 + `build:win` + 隔离 profile 无弹窗只读实拍 5 图（`PAGE_ERRORS_COUNT=0`，0 假残留，0 次向真代理发对话）全绿。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令（最高红线）**：**严禁使用 Coco 客户端向任何真实 AI 代理发送对话测试**（测试仅限 Vitest 单测/Mock、静态门禁与不发消息的只读 UI 实拍）。
- **2026 三厂防封 ToS**：禁提取/转发消费订阅 OAuth Token/Cookie；订阅仅本机原样拉起未修改官方 CLI/原生会话；定时任务必走官方 API Key；网页端仅内置浏览器人工访问。
- **隔离与流程**：严禁触碰正式版 Orca；开发态必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`；新需求首轮禁改 + 重述目标问题与深入四问；改界面先改原型预览再封装；禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **质检**：`.\node_modules\.bin\oxlint.cmd -c config/oxlint-design-system.json <files>`；`node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs --project=config/tsconfig.tc.web.json`
- **记忆与卫生自检**：`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：加载 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；仅停 `*\Programs\coco\Coco.exe` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #74）」，严格遵守防封 ToS 红线、严禁用 Coco 客户端向任何真实代理发对话测试、重述目标问题与深入四问及长期工作流（界面改版先改原型预览确认，拍板后再封装客户端）。
当前进度：Coco v2「100% 真可用化」全部 3 阶段（主对话原生引擎 + 协同群与定时任务真后端/T1 防封闸门 + 自定义中心真插件/技能/工作伙伴）已全部落地（3b2b7c753ca）、全门禁与 16/16 单测绿灯，并已完成 build:win 签章重打包（331.26 MB）、静默更新本机与只读 UI 5 图实拍验收。
下一步：按需进行 GitHub Release 发版（如 v1.2.3）或开展下一阶段体验优化。
```
