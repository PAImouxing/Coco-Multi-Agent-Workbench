# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-05` | 基线：`v1.3` | 状态：`#48`

## 1. 当前状态快照

- **阶段 / 版本**：线上已发布 `v1.1.11`（`PAImouxing/Coco-Releases`）；本地 `main` 已提交 `#47`（`0ad7499e4d2`）与 `#48`（P0-3 NSIS 卸载与正式版 Orca 共存保护），尚未打包发版 `v1.1.12`。
- **已落地（#47–#48）**：`#47` 新版规则迁移 + 6 项 P0/P1 安全与边界修复已提交；`#48` 清理 `.coco-dev-profile-probe/`，完成 P0-3（NSIS 移除全局 `taskkill /IM "orca-terminal-daemon.exe"` 改为按 `$INSTDIR` / `$LOCALAPPDATA\Coco\daemon-host*` 精准清理、新增 `ORCA_SHARED_HOOKS_KEEP_STATE` 与 `orca-install-identity.ts` 正式版 `Orca.exe` 共存识别保护 `~/.orca/agent-hooks`，单测 14/14 PASS + 4 套 typecheck 0 错）。
- **待处理**：按需推进 **P0-2 方案 1**（将 11 处凭据存储平滑隔离至 `~/.coco/`，首次从 `~/.orca/` 只读复制、绝不删改原目录），完成后或直接打包发布 `v1.1.12`；临时目录 `D:\软件\豆包\下载\` 待确认完结后清理。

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
请先阅读当前项目根目录的 HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #48）」，严格遵守项目红线、避坑与偏好。
当前进度：已提交 #47（0ad7499e4d2）并完成 #48（P0-3 NSIS 卸载与正式版 Orca 共存保护，vitest 14/14 PASS、format/oxlint 0 错 0 警、4 套 typecheck 0 错），尚未打包发版 v1.1.12。
下一步：推进 P0-2 方案 1（将 11 处凭据存储平滑隔离至 ~/.coco/，首次从 ~/.orca/ 只读复制且不删改原目录），或直接升版打包发布 v1.1.12；请先白话复述并完成前置三问自查，等我拍板后再动手。
```
