# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-07` | 基线：`v1.3` | 状态：`#71`

## 1. 当前状态快照

- **版本与分支**：已合并至 **`main`**（`b4df4c31c3b`，已推送 `coco/main`），并向 `PAImouxing/Coco-Releases` 正式发布 **`Coco v1.2.2`**（Latest，含 `coco-windows-setup.exe`/`.blockmap`/`latest.yml`），本机客户端已静默更新至最新 `1.2.2.0`（含中文输入法 IME 回车保护）；旧 `#64–#65` 动态壁纸存于 `git stash`。
- **长期工作流铁律**：后续改 UI/功能，**先改 [coco-t3-prototype.html](file:///D:/软件/豆包/下载/Coco/coco-t3-prototype.html) 预览确认，拍板后再封装客户端**。
- **v1.2.2 已完整落地（`src/renderer/src/components/coco-codex-shell/`）**：
  1. **三层极简浅色壳**：`52px` 左轨（即时黑底圆角 Tooltip）+ `224px` 动态二级侧栏（设置页自动单层化）+ `#ffffff` 纯白大圆角画布；隐藏旧版灵动岛与右侧重复额度看板，锁定纯净浅色中性变量，保留账户菜单切回经典壳；
  2. **真可用抽屉与执行链**：`终端` 自动建真 PTY、`预览` 自动建内置浏览器、`Diff` 切源码变更（协同页同步可开）；输入框发送直接驱动真 PTY 官方 CLI 或内置浏览器，纯白弹窗替换全部失效 `window.prompt()`；
  3. **真实额度与历史**：接入 `rateLimits`（含 `Antigravity buckets`）与 `aiVault.listSessions()` 真实 Token/历史会话及固定代理图标；
  4. **三大独立子页真能力**：多模型协同支持总指挥/军师/执行下拉改配与方案终端直达；自定义中心直连真实插件（带一键启停）与托管技能；定时任务支持模板预填弹窗与 2026 防封 API Key 提醒。
- **下一步**：待用户实机使用 `v1.2.2` 提出新需求或微调（如设置页左侧边栏浅色化等），严格遵循「先改网页原型预览确认，拍板后再封装客户端」。

## 2. 本项目避坑与防封合规红线

<!-- PROFILE_HANDOFF_START -->

- **三厂 ToS 防封铁律（2026 最新）**：严禁提取/转发任何消费订阅 OAuth Token 或 Cookie 做反代/套壳；订阅模式仅限本地原样拉起未修改官方 CLI（`claude`/`codex`/`agy -p` 或官方 `stdio`/ACP/真 PTY）；定时任务与无人值守自动化必须走官方 API Key；禁止后台高频静默轮询私有额度接口；网页端仅限内置浏览器人工访问。
- **流程与规范**：新需求必「首轮禁改 + 白话复述 + 三问前置」；严守 `DESIGN.md`、`config/oxlint-design-system.json` 与 `STYLEGUIDE.md`；禁触碰正式版 Orca；开发态带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`；禁 `--no-verify`；UI 交付必无头/CDP 实拍读图。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **质检**：`.\node_modules\.bin\oxlint.cmd -c config/oxlint-design-system.json <files>`；`node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs --project=config/tsconfig.tc.web.json`
- **自检**：`node .project-memory/compact-memory.mjs --check`
- **打包装机**：加载 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；仅停 `*\Programs\coco\Coco.exe` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #71）」，严格遵守防封 ToS 红线、三问前置与长期工作流（改 UI/功能先改网页原型预览确认，拍板后再封装进客户端）。
当前进度：Coco v1.2.2 已合并至 main（b4df4c31c3b）、推送远端 coco/main、发布至 PAImouxing/Coco-Releases（v1.2.2 Latest），且本机已静默更新验收。
下一步：待用户实机体验反馈后规划下一阶段优化或新功能。
```
