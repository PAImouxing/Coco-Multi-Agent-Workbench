# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-06` | 基线：`v1.3` | 状态：`#55`

## 1. 当前状态快照

- **阶段 / 版本**：线上最新正式版 `v1.1.11`（`PAImouxing/Coco-Releases`）；本地 `main` 处于 `v1.1.12` 并已完成含 `#54` 的生产重打包（`288.62 MB`）与本机静默覆装，待实机体验确认后按需推送 `main` 并发布 `v1.1.12` Release。
- **已落地（#53–#55）**：`#53` 含 `#52` 首轮 `v1.1.12` 重打包覆装；`#54` 原视频高清直显（`glassBlur` 降为 `2px` + 老配置平滑迁移 + 去局部死糊）、Canvas 2D 点击/滑动水波纹、悬浮球高清直显与水波纹开关、技能页引导与「口令」复制；`#55` 重打含 `#54` 的 `v1.1.12` 生产包（`288.62 MB`，全量 5 项目 typecheck 0 错 + 7 项 `afterPack` OK）并静默覆装本机（`INSTALLER_EXIT=0`，`ORCA_INTACT=True`）。
- **待处理**：待用户本机打开实测新版高清直显背景、鼠标点击/滑动水波纹与技能页「口令」复制无误后，确认是否提交 `HANDOFF.md`、推送 `main` 并发布 `v1.1.12` 至 `PAImouxing/Coco-Releases`；临时目录 `D:\软件\豆包\下载\` 待确认完结后清理。

## 2. 本项目避坑与专属红线（不重复全局规则）

<!-- PROFILE_HANDOFF_START -->

- **开发态隔离与零盲交**：操作限 `D:\软件\coco`，严禁触碰正式版 Orca（`*\Programs\orca`、`%APPDATA%\Orca` 及进程）；开发态必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"`；禁止 `--no-verify`；UI 交付前必无弹窗 CDP 实拍并用 `read_file` 亲眼核验。
- **审美与合规红线**：绝不加桌宠、绝不乱配跨角色片头、绝不擅改原版左右栏布局；前端严守 `oxlint-design-system.json` 与 `STYLEGUIDE.md`；仅用官方 API/SDK/CLI/本地 RPC/离线日志，严禁逆向或伪造 `User-Agent`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与按需指针

- **隔离启动**：`set "ORCA_DEV_USER_DATA_PATH=D:\软件\coco\.coco-dev-profile" && "D:\软件\coco\node_modules\electron\dist\electron.exe" "D:\软件\coco" --user-data-dir="D:\软件\coco\.coco-dev-profile"`
- **增量质检 / 单测**：`corepack pnpm check:changed`；`.\node_modules\.bin\vitest.cmd run <target> --maxWorkers=1`
- **防膨胀自检**：`node .project-memory/compact-memory.mjs --check`
- **生产打包与静默装**：加载 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；仅结束 `*\Programs\coco\Coco.exe` 后 `dist\coco-windows-setup.exe /S`。
- **按需查阅**：`.project-memory/BASELINE.md`（温层）| `.project-memory/STATE_LOG.md`（近 3 条）| `.project-memory/archive/`（冷层）

## 4. 下次新对话一键交接指令（每完成一个实质阶段同步刷新并在文末输出）

```text
请先阅读当前项目根目录的 HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #55）」，严格遵守项目红线、避坑与偏好。
当前进度：已完成 #55（基于 #54 重打 v1.1.12 Windows 生产安装包 288.62 MB，全量 5 项目 typecheck 0 错 + 7 项 afterPack OK，仅停止生产版 Coco 进程后静默覆装 INSTALLER_EXIT=0，已核验 Coco.exe 1.1.12.0 与正式版 Orca 完好无损）。
下一步：待我本机实测高清直显背景、鼠标点击/滑动水波纹与技能页「口令」复制效果后，确认是否推送 main 并发布 v1.1.12 Release（以及清理临时目录 D:\软件\豆包\下载\）；请先白话复述并完成前置三问自查，等我拍板后再动手。
```
