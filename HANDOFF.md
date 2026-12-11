# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-11` | 基线：`v1.4` | 状态：`#88`

## 1. 当前状态快照

- **版本与提交**：`v1.2.13` 已发布（`main` 发版提交 **`65aeef7ae4e`**，已推 `coco/main`）；本机 `C:\Users\amd\AppData\Local\Programs\coco\Coco.exe` 已静默装机并核验为 `1.2.13`（`161,084,688 B`），且已按授权彻底清空 `%APPDATA%\Coco` 进入全新首次启动态（未触碰 Orca）；线上 `PAImouxing/Coco-Releases` `v1.2.13`（`Latest`）3 资产 SHA256 与本地逐字节一致；旧动态壁纸仍在 `git stash`。
- **最新已发版升级（`v1.2.13` / `#88`）**：
  - **自定义中心拆分（方案 A）**：二级侧栏新增 `CocoSidebarCustomizeSection` 明确拆分「技能（Skills）」与「插件与主题」（顶栏与 `Ctrl+K` 同步直达）；「工作伙伴（Bots）」统一归口至「多 Bot 协同」（移除重复入口与上游 `NewBotDialog`）；插件页去 `MCP / CLI` 虚标。
  - **本机技能双源聚合**：`CocoCustomizeView` 与主输入框 `/` 补全（`CocoSlashSkillMenu`）同步聚合 `skills.discover()` + `skills.listManagedInstalls()` 并新增「全部 / 本机发现 / 托管安装」轻筛选胶囊。
  - **验收与提醒**：`oxlint-design-system` 0 错 0 警、`max-lines` 过、5 TS 工程 0 错、Vitest 9 套 51/51 全绿；`.git/config` 的 `remote.coco.proxy` 仍为旧端口 `10809`（推送需以环境 `HTTPS_PROXY` 覆盖）；工作区原有 `config/scripts/compliance/` 未跟踪。
- **后续方向**：用户将以全新首次启动态体验 `v1.2.13` 并反馈排查问题；按需补做客户端隔离态亮/暗只读截屏实拍，或开启下一轮原型先行迭代。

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
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #88）」，严格遵守防封 ToS 红线、严禁用 Coco 客户端向任何真实代理发对话测试及全局双栏卡口（【挑刺与盲区】+【配套补齐】）。
当前进度：Coco v1.2.13 已完成方案 A 封装（65aeef7ae4e，自定义二级侧栏拆分「技能 / 插件与主题」、Bots 归口多 Bot 协同、本机技能 discover+managed 双源聚合与 / 补全修复）、推送 coco/main、重打 Windows 安装包、本机静默装机并清空 %APPDATA%\Coco，且已发布 PAImouxing/Coco-Releases v1.2.13 Latest（3 资产 SHA256 逐字节一致）。待按用户全新首次启动体验反馈继续排查优化。
```
