# Coco 热交接卡（开局唯一必读）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-20` | 版本：`v1.2.30`（基线 `v1.4` / `2f79207adce5`） | 状态：`#147-wave2b-r3-packaged-ready`

## 1. 当前状态快照

- **Wave 2B R3 全流程已完成、全量门禁 13/13 全绿、Windows 安装包重打包核验通过、自动接力已关闭（等待用户拍板提交与发版）**：
  - **R2 残余 4 项真缺陷已全部清零并补齐测谎仪回归单测**：
    - ✅ **#1（P0）**：`executeBridgeStopGeneration` 在 `preparing` 或缺完整归属凭据时仅取消本地等待、零调用原生停止；原生 `HandleStopGeneration` 缺 `expected_process_instance_id` / `baseline_fingerprint` / `expected_prompt` 时零触碰窗口直接返回 `missing_stop_credentials`。
    - ✅ **#3（P1）**：`IsNonChatSafetyControl` 改写为先走完完整祖先链排除 `article` 与 `ChatBodyClassHints`，禁止 `depth=0` 文本节点凭 `reCAPTCHA` 放行，仅认非聊天祖先层的真实告警/iframe 容器。
    - ✅ **#4（P1 高危）**：`FindAllAnchorEndsDescending` 修正 .NET `LastIndexOf` 反向起搜位（首轮 `body.Length - 1`，命中 `idx > 0` 后下轮 `idx + anchor.Length - 2`），真 exe 反射实测 102 字符基线 + 短问句/回复与重叠锚点均精准命中不误判切会话。
    - ✅ **#9（P1）**：Claude 预热链路 `prewarmClaudeStandby` → `resolveHostStructuredAgentLaunchEnvironment` → `resolveHostAgentBaseEnvironment` 透传 `{ cachedOnly: true }`，冷缓存回退 `process.env` 且零 `spawnProcess`。
    - ✅ 同步拆分 `src/main/gemini/coco-gemini-bridge-quota.ts` 消除 `oxlint` `max-lines` 告警；重编 `coco-gemini-bridge.exe`（SHA-256 `50e83575b68fdf2af84fa0e8ee4e217e4835147cb9e23b4baece6034c92d2718`）。
  - **门禁与打包产物核验（全部实证通过）**：
    - `corepack pnpm check:coco` **13/13 全绿**（`files=127`, `oxfmt`/`oxlint`/`design-system`/`typecheck` 0 错/`vitest` 23 组/6 项质量门禁/`compliance`/`memory --strict`）；钩子单测 14/14 通过。
    - 导 `vcvars64.bat` 完成 `corepack pnpm run build:win`：`dist/coco-windows-setup.exe`（`160,435,065` B，与 `dist/latest.yml` 吻合）、打包版 `resources/bin/coco-gemini-bridge.exe` SHA-256 一致且离线 `ping`/`missing_stop_credentials` 实测通过、`app.asar` 7,643 条目零泄漏。
  - **未做动作（待用户拍板）**：未装机覆盖本机已装 Coco、未执行 `git commit` / `git push` / 升版发版（`v1.2.30` 尚未打 tag 推送）。

## 2. 核心红线索引（唯一真源：`AGENTS.md`，此处不复读防打架）

<!-- PROFILE_HANDOFF_START -->

- **最高红线**：严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试；禁为凑绿灯放宽/跳过/删除已有测试；禁碰正式版 Orca；一切改动站「干净 Windows」视角；严禁自动 `git commit/push`/打 tag。其余三方闭环、子代理 Helium 分档与 `120k/160k/200k/220k` 自动接力细则均以 `AGENTS.md` 为唯一真源。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **门禁与计量**：大改收口 `corepack pnpm check:coco`（发版后 `check:coco:release`）；小改与迭代 `gate:coco`/对应单测（`--config config/vitest.config.ts --maxWorkers=1`）；原生桥编译 `node config/scripts/native-build/windows/build-coco-gemini-bridge.mjs`；记忆严检 `node .project-memory/compact-memory.mjs --check --strict`；自动接力 `node .agents/hooks/coco-relay.mjs start|stage-done|gate-pass|review-prompt|record-review|merge|handoff|subagents|status|stop`
- **打包装机**：导 `C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat` 后 `corepack pnpm run build:win`；停 `*\Programs\coco\*` 清 `%APPDATA%\coco` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\AGENTS.md 与 HANDOFF.md，首行标「已核验 HANDOFF（Coco #147-wave2b-r3-packaged-ready）」。Wave 2B R3 的 4 项残余缺陷（#1/#3/#4/#9）已全部修完并重编原生桥，check:coco 13/13 全绿，dist/coco-windows-setup.exe 已重打包核验通过，自动接力已关闭。等待用户确认：装机体验 / git commit & push / 发版（按需升版与更新 CHANGELOG）。
```
