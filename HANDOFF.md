# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-05` | 基线：`v1.3` | 状态：`#47`

## 1. 当前状态快照

- **阶段 / 版本**：线上已发布 `v1.1.11`（`PAImouxing/Coco-Releases`）；本机工作区已完成新版通用规则无损迁移 + 6 项 P0/P1 安全与边界漏洞修复（`#47`，尚未 `git commit` / 未打包）。
- **已落地（#46–#47）**：`v1.1.11` 代理鉴权探测、7 套视频抽帧独立色板与左右栏对称毛玻璃、单入口「专家 · 技能 · 连接器」已上线；`#47` 补齐新版规则迁移与 `dev-app-update.yml`、Skill 安装回滚/超时限流、`settings:set` 防御、健康中心走应用内代理、群记忆原子写与 worktree 兼容、`coco-dev` 隔离。
- **待处理**：提交 `#47` 修复（按需决定是否升版 `v1.1.12`）；专项评估 P0-2（`~/.orca/` 凭据目录平滑迁移）与 P0-3（NSIS 卸载与正式版 Orca 共存保护）；临时目录 `D:\软件\豆包\下载\` 待确认完结后清理。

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
请先阅读当前项目根目录的 HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #47）」，严格遵守项目红线、避坑与偏好。
当前进度：已完成新版通用规则无损迁移 + 6 项 P0/P1 安全与边界漏洞修复（#47，工作区未提交/未打包），验证：oxfmt/oxlint 0 错 0 警、4 份精准单测 17/17 PASS、typecheck:node 18,885 文件 0 错。
下一步：提交 #47 改动（按需评估 P0-2 凭据隔离迁移与 P0-3 NSIS 共存保护，或直接发版 v1.1.12）；请先白话复述并完成前置三问自查，等我拍板后再动手。
```
