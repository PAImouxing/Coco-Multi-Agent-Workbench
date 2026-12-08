# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-08` | 基线：`v1.4` | 状态：`#78`

## 1. 当前状态快照

- **版本与发版**：`main` 最新业务提交 **`e4d4588d703`**（已推 `coco/main`）；公开仓 `PAImouxing/Coco-Releases` 已发布 **`v1.2.6`（Latest）**（`exe` `153.46 MB` / `.blockmap` `0.16 MB` / `latest.yml` `377 B`）；本机 `C:\Users\amd\AppData\Local\Programs\coco\Coco.exe` 已升至 `1.2.6.0`；旧动态壁纸仍在 `git stash`。
- **最新成果（`v1.2.6` + `v1.2.5`）**：
  1. **Tier 1+2 瘦身（`e4d4588d703`）**：断链 154 MB 死壁纸，移除 `@transcribe-cpp`/`onboarding`/53 国 Chromium 与 8 国前端语言包，懒加载非首屏视图与抽屉；`Orca chat reader`（6s+3s）与 `session-scanner`（8s）空闲回收，停用无效 CLI 探测并清零 76 次 SQLite Span。实测：安装包 **`331.26 → 153.46 MB`**（-53.7%）、解包 **`759.52 → 484.57 MB`**、冷启 **`11.16s → 5.85s`**、渲染 `DCL` **`2.85s → 1.27s`**、12s CPU **`3.21% → 0.30%`**、稳态净省 ~635 MB、Trace **`87 → 3`**。
  2. **侧栏多选批删（`e4d4588d703`）**：`coco-sidebar-selection.ts` + `use-coco-sidebar-selection.ts` 支持「最近」双源与「已归档」`Shift`/`Ctrl` 多选、右键批删/归档与部分失败明细；修复删除弹窗透明样式缺陷；原型 [coco-t3-prototype.html](file:///D:/软件/豆包/下载/Coco/coco-t3-prototype.html) 已同步。
  3. **壳层基线（`7f022739b2e` / `37a299055db`）**：永久锁定纯净 v2 壳（36px 顶栏、贴边单圆角画布、侧栏 180–460px 拉宽、全站悬停滚动条、5 项设置）。
- **验收**：`oxfmt`/`oxlint`（172 规则+设计系统）/5 TS 工程/Vitest/真机只读实拍与 18s 基准（0 错、0 次向真代理发对话）/`v1.2.6` 四项反查全绿。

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
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #78）」，严格遵守防封 ToS 红线、严禁用 Coco 客户端向任何真实代理发对话测试、重述目标问题与深入四问及长期工作流（界面改版先改原型预览确认，拍板后再封装客户端）。
当前进度：Coco v1.2.6（Tier 1+2 瘦身：安装包 331→153 MB / 冷启 11.16s→5.85s / 稳态净省 ~635 MB / Trace 87→3；及侧栏 Shift/Ctrl 多选右键批删）已发布至 PAImouxing/Coco-Releases（Latest，四项反查全绿），本机已升至 1.2.6.0，代码已推 coco/main（e4d4588d703）。
下一步：按需推进历史会话同名「Home」可读性优化、Tier 3 物理极限架构规划或其他新需求。
```
