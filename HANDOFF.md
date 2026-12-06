# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-05` | 基线：`v1.3` | 状态：`#50`

## 1. 当前状态快照

- **阶段 / 版本**：线上已发布 `v1.1.11`（`PAImouxing/Coco-Releases`）；本地 `main` 已连续提交 `#47`（`0ad7499e4d2`）、`#48`（`37d4636a7c8` P0-3 NSIS 共存保护）、`#49`（`b77964056dc` 能力中心 150 项合规扩容）与 `#50`（P0-2 `~/.coco/` 凭据隔离与只读平滑迁移），已全部就绪待打包发版 `v1.1.12`。
- **已落地（#48–#50）**：`#48` P0-3 保护正式版 Orca 共享 hooks 与精准按路径清理进程；`#49` 能力中心扩至 150 项（技能 67 / 连接器 38 / 专家 45，CDP 三栏实拍核验）；`#50` P0-2 新增 `getCocoCredentialDir()` 将 10 处核心凭据存储平滑隔离至 `~/.coco/`（首次从 `~/.orca/` 白名单只读复制、永不删改原目录、幂等防覆盖），16/16 单测与 `typecheck:node`（18,898 文件）全过。
- **待处理**：升版 `v1.1.12`、执行 `pnpm run build:win` 生产打包、本机静默安装验证并推送 `Coco-Releases`；临时目录 `D:\软件\豆包\下载\` 待确认完结后清理。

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
请先阅读当前项目根目录的 HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #50）」，严格遵守项目红线、避坑与偏好。
当前进度：已完成并提交 #47（安全/边界修复）、#48（P0-3 NSIS 共存保护）、#49（能力中心 150 项合规扩容）与 #50（P0-2 凭据平滑隔离至 ~/.coco/，oxfmt/oxlint 0 错 0 警、vitest 16/16 PASS、typecheck:node 18,898 文件 0 错），工作区洁净待发版。
下一步：升版 v1.1.12，加载 vcvars64.bat 与 pnpm.cmd shim 执行生产打包（pnpm run build:win）、本机静默安装验证并发布至 PAImouxing/Coco-Releases；请先白话复述并完成前置三问自查，等我拍板后再动手。
```
