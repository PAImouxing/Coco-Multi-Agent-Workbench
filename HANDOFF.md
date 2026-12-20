# Coco 热交接卡（开局唯一必读）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-20` | 版本：`v1.2.31`（基线 `v1.4` / `11d0e575ec2`） | 状态：`#148-v1.2.31-released`

## 1. 当前状态快照

- **基线与发布态**：`main` 已推进至 `v1.2.31`（功能提交 `bfa56760d61` + 发版提交 `11d0e575ec2`，已推送至 `coco` 远端并打 `v1.2.31` 标签）；`PAImouxing/Coco-Releases` 已上线正式 `v1.2.31` Release（Latest，含 `coco-windows-setup.exe` / `.blockmap` / `latest.yml`）；本机 Coco 已静默升级至 `1.2.31.0`；工作区干净、自动接力关闭。
- **本棒（#148）已完成核验**：
  1. **Wave 2B 全量提交与发版元数据同步**：提交 Wave 2B 全部 127 文件变更（Gemini 桌面端原生 UIA 桥接、API 直连推理深度档位、Codex 死管道 MCP 检测、Claude 预热零子进程及 R3 四项边界修复）并升版 `v1.2.31`（同步 `package.json`、`CHANGELOG.md`、中英文 README，Codex 审阅 `git diff` 放行）。
  2. **重打 `v1.2.31` 安装包与本机静默升级**：导 `vcvars64.bat` 完成 `build:win`，核验 `dist/coco-windows-setup.exe`（`160,435,320` B）与 `latest.yml` 一致、打包版原生桥二进制帧 `ping` 与 SHA-256 均通过；仅停 `*\Programs\coco\*` 静默升级本机安装至 `1.2.31.0`（保留用户 `%APPDATA%\coco` 配置，零触碰 Orca）且安装目录原生桥 SHA-256 验真通过。
  3. **主仓推送、正式发版与线上验真**：经当前生效代理 `127.0.0.1:10824` 推送 `coco/main` 与 `v1.2.31` 标签，发布 `PAImouxing/Coco-Releases` `v1.2.31` Release；发版后在线门禁抓出新入库文件 `codex-dead-pipe-mcp.ts` 的 3 处同步 fs 调用，已就地改造为异步 `node:fs/promises`（经 Codex 审阅放行）并复跑 `corepack pnpm check:coco:release` 13/13 全绿（含线上 Release 与 `latest.yml` SHA-256 校验）。
- **待留意小事项**：本机仓库 `.git/config` 仍记录旧代理端口 `http://127.0.0.1:10809`，后续若需直连 `git push` 可按需更新为当前代理端口。

## 2. 核心红线索引（唯一真源：`AGENTS.md`，此处不复读防打架）

<!-- PROFILE_HANDOFF_START -->

- **最高红线**：严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试；禁为凑绿灯放宽/跳过/删除已有测试；禁碰正式版 Orca；一切改动站「干净 Windows」视角；严禁自动 `git commit/push`/打 tag。其余三方闭环、子代理 Helium 分档与 `120k/160k/200k/220k` 自动接力细则均以 `AGENTS.md` 为唯一真源。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **门禁与计量**：大改收口 `corepack pnpm check:coco`（发版后 `check:coco:release`）；小改与迭代 `gate:coco`/对应单测（`--config config/vitest.config.ts --maxWorkers=1`）；原生桥编译 `node config/scripts/native-build/windows/build-coco-gemini-bridge.mjs`；记忆严检 `node .project-memory/compact-memory.mjs --check --strict`；自动接力 `node .agents/hooks/coco-relay.mjs start|stage-done|gate-pass|review-prompt|record-review|merge|handoff|subagents|status|stop`
- **打包装机**：导 `C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat` 后 `corepack pnpm run build:win`；停 `*\Programs\coco\*` 清 `%APPDATA%\coco` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\AGENTS.md 与 HANDOFF.md，首行标「已核验 HANDOFF（Coco #148-v1.2.31-released）」。遵循零附和与行业顶级 1% 客观判断，守硬红线：禁碰正式版 Orca、严禁用 Coco 向真实 AI 发对话测试、禁为凑绿灯删改测试、禁 --no-verify。v1.2.31（Wave 2B：Gemini 桌面端原生 UIA 桥接、API 直连推理深度与可靠性加固）已推送主仓、静默升级本机并正式发布至 Coco-Releases，发版后全量在线门禁通过，工作区干净。请按我的下一条新需求开展分析或执行。
```
