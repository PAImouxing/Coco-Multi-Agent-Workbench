# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-11` | 基线：`v1.4` | 状态：`#89`

## 1. 当前状态快照

- **版本与提交**：`v1.2.14` 已发布（`main` 提交 **`a52e1f8ef7c`**，已推 `coco/main`）；本机 `C:\Users\amd\AppData\Local\Programs\coco\Coco.exe` 已静默装机为 `1.2.14`（`161,085,747 B`）并已清空 `%APPDATA%\Coco`（全新首次启动态，未碰 Orca）；`PAImouxing/Coco-Releases` `v1.2.14`（`Latest`）3 资产 SHA256 逐字节一致；本机已装 PowerShell `7.7.1`；旧动态壁纸仍在 `git stash`。
- **最新已发版能力（`v1.2.13`–`v1.2.14` / `#88`–`#89`）**：
  - **发行版视角规则**：`AGENTS.md` 已固化「所有排查、设计与默认值必站任意干净 Windows 电脑视角」。
  - **首次引导与音效加固**：第 3 步仅留 Coco 浅/深内置双卡 + 颜色模式；第 4 步与新建终端接 `hasRunnableWslShell` 门禁 + PowerShell 5.1 提示；第 5 步及全局通知接 WebAudio `GainNode` 峰值归一化解决极低音量音效。
  - **工作台与设置补齐**：自定义二级侧栏拆分「技能（双源扫描）/ 插件与主题」并归口 Bots 至多 Bot 协同；设置通用页补齐外观主题/Windows Shell/右键行为；无仓库态发消息保留草稿并引导 `add-repo`；账户菜单去重。
  - **验收与提醒**：`oxlint-design-system` 0 错、5 TS 工程 0 错、Vitest 12 套 58/58 全绿；`.git/config` 的 `remote.coco.proxy` 仍为旧端口 `10809`（推送以环境 `HTTPS_PROXY` 覆盖）；工作区原有 `config/scripts/compliance/` 未跟踪。
- **后续方向**：用户以全新 `v1.2.14` 首次启动态走完 5 步引导与主界面体验并反馈微调点；按需补做隔离态亮/暗只读截屏实拍。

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
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #89）」，严格遵守防封 ToS 红线、严禁用 Coco 客户端向任何真实代理发对话测试、干净 Windows 发行版视角及全局双栏卡口（【挑刺与盲区】+【配套补齐】）。
当前进度：Coco v1.2.14 已发布（提交 a52e1f8ef7c，已推 coco/main，PAImouxing/Coco-Releases Latest 3 资产 SHA256 一致，本机已装机 1.2.14 并清空 %APPDATA%\Coco），含首次引导浅/深双卡、WSL 发行版门禁、通知音效 WebAudio 响度归一化、设置页补外观与终端 Shell、无仓库态保留草稿引导导入及账户菜单去重。待按用户全新体验反馈继续迭代。
```
