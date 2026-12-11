# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-11` | 基线：`v1.4` | 状态：`#90`

## 1. 当前状态快照

- **版本与提交**：`v1.2.15` 已发布（`main` 提交 **`c4627d25d05`**，已推 `coco/main`）；本机 `C:\Users\amd\AppData\Local\Programs\coco\Coco.exe` 已静默装机 `1.2.15`（安装包 `161,088,517 B`）并清空 `%APPDATA%\Coco`（全新首启态，未碰 Orca）；`PAImouxing/Coco-Releases` `v1.2.15`（`Latest`）3 资产 SHA256 一致；`app.asar` 零泄漏；旧动态壁纸仍在 `git stash`。
- **最新能力（`v1.2.14`–`v1.2.15` / `#89`–`#90`）**：
  - **引导与视觉**：换 Coco 图标与 `PowerShell — claude` 示意，修旧设置死路径与「提示音」；`defaultTuiAgent`/`agentDefaultSurface` 打通 Coco v2，代理设置补打开方式与「默认代理 / 自动」汉化；修账户 Tooltip 遮挡与「跟随系统」折行，补暗色语义色/滚动条与 `Git Bash`。
  - **体检、路径与合规**：账户菜单与关于页双入口接入 `HealthCenterPage`；新装默认工作区 `%USERPROFILE%\coco\workspaces`（老配置兼容），`~` 显示 `主目录 (~)`；修 stale closure、无仓库提示、网页代理直开、定时任务删前确认与角色 `Esc`；补 `CHANGELOG` `v1.2.7`–`v1.2.15` 并纳入 `config/scripts/compliance/`。
  - **验真**：`oxfmt`/`oxlint`/设计系统 0 错 0 警、5 TS 工程 0 错、Vitest 10 套 55/55 全绿、亮/暗及打包版首启引导 5 步实拍读图 0 报错。
- **后续方向**：按用户全新 `v1.2.15` 体验反馈迭代；推 `coco/main` 时用 `git -c remote.coco.proxy= push coco main` 避开旧端口 `10809`。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令（最高红线）**：**严禁使用 Coco 客户端向任何真实 AI 代理发送对话测试**（仅限 Vitest 单测/Mock、静态门禁与不发消息的只读 UI 实拍）。
- **2026 三厂防封 ToS**：禁提取/转发消费订阅 OAuth Token/Cookie；订阅仅本机原样拉起未修改官方 CLI/原生会话；定时任务必走官方 API Key；网页端仅内置浏览器人工访问。
- **隔离与流程**：严禁触碰正式版 Orca；开发态必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`；新需求首轮禁改 + 重述目标与深入四问；改界面先原型再封装；禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **质检与合规**：`.\node_modules\.bin\oxlint.cmd -c config/oxlint-design-system.json <files>`；`node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs`；`npx vitest run --maxWorkers=1 -c config/vitest.config.ts src/renderer/src/components/coco-codex-shell/ src/shared/automations/coco-automation-guard.test.ts`；`node config/scripts/compliance/coco-compliance-check.mjs --strict --online`
- **记忆自检**：`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：导入 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；仅停 `*\Programs\coco\Coco.exe` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #90）」，严格遵守防封 ToS 红线、严禁用 Coco 客户端向任何真实代理发对话测试、干净 Windows 发行版视角及全局双栏卡口（【挑刺与盲区】+【配套补齐】）。
当前进度：Coco v1.2.15 已发布（提交 c4627d25d05，已推 coco/main，PAImouxing/Coco-Releases Latest 3 资产 SHA256 一致，本机已装机 1.2.15 并清空 %APPDATA%\Coco），含首次引导同步与 Windows 化、亮/暗视觉与汉化清零、环境体检双入口、默认工作区去 orca、执行链加固及 CHANGELOG 断层补齐。待按用户全新体验反馈继续迭代。
```
