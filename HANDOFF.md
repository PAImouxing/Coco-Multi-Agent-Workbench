# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-05` | 基线：`v1.3` | 状态：`#51`

## 1. 当前状态快照

- **阶段 / 版本**：线上最新正式版 `v1.1.11`（`PAImouxing/Coco-Releases`）；本机已完成 `v1.1.12` 升版（`e4969b42385`）、生产打包（`dist\coco-windows-setup.exe` `288.74 MB`）与本机静默安装实测（`1.1.12.0`），源码与 GitHub Release 尚未推送。
- **已落地（#49–#51）**：`#49` 能力中心合规扩容至 150 项（技能 67 / 连接器 38 / 专家 45，CDP 实拍核验）；`#50` P0-2 `~/.coco/` 凭据隔离与只读平滑迁移；`#51` 升版 `v1.1.12`、`pnpm run build:win`（全量 5 项目 typecheck 0 错、NSIS 共存脚本实机编译通过、7 项封装校验 OK）并静默安装至 `1.1.12.0`。
- **待处理**：确认本机体验无误后，按需推送源码至 `main` 并发布 `v1.1.12` 至 `PAImouxing/Coco-Releases`；临时目录 `D:\软件\豆包\下载\` 待确认完结后清理。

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
请先阅读当前项目根目录的 HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #51）」，严格遵守项目红线、避坑与偏好。
当前进度：已完成 v1.1.12 升版（含 #47 安全修复、#48 P0-3 NSIS 共存保护、#49 能力中心 150 项合规扩容、#50 P0-2 凭据隔离迁移）、生产打包（dist\coco-windows-setup.exe 288.74 MB，全量 5 项目 typecheck 0 错，7 项校验 OK）与本机静默安装实测（1.1.12.0），尚未推送远端与 GitHub Release。
下一步：确认本机体验无误后推送 main 与发布 v1.1.12 Release（PAImouxing/Coco-Releases），或推进下一轮需求；请先白话复述并完成前置三问自查，等我拍板后再动手。
```
