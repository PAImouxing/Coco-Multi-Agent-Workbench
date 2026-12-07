# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-06` | 基线：`v1.3` | 状态：`#63`

## 1. 当前状态快照

- **阶段 / 版本**：线上最新正式版 **`v1.1.19`**（`PAImouxing/Coco-Releases`，latest）；本地 `main` 与远端 `PAImouxing/Coco-Multi-Agent-Workbench` 同步，本机生产版已静默覆装至 `1.1.19`。
- **已落地（#61–#63）**：`#61` 发布 `v1.1.17`（液态玻璃与灵动岛初版）；`#62` 发布 `v1.1.18`（Apple HIG × 光学 Liquid Glass 重构全站与子页面、欢迎页改为底部 `44px` Clear Dock、落盘全局 Skill `apple-liquid-glass-hig`）；`#63` 落盘并发布 **`v1.1.19`**——清零右侧栏左竖线并统一顶栏与右侧栏顶部毛玻璃消除右上角断层、灵动岛改为嵌入顶栏 Flex 流 + Portal 面板（全站永不遮挡工作区标签页）、彻底修复浅色聊天输入框黑砖 Bug 并为聊天画布加护眼半透磨砂。
- **待处理**：待下一阶段新需求；历史临时目录 `D:\软件\豆包\下载\` 待确认完结后按需清理。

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
请先阅读当前项目根目录的 HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #63）」，严格遵守项目红线、避坑与偏好。
当前进度：已完成 #63（Coco v1.1.19 全量收口发版：清零右侧栏静态左竖线、统一顶栏与右侧栏顶部毛玻璃材质消除右上角断层、将灵动岛改为嵌入顶栏 Flex 流 + Portal 展开面板彻底避免遮挡工作区多标签页、移除遗留深色硬编码修复浅色主题聊天输入框“黑砖”并为聊天画布增加护眼磨砂融合；PAImouxing/Coco-Releases 已发布 v1.1.19 并核验 3 项资产字节数一致，本机已静默覆装至 1.1.19 且正式版 Orca 完好无损，main 已同步远端）。
下一步：按我的新需求继续推进（或按需清理临时目录 D:\软件\豆包\下载\）；请先白话复述并完成前置三问自查，等我拍板后再动手。
```
