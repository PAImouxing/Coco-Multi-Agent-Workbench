# Coco 热交接卡（开局唯一必读）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-20` | 版本：`v1.2.32`（基线 `v1.4` / `1b5ece84217`） | 状态：`#150-v1.2.32-released`

## 1. 当前状态快照

- **最新版本已正式发布**：`v1.2.32` 已完成全流程闭环发版，工作区干净、主仓与发行仓完全对齐。
- **最近完成（#150）**：
  1. 双份全局规则（`~/.codex/AGENTS.md` 与 `~/.gemini/config/rules/global-rules.md`）同步一致，提交 v1.2.32 功能（`8340eb3aa1e`）与升版发布（`1b5ece84217`）两笔 commit（零 `--no-verify`）。
  2. 完成 Windows 安装包构建与全项验真：`dist/coco-windows-setup.exe`（`160,438,831` B）与 `latest.yml` 大小/SHA-512 一致，打包版原生桥 SHA-256 与离线二进制帧 `ping` 通过，`app.asar` 7,643 条目零泄漏。
  3. 本机静默升级至 `1.2.32.0`（保留 `%APPDATA%\coco` 用户配置、零触碰正式版 Orca），安装目录原生桥 SHA-256 校验通过。
  4. 打标 `v1.2.32` 并推送至 `coco/main` 与标签；正式发布 `PAImouxing/Coco-Releases` `v1.2.32`（含 `.exe`/`.blockmap`/`latest.yml`，`isDraft=false`）并完成线上核验。
- **下一步待办**：无遗留阻塞项，等待用户下一波需求指令（如后续 Wave 2 或体验优化）。

## 2. 核心红线索引（唯一真源：`AGENTS.md`，此处不复读防打架）

<!-- PROFILE_HANDOFF_START -->

- **最高红线**：严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试；禁为凑绿灯放宽/跳过/删除已有测试；禁碰正式版 Orca；一切改动站「干净 Windows」视角；严禁未经拍板自动 `git commit/push`/打 tag。其余三方闭环、子代理 Helium 分档与 `120k/160k/200k/220k` 自动接力细则均以 `AGENTS.md` 为唯一真源。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **门禁与计量**：大改收口 `corepack pnpm check:coco`（发版后 `check:coco:release`）；小改与迭代 `gate:coco`/对应单测（`--config config/vitest.config.ts --maxWorkers=1`）；原生桥编译 `node config/scripts/native-build/windows/build-coco-gemini-bridge.mjs`；记忆严检 `node .project-memory/compact-memory.mjs --check --strict`；自动接力 `node .agents/hooks/coco-relay.mjs start|stage-done|gate-pass|review-prompt|record-review|merge|handoff|subagents|status|stop`
- **打包装机**：导 `C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat` 后 `corepack pnpm run build:win`；停 `*\Programs\coco\*` 清 `%APPDATA%\coco` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\AGENTS.md 与 HANDOFF.md，首行标「已核验 HANDOFF（Coco #150-v1.2.32-released）」。遵循零附和与行业顶级 1% 客观判断，守硬红线：禁碰正式版 Orca、严禁用 Coco 向真实 AI 发对话测试、禁为凑绿灯删改测试、禁 --no-verify。当前基线为 v1.2.32 正式发布态（主仓与 Coco-Releases 已对齐，本机已静默升级至 1.2.32.0），工作区干净无遗留阻塞。请等待我的新需求指令。
```
