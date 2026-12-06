# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 更新：2026-12-05 | 基线：`v1.3` | 最新状态：`#46` | 历史全量归档：[HANDOFF_HISTORY.md](file:///D:/软件/coco/.project-memory/archive/HANDOFF_HISTORY.md)

## 1. 当前状态快照

- **版本与仓库**：`v1.1.11` 已本地提交（`71a365dbc79`，尚未推送至远端/Releases）并完成打包（`dist\coco-windows-setup.exe` `289.69 MB`）；本机已静默覆盖安装至 `C:\Users\amd\AppData\Local\Programs\coco\Coco.exe`（`1.1.11.0`，未触碰 Orca）；源码仓库 `PAImouxing/Coco-Multi-Agent-Workbench`（`main`）。
- **核心已落地（#44–#46）**：7 套纯动态视频预设按实拍抽帧重做独立色板（星花觉醒/银发琉璃切清透浅色琉璃，其余 5 套深色拉开明显色相）+ 左右侧栏 `.bg-worktree-sidebar`/`.bg-sidebar` 单层对称毛玻璃；左侧能力入口重构为单入口「专家 · 技能 · 连接器」三标签能力中心（含 9 个专家模板与专题卡）；客户端网络实现 `net.request` 账密探测、严格 opt-in 子进程注入防绕过、账密失焦脱敏与零设计系统告警。
- **待确认收尾**：临时目录 `D:\软件\豆包\下载\` 保留至用户确认项目完结后再清理。

## 2. Coco 专属红线（通用三问/零盲交/防爆规则见全局 `global-rules.md`）

- **绝对隔离**：操作限 `D:\软件\coco`，严禁触碰正式版 Orca（`*\Programs\orca`、`%APPDATA%\Orca` 及进程）；开发态必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"`。
- **工程与协作**：严禁 `--no-verify`；未经用户拍板不派 Codex；单测精准跑且 `--maxWorkers=1`；前端严守 `oxlint-design-system.json` 与 `STYLEGUIDE.md`（零裸色、零 restyle shadcn 原语）。
- **视觉红线**：绝不加桌宠、绝不乱配跨角色片头、绝不擅改原版左右栏布局；交付前必抽帧去重 + 后台无弹窗 CDP 实拍并用 `read_file` 亲眼核验。
- **合规红线**：仅用官方 API/SDK/CLI/本地 RPC/离线日志，严禁逆向或伪造 `User-Agent`。

## 3. 常用命令速查（Node `v24.22.3` + `C:\Program Files\Git\cmd`）

- **隔离启动**：`set "ORCA_DEV_USER_DATA_PATH=D:\软件\coco\.coco-dev-profile" && "D:\软件\coco\node_modules\electron\dist\electron.exe" "D:\软件\coco" --user-data-dir="D:\软件\coco\.coco-dev-profile"`
- **增量质检**：`corepack pnpm check:changed`；单测：`.\node_modules\.bin\vitest.cmd run <target> --maxWorkers=1`
- **记忆归档与体检**：`node .project-memory/compact-memory.mjs`（收工/发版后运行，自动归档超限日志并检查字节预算）
- **生产打包与静默装**：加载 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；静默安装前仅结束 `*\Programs\coco\Coco.exe`，再 `dist\coco-windows-setup.exe /S`。

## 4. 按需查阅指针（绝不开局全读）

- 架构大纲与发版规范：[BASELINE.md](file:///D:/软件/coco/.project-memory/BASELINE.md)（温层，大改/发版时读）
- 最近 3 条变更：[STATE_LOG.md](file:///D:/软件/coco/.project-memory/STATE_LOG.md)（全量 `#1–#42` 见 `.project-memory/archive/`）
- 个人偏好与审美：`C:\Users\amd\.gemini\memory\{preferences.md,design-aesthetics.md,lessons-learned.md}`
