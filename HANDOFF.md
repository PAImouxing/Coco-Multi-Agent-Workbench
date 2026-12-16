# Coco 热交接卡（开局唯一必读）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-16` | 基线：`v1.4` | 状态：`#131`

## 1. 当前状态快照

- **基线与工作区**：`main` 已发版至 `v1.2.28` 并同步推送 `coco/main`（核心代码提交 `c19bce9706f`，详见最新 `docs(handoff)` 提交）；工作区干净，无未合回隔离分支或待发版遗留项。
- **#131 已完成（`v1.2.28` 收尾发版与线上验真全绿闭环）**：
  - **隔离钩子 fail-closed 加固（`c19bce9706f`）**：在 `.agents/hooks/coco-relay-isolation.mjs` 补齐“worktree 目录被删但分支仍在”的 `rev-parse` 保护与 `git diff` 异常 fail-closed 降级，补齐对应单测，14/14 hooks 单测与 oxlint/oxfmt 全绿提交（未触碰 `src/`）。
  - **干净 Windows 装机 4 态实拍读图验真**：`read_file` 完整核验首启代理检测、空态主页、「+ 添加代理」Tab 1（本机代理库 44）与补拍的 Tab 2（API 令牌 / 中转站），确认零 `pageErrors`、零 `consoleErrors`、`Coco v1.2.28` 版本显示与浅色壳视觉零瑕疵。
  - **正式发版与线上门禁全绿**：推送 `main` 到 `PAImouxing/Coco-Multi-Agent-Workbench`，在 `PAImouxing/Coco-Releases` 发布正式非 Draft Release `v1.2.28`（`https://github.com/PAImouxing/Coco-Releases/releases/tag/v1.2.28`，上传 `coco-windows-setup.exe` 160,308,903B、`blockmap` 167,588B、`latest.yml` 378B），运行 `corepack pnpm check:coco:release` 全绿 PASS（含 `compliance online` 线上哈希/版本一致性校验与 `memory strict`）。
- **下阶段待办**：暂无遗留阻断项；新需求按大小改分界（小改直出 / 大改走三方闭环与默认自动隔离接力）开展即可。
- **视觉零破坏铁律**：100% 立足现有纯净浅色壳层（5 项导航、留白主页画布、单层白输入框与圆形 `↑` 发送键），严禁引入旧底板杂项。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读 UI 实拍);**禁为凑绿灯擅改/放宽/跳过/删除已有测试**;研发用 `research(flash)` 瘦调研,写码大改按三方闭环派桌面 2。
- **大小改分界与三方闭环**:小改(<=2 非高危文件且 <=80 行)主窗直出跑基础检查且**默认不开接力**;大改(>=3 文件/>80 行/新功能/改交互/涉代理/密钥/迁移/打包/状态架构)走**双路出方案(第一人称纯净传话) → 合并按需复审 → 拍板后默认自动开分段隔离接力(免用户每次提醒) → 桌面 2 任务模式(锁 Neon)分段写码 + 主窗逐段单测验收 → 全量门禁与实拍 → Codex(`gpt-6.3-astra`/`medium`,高危按需 `high`)终审(无阻塞 bug 即放行,全程最多 2 轮硬熔断) → 零冲突自动合回主线待用户拍板提交发版**。
- **窗口防爆、缓存与隔离**:单窗锁死同模型与思考档位(接力启动即锁档兜底防掉档);全窗口默认 170k 预警/200k 软兜底/250k 硬拦截 + 阶段交界 120k 提前换窗 + 未完工禁提前停手;禁碰 Orca;**一切改动强制站「干净 Windows」视角**;装机前必清 `%APPDATA%\coco`;禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **门禁与计量**：大改收口 `corepack pnpm check:coco`（发版后 `check:coco:release`）；小改与迭代 `gate:coco`/对应单测（`--maxWorkers=1`）；记忆严检 `node .project-memory/compact-memory.mjs --check --strict`；Codex 消耗账 `node .agents/hooks/codex-ledger.mjs summary 7`；自动接力 `node .agents/hooks/coco-relay.mjs start|stage-done|gate-pass|review-prompt|record-review|merge|handoff|status|stop`
- **研发派活**：大改先 `geminidock-win:check` + `gembridge status` 核 `/health: 200` → 派桌面 2（写码 `ui_mode: "task"`、调研 `ui_mode: "chat"`，均锁死 `Neon`，传 `allowed_files` + 4 份精简 `coco-*` 技能）→ 主窗初审（`audit` + `diff` + 单测/实拍）→ Codex 终审（仅 P0/P1 打回、增量复审、2 轮熔断）+ `check:coco`。
- **打包装机**：导 `vcvars64.bat` 后 `corepack pnpm run build:win`；停 `*\Programs\coco\*` 清 `%APPDATA%\coco` 后 `dist\coco-windows-setup.exe /S`；推代码用 `-c remote.coco.proxy=http://127.0.0.1:10810`。

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\AGENTS.md 与 HANDOFF.md，首行标「已核验 HANDOFF（Coco #131）」。遵循零附和与行业顶级 1% 客观判断，对外汇报走极简去 AI 味人话 4 块框架。守硬红线：禁碰正式版 Orca、严禁用 Coco 向真实 AI 发对话测试、禁为凑绿灯删改测试、禁 --no-verify。v1.2.28 已正式发版并完成线上验真（主线已同步推送且工作区干净），请直接承接本轮新需求（小改直出，大改按双路方案→拍板后自动开启分段隔离接力闭环执行）。
```
