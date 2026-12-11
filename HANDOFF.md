# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-11` | 基线：`v1.4` | 状态：`#91`

## 1. 当前状态快照

- **版本与提交**：`v1.2.16` 已发布（仓库整理 `0b49b1ef979`，功能提交 **`8bfdd960af9`**，均已推 `coco/main`）；本机 `C:\Users\amd\AppData\Local\Programs\coco\Coco.exe` 已静默装机 `1.2.16`（安装包 `161,091,393 B`，未碰 Orca）；`PAImouxing/Coco-Releases` `v1.2.16`（`Latest`）3 资产 SHA256 一致；`app.asar` 零泄漏；旧动态壁纸仍在 `git stash`。
- **最新能力（`v1.2.15`–`v1.2.16` / `#90`–`#91`）**：
  - **仓库与门面**：清理上游失效工作流与 ~25 MB 过时文档，新增 `Coco Verify` 合规/断链 CI（绿勾），重写中英 README 与 `.github/` 政策，关闭模板仓库并移除主仓过时 `v1.0.0` Release。
  - **额度与全站体检清零**：统一可点击 `5h 剩 XX% · 周 剩 XX% ⌄` 胶囊与共享全量分池详情（解除 4 池截断、`5h/周/月` 轻汉化、`resetsAt` 倒计时与进度条）；打通离线 Claude/Codex 统计并去无历史噪音；补齐 8 处暗色穿帮与统一侧栏代理状态；解除项目(10)/外部历史(8)静默截断并清理工程黑话。
  - **验真**：`oxfmt`/`oxlint`/设计系统 0 错 0 警、5 TS 工程 0 错、Vitest 10 套 58/58 全绿、亮/暗多页只读实拍核验。
- **后续方向**：按用户 `v1.2.16` 体验反馈继续迭代；推 `coco/main` 用 `git -c remote.coco.proxy= push coco main`。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令（最高红线）**：**严禁使用 Coco 客户端向任何真实 AI 代理发送对话测试**（仅限 Vitest 单测/Mock、静态门禁与不发消息的只读 UI 实拍）。
- **2026 三厂防封 ToS**：禁提取/转发消费订阅 OAuth Token/Cookie；订阅仅本机原样拉起未修改官方 CLI/原生会话；定时任务必走官方 API Key；网页端仅内置浏览器人工访问。
- **隔离与流程**：严禁触碰正式版 Orca；开发态必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`；新需求首轮禁改 + 重述目标与深入四问；改界面先原型再封装；禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **质检与合规**：`.\node_modules\.bin\oxlint.cmd -c config/oxlint-design-system.json <files>`；`node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs`；`.\node_modules\.bin\vitest.cmd run --maxWorkers=1 -c config/vitest.config.ts src/renderer/src/components/coco-codex-shell/ src/shared/automations/coco-automation-guard.test.ts`；`node config/scripts/compliance/coco-compliance-check.mjs --online`
- **记忆自检**：`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：导入 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；仅停 `*\Programs\coco\Coco.exe` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #91）」，严格遵守防封 ToS 红线、严禁用 Coco 客户端向任何真实代理发对话测试、干净 Windows 发行版视角及全局双栏卡口（【挑刺与盲区】+【配套补齐】）。
当前进度：Coco v1.2.16 已发布（仓库整理 0b49b1ef979，功能提交 8bfdd960af9，均已推 coco/main，PAImouxing/Coco-Releases Latest 3 资产 SHA256 一致，本机已静默装机 1.2.16），含仓库瘦身与 Coco Verify CI、统一可点击 5h/周额度与全量分池倒计时浮层、离线统计打通与去噪、8 处暗色穿帮清零、代理状态统一及截断/黑话修复。待按用户 v1.2.16 体验反馈继续迭代。
```
