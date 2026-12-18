# Coco 热交接卡（开局唯一必读）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-17` | 基线：`v1.4` | 状态：`#136-v1.2.30-released`

## 1. 当前状态快照

- **最新正式版与工作区**：`main` 已合入并推送 `v1.2.30`（Wave 2A 主题提交 `8f88802dde2` + 发版提交 `fe136065a19`，已打并推送远端标签 `v1.2.30`），工作区干净。
- **本棒（#136）已完成核验与发版**：
  1. **残余两项 P1 最小闭环与全量门禁全绿**：完成 `structured-agent-prewarm-credentials.ts` 中 `gh/hosts.yml` `oauth_token` 严格非空值校验（含反例单测）与 `use-native-chat-paced-text.ts` / `NativeChatPacedMarkdown.tsx` / `NativeChatAssistantMessageRow.tsx` 的 `reportFirstPaint` 仅助手正文隔离（含反例单测），`corepack pnpm check:coco` 13/13（78 文件，`230.1s`）全部 PASS。
  2. **构建零泄漏与干净净装实拍验真**：导 `vcvars64.bat` 执行 `build:win` 生成 `coco-windows-setup.exe`（160,367,619 B），`app.asar`（7,641 文件）0 泄漏且 `latest.yml` 版本与体积一致；清 `%APPDATA%\coco` 静默装机后以 `ORCA_BACKGROUND_LAUNCH=1` 只读实拍拼图读图验收，首启检测、主页空态、`Coco v1.2.30`、中文额度兜底与添加代理光学统一图标全部正常，`0 pageErrors`、`0 consoleErrors`、零 Orca 穿帮。
  3. **正式发版与线上验真**：已发布 `PAImouxing/Coco-Releases` 正式 `v1.2.30` Release（`coco-windows-setup.exe` / `.blockmap` / `latest.yml`）并通过 `corepack pnpm check:coco:release` 线上验真。
- **下一阶段入口**：按规划启动 **Wave 2B 独立专题**（干净 Windows 零 Python 依赖的原生 UIA Gemini 桌面端「低频人工聊天」后台桥接，严格遵循 `AGENTS.md` 限定条款：强风险知情确认、虚拟桌面防抢焦、剪贴板保护恢复、单飞限流、验证码/最小化/改版即时熔断，严禁接入定时任务、批处理或并发调用；走标准大改三方闭环：先双路出方案 → 原型拍板 → 自动接力分段实现）。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读 UI 实拍);**禁为凑绿灯擅改/放宽/跳过/删除已有测试**;研发用 `research(flash)` 瘦调研,写码大改按三方闭环派桌面 2。
- **大小改分界与三方闭环**:小改(<=2 非高危文件且 <=80 行)主窗直出跑基础检查且**默认不开接力**;大改(>=3 文件/>80 行/新功能/改交互/涉代理/密钥/迁移/打包/状态架构)走**双路出方案(第一人称纯净传话) → 合并按需复审 → 拍板后默认自动开分段隔离接力(免用户每次提醒) → 桌面 2 任务模式(锁 Neon)分段写码 + 主窗逐段单测验收 → 全量门禁与实拍 → Codex(`gpt-6.3-astra`/`medium`,高危按需 `high`)终审(无阻塞 bug 即放行,全程最多 2 轮硬熔断) → 零冲突自动合回主线待用户拍板提交发版**。
- **窗口防爆、缓存与隔离**:单窗锁死同模型与思考档位(接力启动即锁档兜底防掉档);全窗口默认 170k 预警/200k 软兜底/250k 硬拦截 + 阶段交界 120k 提前换窗 + 未完工禁提前停手;禁碰 Orca;**一切改动强制站「干净 Windows」视角**;装机前必清 `%APPDATA%\coco`;禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **门禁与计量**：大改收口 `corepack pnpm check:coco`（发版后 `check:coco:release`）；小改与迭代 `gate:coco`/对应单测（`--config config/vitest.config.ts --maxWorkers=1`）；记忆严检 `node .project-memory/compact-memory.mjs --check --strict`；Codex 消耗账 `node .agents/hooks/codex-ledger.mjs summary 7`；自动接力 `node .agents/hooks/coco-relay.mjs start|stage-done|gate-pass|review-prompt|record-review|merge|handoff|status|stop`
- **研发派活**：大改先 `geminidock-win:check` + `gembridge status` 核 `/health: 200` → 派桌面 2（写码 `ui_mode: "task"`、调研 `ui_mode: "chat"`，均锁死 `Neon`，传 `allowed_files` + `coco-*` 技能）→ 主窗初审（`diff` + 单测/实拍）→ Codex 终审（仅 P0/P1 打回、增量复审、2 轮熔断）+ `check:coco`。
- **打包装机**：导 `vcvars64.bat` 后 `corepack pnpm run build:win`；停 `*\Programs\coco\*` 清 `%APPDATA%\coco` 后 `dist\coco-windows-setup.exe /S`；推代码用 `-c remote.coco.proxy=http://127.0.0.1:10810`。

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\AGENTS.md 与 HANDOFF.md，首行标「已核验 HANDOFF（Coco #136-v1.2.30-released）」。遵循零附和与行业顶级 1% 客观判断，守硬红线：禁碰正式版 Orca、严禁用 Coco 向真实 AI 发对话测试、禁为凑绿灯删改测试、禁 --no-verify。v1.2.30（Wave 2A）已正式发版上线并通过干净净装实拍与线上验真。现在启动 Wave 2B 独立专题（干净 Windows 零 Python 依赖的原生 UIA Gemini 桌面端「低频人工聊天」后台桥接，严守 AGENTS.md 限定条款：强风险知情确认、虚拟桌面防抢焦、剪贴板保护恢复、单飞限流、验证码/最小化/改版即时熔断，严禁定时任务/批处理/并发）。请按标准大改三方闭环先做首轮调研、波及面核查与第一人称纯净传话双路出方案，汇总后交我拍板。
```
