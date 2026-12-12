# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-11` | 基线：`v1.4` | 状态：`#100`

## 1. 当前状态快照

- **版本与工作区**：线上为 **`v1.2.21`（Latest，`PAImouxing/Coco-Releases`）**，本机已装 **`1.2.21`**；`coco/main` 已推至 **`840773d68ab`**（含方案 A+B+C，工作区干净）；旧壁纸在 `git stash`。
- **本轮落地与发布（`#100` / 方案 A+B+C 统一发版 `v1.2.21`）**：
  - **方案 C（`9a73a70aa58`，单聊一键跨模型评审 + 三档零点击托管）**：零重复复用 A+B `executePipelineAgentStep` 与只读护栏（`cross-model-review-types/rules/prompt/git/service`，全异步 `fs/promises` + 零 `as` 断言 + 4K/16K/8K 上下文裁剪 + 单并发锁 + `AbortController` 取消）；上游 `NativeChatStructuredSession.tsx` 零改动，通过嵌入桥接注入消息行评审图标与顶栏动态把关 chip（兼兜底 PTY/工作区 `git diff`）。
  - **三档托管与熔断**：支持「手动点审 / 智能护航（默认）/ 全自动托管」——本地 0 Token 规则仅在代码改动或长方案时触发异模型只读评审；智能护航遇 P0/P1 自动备好修补草稿，全自动托管遇 P0/P1 自动打回主模型修补硬限 1 轮防死循环；干净 Windows 单引擎自动暂停托管并提示配置第 2 模型。
  - **验真与发版（`840773d68ab`）**：原型四态实拍 + Vitest 6 套 27/27 + `check:code-quality:changed` + `oxlint` 0 错 + 双端 typecheck 0 错 + `coco-silent-gate --full --online` 全绿；`build:win` 全量构建通过（`161,155,632 B`），静默覆盖装机 `1.2.21` 并发布 `Coco-Releases v1.2.21`。
- **下一步**：真机日常使用验真 `v1.2.21`（方案 A+B+C），按需规划下一迭代功能或缺陷修复。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令与子代理分界(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读实拍);**研发按 `AGENTS.md` 用 `research(flash)` 瘦调研,写码默认不自动派子代理,原型拍板后切窗保额度**。
- **2026 防封 ToS**:禁提取/转发订阅 OAuth Token/Cookie;订阅仅本机原样拉起未改官方 CLI/原生会话;定时任务必走官方 API Key;网页端仅内置浏览器人工访问。
- **隔离与流程**:禁碰 Orca;干净 Windows 视角;开发必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`;首轮禁改+三卡口/四问;先原型后封装;禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **静音门禁(首选)**：`node config/scripts/preflight/coco-silent-gate.mjs`（收口加 `--full` 聚合全检；`pnpm run gate:coco`）；**多态拼图实拍**：`node config/scripts/preflight/coco-visual-grid.mjs`（`--preset=core|bot-team|subpages` 或 `--images=...` 拼成 1 图单读）
- **单跑兜底**：`node config/scripts/compliance/coco-compliance-check.mjs --online`；`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：导 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；停 `*\Programs\coco\*` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\HANDOFF.md（禁预载归档），首行标「已核验 HANDOFF（Coco #100）」，守防封 ToS、严禁用 Coco 客户端向真实代理发对话/派真实子代理测试（研发用 research(flash) 瘦调研，原型拍板后切窗保额度）、干净 Windows 视角与全局三卡口。
进度：线上与本机均为 v1.2.21（PAImouxing/Coco-Releases Latest，coco/main 已推至 840773d68ab + #100 收口），已统一交付方案 A+B+C（TS 原生 ACP 14 CLI 注册表 + CLI 只读护栏 + 单聊三档零点击跨模型评审与 1 轮熔断）。
下一步：由我提出下一轮新需求或真机反馈修复。
```
