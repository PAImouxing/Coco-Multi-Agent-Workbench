# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-09` | 基线：`v1.4` | 状态：`#81`

## 1. 当前状态快照

- **版本与发版**：`main` 最新业务提交 **`446c76d9e2a`**（已推 `coco/main`）；`PAImouxing/Coco-Releases` 已发 **`v1.2.9`（Latest）**（`exe` `153.46 MB` / `.blockmap` `0.16 MB` / `latest.yml` `377 B`）；本机 `Coco.exe` 已升至 `1.2.9`；旧动态壁纸仍在 `git stash`。
- **最新成果（`v1.2.9` + `v1.2.8` + `v1.2.7` + `v1.2.6`）**：
  1. **方案 2 精密单色与侧栏一键清空（`446c76d9e2a`）**：升级 `#f1f1f4` 侧栏托举 `14px` 纯白画布、微浮激活卡、全站色对 ≥ `5.02:1`、窄窗顶栏 0 折行与 `:focus-visible`/`prefers-reduced-*`；多选直出 `删除` + `已选 N ×` 与 `Delete`/`Backspace` 快捷键；展开本机支持一键 `清空` 全部外部历史（隐藏上限 `5000`）；原型与 `DESIGN.md` 已同步。
  2. **按需外部历史与双 ID 安全移出（`126c273a64a`）**：`showExternalVaultHistory` 默认 `false`，删除默认 `coco-only`，仅显式勾选删非 IDE CLI 盘，Antigravity IDE 受保护，双 ID 联动去重隐藏。
  3. **瘦身重构与多选批删（`1164c3b822e` / `e4d4588d703`）**：安装包 `153.46 MB`、冷启 `5.85s`、Trace `87 → 3`；本机只读预览、`Shift`/`Ctrl` 多选批删；锁定纯净 v2 壳（36px 顶栏、180–460px 拉宽、悬停滚动条、5 项设置）。
- **验收**：`oxfmt`/`oxlint`（0 错 0 警）/5 TS 工程（46,905 文件）/Vitest 6 文件 36/36/开发态与 `1.2.9` 只读实拍（0 错、0 次发对话）/`v1.2.9` 四项反查全绿。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令（最高红线）**：**严禁使用 Coco 客户端向任何真实 AI 代理发送对话测试**（仅限 Vitest 单测/Mock、静态门禁与不发消息的只读 UI 实拍）。
- **2026 三厂防封 ToS**：禁提取/转发消费订阅 OAuth Token/Cookie；订阅仅本机原样拉起未修改官方 CLI/原生会话；定时任务必走官方 API Key；网页端仅内置浏览器人工访问。
- **隔离与流程**：严禁触碰正式版 Orca；开发态必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`；新需求首轮禁改 + 重述目标与深入四问；改界面先原型再封装；禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **质检**：`.\node_modules\.bin\oxlint.cmd -c config/oxlint-design-system.json <files>`；`node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs --project=config/tsconfig.tc.web.json`
- **记忆自检**：`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：导入 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；仅停 `*\Programs\coco\Coco.exe` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #81）」，严格遵守防封 ToS 红线、严禁用 Coco 客户端向任何真实代理发对话测试、重述目标问题与深入四问及长期工作流（改界面先改原型确认，拍板后再封装客户端）。
当前进度：Coco v1.2.9（方案 2 精密单色升级、对比度 ≥ 5.02:1、窄窗顶栏 0 折行、:focus-visible 无障碍、侧栏多选「删除」+ Delete/Backspace 快捷键 + 一键「清空」全部本机历史与 5000 上限）已发至 PAImouxing/Coco-Releases（Latest，153.46 MB，四项反查全绿），本机已升 1.2.9，代码已推 coco/main（446c76d9e2a）。
下一步：按需推进 Tier 3 物理极限架构规划或其他新需求。
```
