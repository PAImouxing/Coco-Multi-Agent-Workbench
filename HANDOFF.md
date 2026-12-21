# Coco 热交接卡（开局唯一必读）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-21` | 基线：`v1.2.35`（`dfd88ecda70`） | 状态：`#157`

## 1. 当前状态（v1.2.35 已正式发版并收口；流程调整方案已汇报待用户拍板）

- **v1.2.35 全链路发版收口完成**：
  - 提交：功能与测试 `644ce69d9dc`（137 文件）+ 升版与文档 `dfd88ecda70`（`package.json` / `CHANGELOG.md` / 中英文 `README`），已打标 `v1.2.35` 并推送至 `coco/main`。
  - 打包严检：经 `vcvars64.bat` 完成 `build:win`，`coco-windows-setup.exe`（`160,485,897` B）、`.blockmap`（`167,573` B）、`latest.yml`（`378` B）大小与 SHA-512 一致；原生桥双文件 SHA-256（`bd606811f3e7...` / `4effeb47d188...`）与离线二进制帧 `ping` 通过；`app.asar` `6,978` 条目零泄漏。
  - 本机净装验真：仅停 Coco 进程并清空 Coco 目录（零碰正式版 Orca），静默全新安装 `Coco.exe` `1.2.35.0`，安装版原生桥哈希与离线 `ping` 均通过。
  - 线上发布与在线门禁：`PAImouxing/Coco-Releases` `v1.2.35` 正式版已发布（三件套字节一致，公网匿名 `latest.yml` SHA-256 `d0cd39c1ca26...` 一致），发版后 `corepack pnpm check:coco:release` 全绿通过。
- **未动任何流程规则**：按用户最新要求「发布了以后，调整流程规则那些先不要动，先和我汇报下调整的方案」，当前仅完成只读盘点并向用户提交方案，待拍板后再执行改动。

## 2. 下一轮待拍板议题（流程大瘦身与桌面端派单纪律升级）

1. **清理打架的重复拦截钩子**：
   - 全局 `hooks.json` 中 `orca-status` 重复挂载双份命令；
   - `agy-cmd` Stop 钩子与项目 `coco-hooks.mjs` Stop 钩子双轨重叠；
   - 修复 `coco-hooks.mjs` 三处实证误拦：① 异步后台任务（如打包）未结束时误拦；② `package.json` 仅升版版本号被标为高危源码触发全量门禁+Codex审查；③ 改完已提交但指纹仍拦截。
2. **放宽 `max-lines` 一刀切硬限制**：
   - 当前 `.oxlintrc.json` 与 `check-max-lines-ratchet.mjs` 对 `.ts` 一刀切 300 行（且测试上限两处分别为 1200/800 存在漂移），拟调整为常规 `.ts` 400–450 行（或核心状态机/桥接放宽/降为警告），避免把内聚状态机硬拆碎。
3. **迭代与收口门禁分层提速**：
   - 开发与多轮修改阶段仅跑秒级定向单测 + 增量类型/格式检查，仅最终收口阶段跑 1 次全量 `check:coco`。
4. **写死 Gemini 桌面端遇卡必排查规则**：
   - 更新 `AGENTS.md` 与 `geminidock-win/SKILL.md`：桌面端派单遇浮窗、选项卡片、页面卡住或握手超时，必须先 `check` + 排查处理或原样呈报用户拍板，**严禁擅自跳过桌面端改由主窗硬写**。

## 3. 核心红线索引（唯一真源：`AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **最高红线**：严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试；禁为凑绿灯放宽、跳过或删除已有测试；禁碰正式版 Orca；一切改动站「干净 Windows」视角；严禁未经拍板自动 `git commit` / `push` / 打 tag；严禁混入 Gemini CLI；严禁修改 `Gemini.exe` 窗口样式。

<!-- PROFILE_HANDOFF_END -->

## 4. 下次新对话一键交接指令

```text
请先只读 D:\软件\coco\AGENTS.md 与 D:\软件\coco\HANDOFF.md：v1.2.35 已完整发版、本机净装验真并过在线门禁（#157），所有流程规则尚未改动。请按用户对「流程大瘦身与桌面端遇卡必排查规则升级」方案的拍板结果执行落地。
```
