# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-07` | 基线：`v1.4` | 状态：`#73`

## 1. 当前状态快照

- **版本与分支**：`main` 最新业务提交 **`4e6e56930df`**（已推送 `coco/main`）；公开仓 `PAImouxing/Coco-Releases` `v1.2.2` 已替换为零泄漏干净包（`331.25 MB`）；旧动态壁纸改动存于 `git stash`。
- **「100% 真可用化」3 阶段进度（已拍板选项 A + 主对话走原生 `nativeChat`）**：
  1. **阶段 1（已完成并实测，`4e6e56930df`）**：主对话直连宿主 `launchAgentInNewTabWithOutcome`（`requestedSurface:'chat'`）原生结构化对话并 1:1 绑定 `nativeTabId`（删会话同步 `closeUnifiedTab`）；接通 `useTeamAgentModelCatalog` 动态模型目录、`model`/`effort`/`permissionMode` 真实透传与持久化、`fs.getPathForFile` 绝对路径附件、`resumeAiVaultSessionInNewChat` 历史真续聊、自定义 CLI 首次启动/后续仅送 stdin、清零假 `'api'` 空壳、接通 `updater.getVersion()` 动态版本，彻底清零假回复/假步骤/假 Token 估算（单测 6/6 + 全门禁 0 错 0 警）。
  2. **阶段 2（下一步待做）**：改造 `CocoTeamRoomView.tsx`（砍掉静态假黑板与假方案 A/B，直连宿主真 `team-groups` + 真实 Worktree）与 `CocoAutomationsView.tsx`（直连 `window.api.automations` 显示真实任务列表、一键用模板创建真任务/启停/立即运行）；界面改版先改 [coco-t3-prototype.html](file:///D:/软件/豆包/下载/Coco/coco-t3-prototype.html) 预览确认。
  3. **阶段 3（待做）**：改造 `CocoCustomizeView.tsx` 清零假 `FALLBACK_PLUGINS`/`FALLBACK_SKILLS`/`BOT_ITEMS`，接通真实空态与真工作伙伴；完成后统一重打包 `build:win` 与静默更新本机（并只读 UI 截屏核验）。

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
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #73）」，严格遵守防封 ToS 红线、严禁用 Coco 客户端向任何真实代理发对话测试、重述目标问题与深入四问及长期工作流（界面改版先改原型预览确认，拍板后再封装客户端）。
当前进度：Coco v2「100% 真可用化」阶段 1（主对话直连原生结构化对话引擎 + 零假回复 + 真模型目录/参数/附件路径/动态版本）已完成并推送 coco/main（4e6e56930df），全门禁与单测绿灯。
下一步：继续推进阶段 2（多模型协同页与定时任务页 100% 直连宿主真后端，砍掉全部静态假文案）及阶段 3（自定义中心真可用），完成后统一重打包验收。
```
